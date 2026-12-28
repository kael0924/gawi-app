# Fingerprint unlock and Diary lock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Open locked notes with a fingerprint (WebAuthn PRF) per device, and let Diary sit behind the same lock.

**Architecture:** The PRF output of a device passkey, run through HKDF, becomes a third key that wraps the notes key
(beside passphrase and recovery). The server stores one wrapped copy per device in `note_vault_passkeys`; the browser
talks to the authenticator directly and the server never verifies assertions. Diary lock is a `diaryLock` preference
that makes the Diary pages render the existing unlock card until `useNoteLock().unlocked`.

**Tech Stack:** WebCrypto (HKDF, AES-KW), WebAuthn PRF, Drizzle + Postgres, Hono + zod, Next 16, TanStack Query,
Vitest, Playwright (Chrome virtual authenticator over CDP).

**Spec:** `docs/superpowers/specs/2026-12-28-fingerprint-diary-lock-design.md` (look: `docs/design/gawi-proposal/fingerprint-lock.html`)

## Global Constraints

- No change to sign-in pages, Better Auth config or auth tables. No new auth dependency.
- New migration file only: `packages/db/migrations/0036_*.sql`. Never edit an applied migration. Neon gets it only after the owner approves.
- HKDF: SHA-256, `info = "gawi notes passkey v1"`, salt = UTF-8 bytes of the user id. AES-KW wrap, same as existing wraps.
- PRF salt: 32 random bytes per credential, made in the browser, stored base64.
- `userVerification: "required"` on create and get. rpId = page host (default).
- Max 10 passkeys per person.
- Fingerprint failures never touch `wrong-tries.ts`. Prompt only on a button press.
- Copy is the proposal's: "Unlock with fingerprint", "Use passphrase instead", "Touch the sensor on your Mac…" / "…phone…", "Fingerprint didn't work. Try again, or use your passphrase.", "Try fingerprint again", "Use fingerprint instead", "Diary is locked", "Lock Diary with a passphrase", "This device can't unlock with a fingerprint.", card title "Locked notes and Diary", rows "Fingerprint" and "Lock Diary too".
- Design rules: no emoji, gradients, purple or sparkles; pixel lock / 7x7 icons; light + dark; 44px phone targets; the waiting pulse stops under reduced motion.
- Commit and push each task to `feat/phase-1b` with the trailer lines `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01JDRdh9CckKj3jd1QZT2wL1`.
- Gawi web runs on port 3917, API on 3001 with `BETTER_AUTH_URL=http://localhost:3917`. Stop servers you start, by PID.

## Review Focus

1. Two tabs open, one unlocks with the fingerprint: the other tab must stay locked until it unlocks itself, and a lock in either still locks both (existing channel). Pinned in Task 5's e2e.
2. Passphrase changed after a device was added: the fingerprint still unlocks (notes key unchanged). Pinned in Task 3's API test and Task 5's e2e.
3. "Reset locked notes": every passkey row is gone and `diaryLock` is back to false. Pinned in Task 3.
4. Diary deep link `/diary/2026-12-20` while locked: no diary request is made at all. Pinned in Task 7 (network assertion).
5. A passkey row whose `credentialId` isn't on this device (cleared storage, other browser): the card shows the passphrase with "Use fingerprint instead", never a dead big button. Pinned in Task 5.

---

### Task 1: PRF key wrapping in notes-core

**Files:**
- Modify: `packages/notes-core/src/crypto.ts`, `packages/notes-core/src/index.ts`
- Test: `packages/notes-core/test/crypto.test.ts`

**Interfaces:**
- Produces:
  - `type PasskeyBlob = { credentialId: string; prfSalt: string; wrappedByPasskey: string; keyVersion: number }`
  - `class PasskeyFailedError extends Error` (message "Fingerprint didn't work.")
  - `async function extractableKeyFromPassphrase(vault: VaultBlob, passphrase: string): Promise<CryptoKey>` (wraps the private `unwrapWithPassphrase(..., true)`; throws `WrongPassphraseError`)
  - `async function wrapWithPrf(notesKey: CryptoKey, prfOutput: ArrayBuffer, userId: string): Promise<string>`
  - `async function unwrapWithPrf(wrapped: string, prfOutput: ArrayBuffer, userId: string): Promise<CryptoKey>` (non-extractable; throws `PasskeyFailedError` on a bad unwrap)

- [ ] **Step 1: Write failing tests** in `crypto.test.ts`:
  - `"prf wrap then unwrap opens the same notes"`: create a vault, `k = await extractableKeyFromPassphrase(vault, PASS)`, `prf = 32 random bytes`, `w = await wrapWithPrf(k, prf, "u1")`, `k2 = await unwrapWithPrf(w, prf, "u1")`; a doc sealed with `encryptDoc(k)` decrypts with `decryptDoc(k2)`.
  - `"prf unwrap with other output fails"`: same, unwrap with different 32 bytes → rejects `PasskeyFailedError`.
  - `"prf unwrap for another user fails"`: unwrap with `"u2"` → rejects `PasskeyFailedError`.
  - `"extractable key needs the right passphrase"`: wrong passphrase → rejects `WrongPassphraseError`.
- [ ] **Step 2: Run** `pnpm --filter @gawi/notes-core test` — expect the 4 new tests to FAIL (not exported).
- [ ] **Step 3: Implement** the four exports. KEK: `importKey("raw", prfOutput, "HKDF")` → `deriveKey({name:"HKDF", hash:"SHA-256", salt: utf8(userId), info: utf8("gawi notes passkey v1")}, …, {name:"AES-KW", length:256}, false, ["wrapKey","unwrapKey"])`. Reuse the existing private `wrap` / `unwrap`.
- [ ] **Step 4: Run** the notes-core tests — all PASS.
- [ ] **Step 5: Commit** `feat(notes-core): wrap the notes key with a passkey PRF secret`.

### Task 2: Schema, migration and validation

**Files:**
- Modify: `packages/db/src/schema/app.ts` (after `noteVaults`; and `userPreferences`)
- Create: `packages/db/migrations/0036_*.sql` via `pnpm db:generate` (rename the generated file to `0036_note_vault_passkeys.sql` only if drizzle-kit's journal allows; otherwise keep its name)
- Modify: `packages/validation/src/notes.ts`, `packages/validation/src/settings.ts`, `apps/web/src/lib/preferences.ts`

**Interfaces:**
- Produces:
  - Table `noteVaultPasskeys` (`note_vault_passkeys`): `id uuid pk defaultRandom`, `userId uuid notNull → noteVaults.userId on delete cascade`, `credentialId text notNull unique`, `name text notNull`, `prfSalt text notNull`, `wrappedByPasskey text notNull`, `keyVersion integer notNull`, `transports text[] notNull default []`, `createdAt timestamptz defaultNow notNull`, `lastUsedAt timestamptz`; index on `userId`.
  - `userPreferences.diaryLock boolean notNull default false`.
  - `passkeyInput` zod: `{ credentialId: base64url 16–1024 chars, name: trimmed 1–60, prfSalt: base64 of 32 bytes, wrappedByPasskey: base64 ≤ 200, keyVersion: int ≥ 1, transports: array of enum("usb","nfc","ble","internal","hybrid","smart-card") max 6 }` strict.
  - `preferencesInput` gains `diaryLock: z.boolean()`; `DEFAULT_PREFERENCES.diaryLock = false`.

- [ ] **Step 1: Edit schema** as above, then run `pnpm db:generate`. Check the SQL creates the table, the FK with `ON DELETE cascade`, the unique and the index, and `ALTER TABLE user_preferences ADD COLUMN diary_lock boolean DEFAULT false NOT NULL`. Nothing else.
- [ ] **Step 2: Apply locally** `pnpm db:migrate` against `gawi_dev` (the test DB setup in `apps/api/test/global-setup.ts` migrates on its own).
- [ ] **Step 3: Add the zod schemas and default**; run `pnpm turbo run typecheck` — PASS.
- [ ] **Step 4: Commit** `feat(db): note_vault_passkeys table and diaryLock preference (migration 0036)`.

### Task 3: API for passkeys and diaryLock

**Files:**
- Modify: `apps/api/src/modules/note-vault/routes.ts`, `apps/api/src/modules/note-vault/service.ts`, `apps/api/src/routes/me.ts` (preferences read/write)
- Test: `apps/api/test/locked-notes.test.ts`

**Interfaces:**
- Consumes: Task 2 table and `passkeyInput`.
- Produces (all under `/api/me/note-vault`, session required, owner only):
  - `GET /` response gains `passkeys: { id, credentialId, name, prfSalt, wrappedByPasskey, keyVersion, transports, createdAt, lastUsedAt }[]` ordered by createdAt.
  - `POST /passkeys` body `passkeyInput` → 201 row. 404 when no vault; 400 "This key is out of date." when keyVersion ≠ vault's; 409 "You can add up to 10 devices." at the cap; 409 "This device is already added." on duplicate credentialId.
  - `POST /passkeys/:id/used` → 204, sets lastUsedAt.
  - `DELETE /passkeys/:id` → 204; 404 if not the caller's.
  - `resetVault` also sets `user_preferences.diary_lock = false` in the same transaction.
  - `/api/me` preferences include `diaryLock`; PATCH accepts it.

- [ ] **Step 1: Write failing tests** in `locked-notes.test.ts` (new `describe("passkeys")`), using the file's existing vault helpers:
  - adds, lists (fields above, no extra), deletes a passkey.
  - 404 add without vault; 400 on wrong keyVersion; 11th add → 409; duplicate credentialId → 409.
  - another user's DELETE → 404 and the row still listed for the owner.
  - after a passphrase PATCH the row is still listed (Review Focus 2).
  - reset vault → `passkeys` gone (new vault lists `[]`) and `GET /api/me` shows `preferences.diaryLock === false` after it was set true (Review Focus 3).
  - PATCH preferences `{ diaryLock: true }` → GET shows true.
- [ ] **Step 2: Run** `cd apps/api && pnpm exec vitest run test/locked-notes.test.ts` — new tests FAIL.
- [ ] **Step 3: Implement** routes and service.
- [ ] **Step 4: Run** the file, then `pnpm --filter @gawi/api test` — all PASS; `pnpm biome check --write` on changed files.
- [ ] **Step 5: Commit** `feat(api): store and list fingerprint devices for locked notes`.

### Task 4: Browser passkey client and lock store

**Files:**
- Create: `apps/web/src/features/notes/locked/passkey.ts`
- Modify: `apps/web/src/features/notes/locked/vault-api.ts`, `apps/web/src/features/notes/locked/lock-store.tsx`

**Interfaces:**
- Consumes: Task 1 exports; Task 3 endpoints (types via the existing Hono client inference).
- Produces:
  - `passkey.ts`: `prfSupported(): Promise<boolean>` (PublicKeyCredential exists and `getClientCapabilities?.()` doesn't report `extension:prf` false; true when unknown), `class PasskeyCancelledError`, `class PasskeyUnsupportedError` (message "This device can't unlock with a fingerprint."), `enrolPasskey(args: { vault: VaultBlob; passphrase: string; userId: string; userName: string }): Promise<{ credentialId; prfSalt; wrappedByPasskey; keyVersion; transports; name }>`, `getPrfOutput(passkeys: PasskeyBlob[]): Promise<{ credentialId: string; prf: ArrayBuffer }>`, `deviceName(): string` ("This Mac (Chrome)", "This phone (Safari)", …), `rememberedCredentialId(): string | null`, `rememberCredentialId(id: string | null): void` (localStorage key `gawi.passkey.credential`).
  - `NotAllowedError`/`AbortError` → `PasskeyCancelledError`; no PRF result → `PasskeyUnsupportedError`; others rethrown.
  - Enrolment: `create` with prf `eval.first = prfSalt`; if `prf.enabled !== true` → `PasskeyUnsupportedError`; if no `results.first`, one `get` with that credential; wrap via `extractableKeyFromPassphrase` + `wrapWithPrf`.
  - vault-api: `useAddPasskey()`, `useRemovePasskey()`, `markPasskeyUsed(id)` (fire and forget); all invalidate `VAULT_KEY`.
  - lock-store context gains `unlockWithPasskey(): Promise<void>` = `finishUnlock(v => …getPrfOutput(usable rows)… unwrapWithPrf …)`; on success `rememberCredentialId` and `markPasskeyUsed`. Usable rows = `keyVersion === vault.keyVersion`. Never calls the wrong-tries counter.

- [ ] **Step 1: Implement** the above. No unit test here (WebAuthn needs a browser); Tasks 5–6 e2e cover it.
- [ ] **Step 2: Run** `pnpm turbo run typecheck` and `pnpm biome check --write` on the files — PASS.
- [ ] **Step 3: Commit** `feat(web): passkey client and unlockWithPasskey`.

### Task 5: Unlock card with fingerprint

**Files:**
- Modify: `apps/web/src/features/notes/locked/unlock-card.tsx`
- Create: `apps/web/e2e/fingerprint.spec.mjs` (helper `addVirtualAuthenticator(page)` using `page.context().newCDPSession(page)` → `WebAuthn.enable`, `WebAuthn.addVirtualAuthenticator({ options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true } })`; reuse the set-up helper pattern from `e2e/locked-notes.spec.mjs`)

**Interfaces:**
- Consumes: Task 4 `unlockWithPasskey`, `prfSupported`, `rememberedCredentialId`.
- Produces: card states `ready | waiting | failed | passphrase`. Big button when `prfSupported()` and the remembered id matches a usable row; passphrase card with link "Use fingerprint instead" when rows exist but no remembered match; unchanged card when no rows or unsupported. Waiting text "Touch the sensor on your Mac…" (phone: "…phone…").

- [ ] **Step 1: Write the failing e2e test.** Adding a device needs Task 6's Settings UI, so the fingerprint-path tests live in Task 6. Here:
  - `"no fingerprint rows: card is the passphrase card"` — after set-up and Lock now, no "Unlock with fingerprint" button; "Forgot passphrase?" visible.
- [ ] **Step 2: Implement** the card states per the proposal (pixel finger icon from the proposal art, `aria-live` on the waiting/failed line).
- [ ] **Step 3: Run** `E2E_BASE_URL=http://localhost:3917 pnpm exec playwright test e2e/fingerprint.spec.mjs e2e/locked-notes.spec.mjs` in apps/web — PASS (fixme tests skipped).
- [ ] **Step 4: Commit** `feat(web): unlock locked notes with a fingerprint`.

### Task 6: Settings rows: devices and Lock Diary too

**Files:**
- Modify: `apps/web/src/features/settings/locked-notes.tsx`
- Modify: `apps/web/e2e/fingerprint.spec.mjs` (fingerprint-path tests)

**Interfaces:**
- Consumes: Task 4 hooks and `enrolPasskey`; Task 3 preference `diaryLock`.
- Produces: card title "Locked notes and Diary"; row "Fingerprint" listing devices (`name`, "Added {date}", Remove) with "Add this Mac"/"Add this phone" (hidden when the remembered id is listed or `prfSupported()` is false). Add opens a small dialog asking for the passphrase, then calls `enrolPasskey`, then `useAddPasskey`, then `rememberCredentialId`. Row "Lock Diary too" switch: on with no vault → opens the existing set-up dialog, turns on after it finishes; off while notes are locked → shows the unlock card in a dialog first.

- [ ] **Step 1: Write failing e2e tests** in `fingerprint.spec.mjs`:
  - `"add this device, lock, unlock with fingerprint"` — Settings → Add this Mac → passphrase → device listed; open locked note, Lock now, click "Unlock with fingerprint" → note body editable.
  - `"cancelled fingerprint falls back without a wait"` — set `isUserVerified: false` on the authenticator (CDP `WebAuthn.setUserVerified`), click the button 4 times → no "wait" message; "Use passphrase instead" works.
  - `"remove device hides the button"` — Remove → after Lock now the card is the passphrase card.
  - `"passphrase change keeps fingerprint working"` (Review Focus 2).
  - `"second tab stays locked until it unlocks itself"` (Review Focus 1).
  - `"cleared storage shows Use fingerprint instead"` — `localStorage.removeItem("gawi.passkey.credential")`, reload → passphrase card with "Use fingerprint instead"; using it unlocks and brings the big button back (Review Focus 5).
- [ ] **Step 2: Implement** the rows.
- [ ] **Step 3: Run** the fingerprint and locked-notes specs, plus `e2e/settings.spec.mjs` — PASS (settings.spec's known nav-count failure aside; report it if still present).
- [ ] **Step 4: Commit** `feat(web): fingerprint devices and Lock Diary too in Settings`.

### Task 7: Diary lock and search

**Files:**
- Modify: `apps/web/src/features/diary/diary-view.tsx`, `apps/web/src/features/diary/api.ts`, `apps/web/src/features/search/search.tsx`, `apps/web/src/features/notes/locked/lock-store.tsx` (cache clear on lock)
- Test: `apps/web/e2e/fingerprint.spec.mjs` (Diary block)

**Interfaces:**
- Consumes: `useNoteLock().unlocked`, preference `diaryLock`, existing `UnlockCard`.
- Produces: `useDiaryLocked(): boolean` (in `features/diary/api.ts`) = `prefs.diaryLock && !unlocked`. The Diary page queries `diary-day`, `diary-month` and `diary-search` get `enabled: !locked`; `diary-otd` (Today's "On this day") is not gated. Locked view: UnlockCard titled "Diary is locked", side panel text "The calendar and search show once Diary is unlocked."; open view header pill "Open · Lock now". `lockAll` removes queries with keys starting `diary-day`, `diary-month`, `diary-search`. Search diary hits: `lock: "locked"`, no snippet, no meta while locked; `lock: "open"` while unlocked and diaryLock on. Today's mood buttons and the Today "On this day" card are untouched.

- [ ] **Step 1: Write failing e2e tests**:
  - `"diary lock hides the day and asks first"` — turn on Lock Diary too, write an entry "Lola let me stir the adobo", Lock now, open `/diary` → "Diary is locked" visible, entry text not in the DOM.
  - `"deep link makes no diary request while locked"` — record `page.on("request")`; open `/diary/<today>` locked → zero requests matching `/diary/` API paths (Review Focus 4).
  - `"unlocking diary opens notes too, Lock now locks both"`.
  - `"search shows only the date while locked"` — Cmd-K "adobo" → diary row has the date and no snippet text.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run** the fingerprint, diary and locked-notes specs and `pnpm turbo run test typecheck` — PASS (diary.spec's known "Saved" text failure aside; report if present).
- [ ] **Step 4: Commit** `feat(web): Lock Diary too`.

### Task 8: Docs and live checks

**Files:**
- Modify: `docs/BUILD-STATUS.md`, `docs/PLAN.md` (locked notes section: fingerprint + Diary lock lines)

- [ ] **Step 1:** Update the docs; note that the Gawi Mac app shows the passphrase only until the Electron Touch ID test.
- [ ] **Step 2:** Production-build check: `LOCAL_HTTP_BUILD=1 API_ORIGIN=http://localhost:3001 next build` + `next start -p 3917`, run `e2e/fingerprint.spec.mjs` against it (catches CSP / production-only issues). Stop both servers.
- [ ] **Step 3: Commit** `docs: fingerprint unlock and Diary lock status`. Then ask the owner, each in its own paragraph: apply migration 0036 to Neon; merge to main and deploy.
