# Locked notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a person lock any note in their Personal workspace so its body is encrypted in the browser and the server only ever stores ciphertext.

**Architecture:** A new shared package `@gawi/notes-core` holds the Web Crypto code (vault create/unlock/rewrap, note encrypt/decrypt) and the Tiptap-to-Markdown converter, so both the browser and tests use one implementation. The API gains a `note_vaults` table, a `/api/me/note-vault` module, and lock/unlock/conflict handling on notes; it never sees plaintext of a locked note. The web app keeps the notes key in memory in a React context, reuses the existing Tiptap editor, and adds the dialogs drawn in the design reference.

**Tech Stack:** Web Crypto (AES-GCM, AES-KW, HKDF, PBKDF2), `hash-wasm` (Argon2id), `@scure/bip39`, `@zxcvbn-ts/core`, Hono, Drizzle + Postgres, Next 16, TanStack Query, Tiptap 3, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-locked-notes-design.md`. Design reference: `docs/design/gawi-proposal/locked-notes.html` (artifact page S11). Read both before starting any task.

## Global Constraints

- Plaintext of a locked note body never goes to the server, logs, analytics or the search index.
- The notes key lives only in memory: never localStorage, sessionStorage, IndexedDB or a cookie.
- Locking is for the Personal workspace only.
- Titles and tags stay plaintext.
- Argon2id default m = 19 MiB (19456 KiB), t = 2, p = 1. PBKDF2-SHA256 fallback at 600,000 iterations. Salt 16 bytes.
- AES-256-GCM, random 12-byte IV on every save, 128-bit tag. Additional data is `gawi-note|v1|<userId>|<noteId>|<keyVersion>`. Payload is `JSON.stringify({ v: 1, doc })`.
- Recovery: 12 BIP39 English words (128 bits). Its key is derived with HKDF-SHA256 using its own 16-byte salt.
- keyVersion is always 1 for now.
- Passphrase: at least 15 characters, no composition rules, no hints.
- Auto-lock options are `1m | 5m | 15m | blur`, default `5m`.
- `cipher` is at most 450,000 base64 characters.
- Wording: "Locked note", "passphrase", "recovery phrase". Never "protected".
- Brand: habit-grid pixel lock (`apps/web/src/components/auth/pixel-art.tsx` `lock` map), green for "open". No emoji, gradients or purple. Light and dark. Reduced motion respected.
- Next 16: read the matching page in `apps/web/node_modules/next/dist/docs/` before writing Next code (AGENTS.md).
- Never edit an applied migration. Applying the migration to Neon, merging to main and deploying each need the user's explicit approval.
- Commit and push each task to `feat/phase-1b`, then tick it in `docs/BUILD-STATUS.md`. End every commit message with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01JDRdh9CckKj3jd1QZT2wL1
  ```
- Check the current version and docs (Context7 or the npm page) of `hash-wasm`, `@scure/bip39` and `@zxcvbn-ts/core` before installing. All three must still be MIT.

## Decisions this plan adds to the spec

- A shared package (`packages/notes-core`) instead of a web-only file, so the crypto runs under Vitest in Node 24, which has WebCrypto built in.
- A new locked note gets its id from the client (`crypto.randomUUID()`), because the additional data needs the note id before the row exists. `POST /notes` accepts `id` only when `locked: true`.
- Lock and unlock routes use the existing `requireWorkspace({ personalOnly: true, minRole: "member" })`. A shared workspace therefore gets that middleware's 403 ("only available in your personal workspace"), not the 409 the spec mentions. Attachments and a missing vault still return 409.
- On a locked note, `PATCH` needs `expectedUpdatedAt` only when it sends `cipher`. Title, pin and tag changes don't, because they can't overwrite body edits.
- Passphrases are normalised to Unicode NFC and never trimmed. Recovery phrases are lowercased, trimmed and single-spaced before checking.

## Review Focus

These are the five cases most likely to hurt a real person. Each one has a test in the task that owns the code.

1. **Auto-lock while an edit is still waiting to save.** The pending edit must be encrypted and saved before the key is cleared; nothing typed is lost. Test: Task 10, `auto-lock saves the last edit first`.
2. **A passphrase with accents, emoji or trailing spaces.** It must unlock on any device, and the same characters typed differently must not lock the person out. Test: Task 1, `normalises passphrase to NFC and keeps spaces`.
3. **Recovery phrase typed with capitals, extra spaces or a line break.** It must still work. Test: Task 1, `accepts recovery phrase with messy spacing and case`.
4. **The lock request fails halfway (network drop, 400).** The note must stay readable and unlocked; there must be no state with the content cleared and no cipher. Test: Task 5, `failed lock leaves content untouched`.
5. **Note is too big once encrypted.** The person gets a clear message before or at save time, not a silent failure. Test: Task 3, `rejects cipher over 450000 chars with a readable message`, and Task 9's editor size warning.

---

### Task 1: Crypto core package

**Files:**
- Create: `packages/notes-core/package.json`, `packages/notes-core/tsconfig.json`, `packages/notes-core/src/index.ts`, `packages/notes-core/src/crypto.ts`, `packages/notes-core/src/encoding.ts`
- Test: `packages/notes-core/test/crypto.test.ts`

**Interfaces:**
- Produces (exported from `@gawi/notes-core`):
  ```ts
  type KdfParams = { kdf: "argon2id"; m: number; t: number; p: number } | { kdf: "pbkdf2-sha256"; iterations: number };
  type VaultBlob = {
    kdf: "argon2id" | "pbkdf2-sha256"; kdfParams: KdfParams; salt: string;
    wrappedByPassphrase: string; recoverySalt: string | null; wrappedByRecovery: string | null; keyVersion: number;
  };
  type NoteAad = { userId: string; noteId: string; keyVersion: number };
  type Sealed = { cipher: string; iv: string };
  class WrongPassphraseError extends Error {}
  class WrongRecoveryPhraseError extends Error {}
  class UnsupportedKdfError extends Error {}
  const MIN_PASSPHRASE = 15;
  function passphraseLongEnough(p: string): boolean;               // counts code points after NFC
  function normalizePassphrase(p: string): string;                 // NFC, no trim
  function normalizeRecoveryPhrase(p: string): string;             // lowercase, trim, collapse whitespace
  function createVault(passphrase: string, opts?: { recovery?: boolean; kdf?: "argon2id" | "pbkdf2-sha256" }):
    Promise<{ vault: VaultBlob; key: CryptoKey; recoveryPhrase: string | null }>;
  function unlockWithPassphrase(vault: VaultBlob, passphrase: string): Promise<CryptoKey>;
  function unlockWithRecovery(vault: VaultBlob, phrase: string): Promise<CryptoKey>;
  function changePassphrase(vault: VaultBlob, proof: { passphrase: string } | { recoveryPhrase: string }, next: string): Promise<VaultBlob>;
  function makeNewRecoveryPhrase(vault: VaultBlob, passphrase: string): Promise<{ vault: VaultBlob; recoveryPhrase: string }>;
  function encryptDoc(key: CryptoKey, doc: unknown, aad: NoteAad): Promise<Sealed>;
  function decryptDoc(key: CryptoKey, sealed: Sealed, aad: NoteAad): Promise<{ type: "doc"; content?: unknown[] }>;
  function wasmAvailable(): boolean;
  ```
- The key returned by `createVault`/`unlock*` is non-extractable. `changePassphrase` and `makeNewRecoveryPhrase` unwrap a short-lived extractable copy internally to re-wrap, then drop it.

- [ ] **Step 1: Create the package.** It is ESM with `exports: { ".": "./src/index.ts" }` like `packages/validation`, and has a `test` script `vitest run`. Add `hash-wasm` and `@scure/bip39` as dependencies (versions checked first). Add `vitest` as a dev dependency at the version `apps/api` uses.

- [ ] **Step 2: Write the failing tests** in `test/crypto.test.ts`. To keep the run fast, use PBKDF2 at its real 600k iterations for one test and Argon2id at the default for one test. Every other test uses `kdf: "pbkdf2-sha256"`.
  ```ts
  it("round-trips a doc", async () => {
    const { key } = await createVault("mango bridge quiet lantern", { kdf: "pbkdf2-sha256" });
    const aad = { userId: "u1", noteId: "n1", keyVersion: 1 };
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "PIN 4417" }] }] };
    expect(await decryptDoc(key, await encryptDoc(key, doc, aad), aad)).toEqual(doc);
  });
  it("wrong passphrase throws WrongPassphraseError", ...)            // unlockWithPassphrase(vault, "mango bridge quiet lanterns")
  it("unlocks with Argon2id defaults", ...)                           // vault.kdfParams toEqual { kdf:"argon2id", m:19456, t:2, p:1 }
  it("recovery phrase opens the same key", ...)                       // decrypt with key from unlockWithRecovery
  it("accepts recovery phrase with messy spacing and case", ...)      // "  ORBIT canvas\nladder ... violin  " works
  it("wrong recovery phrase throws WrongRecoveryPhraseError", ...)
  it("normalises passphrase to NFC and keeps spaces", ...)            // create with "café lantern bridge ok " (é composed) unlocks with decomposed "cafe\u0301 lantern bridge ok "; fails without trailing space
  it("AAD mismatch fails to decrypt", ...)                            // swap noteId, then userId: both reject
  it("each save uses a new IV", ...)                                  // two encryptDoc calls: different iv and cipher
  it("changePassphrase keeps notes readable", ...)                    // old sealed doc decrypts with key from new passphrase; old passphrase now throws
  it("changePassphrase via recovery phrase works", ...)
  it("makeNewRecoveryPhrase invalidates the old phrase", ...)
  it("vault without recovery has null recovery fields", ...)          // createVault(p, { recovery: false })
  it("passphraseLongEnough counts 15 code points", ...)               // 14 chars false, 15 true, emoji counts as 1
  it("unknown kdf throws UnsupportedKdfError", ...)
  ```

- [ ] **Step 3: Run the tests and check they fail.**
  Run: `pnpm --filter @gawi/notes-core test`
  Expected: FAIL, functions not exported.

- [ ] **Step 4: Implement `encoding.ts` and `crypto.ts`.**
  - `encoding.ts` holds base64 helpers for `Uint8Array`, which must work in browsers and Node.
  - Passphrase key: `argon2id({ password: normalizePassphrase(p), salt, iterations: t, memorySize: m, parallelism: p, hashLength: 32, outputType: "binary" })`, then import as `AES-KW`. Fallback: `deriveKey` with PBKDF2.
  - Recovery key: `mnemonicToEntropy(normalizeRecoveryPhrase(phrase), wordlist)` (an invalid phrase or checksum throws `WrongRecoveryPhraseError`), then HKDF-SHA256 with `info = "gawi-note-recovery-v1"`, imported as AES-KW.
  - Notes key: `generateKey({ name: "AES-GCM", length: 256 }, true, ...)`. Wrap it with `wrapKey("raw", ...)`, then re-import as non-extractable.
  - An unwrap failure (`OperationError`) maps to `WrongPassphraseError`.
  - `createVault` picks Argon2id when `wasmAvailable()`, otherwise PBKDF2, unless `opts.kdf` is given.

- [ ] **Step 5: Run the tests and check they pass.**
  Run: `pnpm --filter @gawi/notes-core test`
  Expected: all 15 PASS.

- [ ] **Step 6: Commit.** `feat(notes): locked-notes crypto core package`

---

### Task 2: Move the Markdown converter into the shared package

**Files:**
- Create: `packages/notes-core/src/markdown.ts`, `packages/notes-core/test/markdown.test.ts`
- Modify: `apps/api/src/lib/tiptap.ts:105` (re-export `docMarkdown` from `@gawi/notes-core`, delete the local body), `apps/api/package.json` and `apps/web/package.json` (add `"@gawi/notes-core": "workspace:*"`)

**Interfaces:**
- Produces: `docMarkdown(title: string, doc: { content?: unknown[] }): string` from `@gawi/notes-core`. Its output must not change at all.

- [ ] **Step 1: Write a failing test** that pins today's output. Copy 3 existing fixtures (heading + list, task list, link and code), taking the expected strings from today's `apps/api/src/lib/tiptap.ts` output.
- [ ] **Step 2: Run it.** `pnpm --filter @gawi/notes-core test markdown`. Expected: FAIL, not exported.
- [ ] **Step 3: Move the function and its helpers** verbatim into `markdown.ts`. In `tiptap.ts`, replace the body with `export { docMarkdown } from "@gawi/notes-core";`.
- [ ] **Step 4: Run both suites.** `pnpm --filter @gawi/notes-core test && pnpm --filter @gawi/api test`. Expected: PASS, including the existing note export tests.
- [ ] **Step 5: Commit.** `refactor(notes): share Markdown export with the browser`

---

### Task 3: Schema, migration and validation

**Files:**
- Modify: `packages/db/src/schema/app.ts:173-190` (notes columns + check), `:786` (`userPreferences.notesAutoLock`); add `noteVaults` table after `userAiKeys`
- Create: `packages/db/migrations/0035_locked_notes.sql` (generated)
- Modify: `packages/validation/src/notes.ts`, `packages/validation/src/settings.ts`
- Test: `apps/api/test/locked-notes.test.ts` (new file; validation cases first)

**Interfaces:**
- Produces (from `@gawi/validation`):
  ```ts
  const NOTE_CIPHER_MAX = 450_000;
  const AUTO_LOCK = ["1m", "5m", "15m", "blur"] as const;
  const sealedInput: z.ZodObject<{ cipher; iv; keyVersion }>;            // cipher base64 ≤ NOTE_CIPHER_MAX, iv base64 of 12 bytes (16 chars), keyVersion int ≥ 1
  const noteInput   // gains: id?: uuid, locked?: true, cipher?, iv?, keyVersion?; refine: locked ⇒ id+cipher+iv+keyVersion and no content/templateId
  const noteUpdate  // gains: cipher?, iv?, expectedUpdatedAt?: iso datetime; refine: cipher ⇔ iv; cipher ⇒ expectedUpdatedAt; never both content and cipher
  const noteUnlock = z.object({ content: tiptapDoc });
  const vaultInput = z.object({ kdf, kdfParams, salt, wrappedByPassphrase, recoverySalt: nullable, wrappedByRecovery: nullable });
  const vaultPatch = vaultInput.partial().extend({ expectedUpdatedAt: z.iso.datetime() });
  preferencesInput  // gains notesAutoLock: z.enum(AUTO_LOCK)
  ```
- Columns: `notes.locked boolean not null default false`, `notes.cipher text`, `notes.iv text`, `notes.keyVersion integer`, check `notes_locked_has_cipher`. The `note_vaults` columns are exactly as in the spec's Data model. `user_preferences.notesAutoLock text not null default '5m'`.

- [ ] **Step 1: Write failing validation tests** (pure zod, no app):
  ```ts
  it("rejects cipher over 450000 chars with a readable message", () => {
    const r = noteUpdate.safeParse({ cipher: "A".repeat(450_004), iv: "A".repeat(16), expectedUpdatedAt: new Date().toISOString() });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.message).toBe("This locked note is too long to save. Split it into two notes.");
  });
  it("locked create needs id, cipher, iv, keyVersion", ...)
  it("cipher update needs expectedUpdatedAt", ...)
  it("content and cipher together are rejected", ...)
  it("notesAutoLock accepts only 1m 5m 15m blur", ...)
  ```
- [ ] **Step 2: Run them.** `pnpm --filter @gawi/api test locked-notes`. Expected: FAIL.
- [ ] **Step 3: Implement the validation**, then the schema. Use Drizzle `check()` for the constraint.
- [ ] **Step 4: Generate the migration.** `pnpm --filter @gawi/db generate --name locked_notes`. Expected: a new `0035_locked_notes.sql` with only ADD COLUMN, CREATE TABLE and ADD CONSTRAINT. Read it; it must not touch any other table.
- [ ] **Step 5: Apply locally only.** `pnpm --filter @gawi/db migrate` against local `gawi_dev`. Then run the tests: PASS.
- [ ] **Step 6: Commit.** `feat(db): locked notes schema and validation` (do not apply to Neon).

---

### Task 4: Note vault API

**Files:**
- Create: `apps/api/src/modules/note-vault/routes.ts`, `apps/api/src/modules/note-vault/service.ts`
- Modify: `apps/api/src/app.ts:95` (mount `.route("/api/me/note-vault", noteVaultRoutes)` before `/api/me`)
- Test: `apps/api/test/locked-notes.test.ts`

**Interfaces:**
- Consumes: `vaultInput`, `vaultPatch` (Task 3).
- Produces HTTP:
  - `GET /api/me/note-vault` returns `200 { kdf, kdfParams, salt, wrappedByPassphrase, recoverySalt, wrappedByRecovery, keyVersion, hasRecovery, recoveryCreatedAt, updatedAt }`, or 404.
  - `POST` creates it: 201, or 409 if one exists.
  - `PATCH` with `expectedUpdatedAt` returns 200, or 409 `{ updatedAt }` on mismatch.
  - `DELETE` returns 204 and, in one transaction, deletes `notes where locked and createdBy = user and workspaceId = personal`, then the vault.
- Service: `getVault(db, userId)`, `createVault(db, userId, input)`, `patchVault(db, userId, patch)`, `resetVault(db, userId)`.

- [ ] **Step 1: Write failing tests** with `signUp` and `req` from `test/helpers.ts`:
  - `GET is 404 before set-up`
  - `POST then GET returns the wrapped blobs`
  - `second POST is 409`
  - `PATCH with stale expectedUpdatedAt is 409`
  - `PATCH new passphrase wrap keeps recovery fields`
  - `DELETE removes only my locked notes`: also seed an unlocked note and another user's locked note, then check both remain.
  - `vault routes need a session`: expect 401.
- [ ] **Step 2: Run them.** `pnpm --filter @gawi/api test locked-notes`. Expected: FAIL (404 route).
- [ ] **Step 3: Implement the routes and service.** Find the personal workspace through `apps/api/src/lib/workspaces.ts`. Don't log request bodies.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): note vault endpoints`

---

### Task 5: Lock, unlock and locked-note handling in the notes API

**Files:**
- Modify: `apps/api/src/modules/notes/routes.ts`, `apps/api/src/modules/notes/service.ts` (`summaryCols`, `getNote`, `createNote`, `updateNote`, `exportMarkdown`), `apps/api/src/modules/files/routes.ts:28` and `files/service.ts` (`isLockedNote`), `apps/api/src/modules/search/service.ts:61` (return `locked`), `apps/api/src/modules/account/service.ts:47` (add `noteVault` and `lockedNotesNote` to `exportData`)
- Test: `apps/api/test/locked-notes.test.ts`

**Interfaces:**
- Consumes: `sealedInput`, `noteInput`, `noteUpdate`, `noteUnlock` (Task 3); a vault (Task 4).
- Produces:
  - `NoteSummary` gains `locked: boolean`; a locked note's `preview` is `""`.
  - `Note` gains `locked`, `cipher: string | null`, `iv: string | null`, `keyVersion: number | null`; `words` is `0` when locked.
  - `POST /notes/:id/lock` takes `{ cipher, iv, keyVersion }` and returns 200 `Note`.
  - `POST /notes/:id/unlock` takes `{ content }` and returns 200 `Note`.
  - `PATCH` on a locked note with a stale `expectedUpdatedAt` returns 409 `{ updatedAt }`.
  - Service functions: `lockNote(ctx, id, sealed)`, `unlockNote(ctx, id, content)`.
- Error copy (exact):
  - Attachments: 409 "Remove the photos and files first. Locked notes can't have them yet."
  - No vault: 409 "Set up locked notes first."
  - Content sent to a locked note: 400 "This note is locked. Open it to edit."
  - Upload to a locked note: 409 "Locked notes can't have photos or files yet."
  - Server export of a locked note: 409 "Export locked notes from the note itself while it's open."

- [ ] **Step 1: Write failing tests**:
  - `lock clears content and bodyText and stores cipher`: read the row from the DB directly and check `content` is the empty doc and `bodyText === ""`.
  - `failed lock leaves content untouched`: send a bad iv, get 400, then GET returns the original content and `locked: false`.
  - `lock in a shared workspace is 403`: use `signUpWithWorkspace`.
  - `lock with attachments is 409`
  - `lock without a vault is 409`
  - `create locked note with client id`
  - `PATCH content on locked note is 400`
  - `PATCH cipher with fresh expectedUpdatedAt saves; stale is 409 with updatedAt`
  - `PATCH title and pin on locked note works without expectedUpdatedAt`
  - `search by body word does not find a locked note; title word does`: use both `/notes?q=` and the global search.
  - `export of locked note is 409`
  - `upload to locked note is 409`
  - `unlock restores content and bodyText`
  - `account export contains cipher, not the text`: export JSON contains the cipher string and not the original body word. It also contains `noteVault` (the wrapped blobs, no secrets) and `lockedNotesNote: "Locked notes need your passphrase or recovery phrase to read."`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Lock runs in one transaction: check the vault exists, the note has no attachments and `locked = false`, then set `locked, cipher, iv, keyVersion`, `content = { type: "doc", content: [] }`, `bodyText = ""`.
  - For the conflict check, compare `expectedUpdatedAt` to `updatedAt` at millisecond precision inside the `UPDATE ... WHERE`. Zero rows on an existing note means 409.
  - The lock and unlock routes use `requireWorkspace({ personalOnly: true, minRole: "member" })`.
- [ ] **Step 4: Run the full API suite.** `pnpm --filter @gawi/api test`. Expected: PASS, including the existing notes and security tests.
- [ ] **Step 5: Commit.** `feat(api): lock and unlock notes, conflict check, locked search and export`

---

### Task 6: Auto-lock preference

**Files:**
- Modify: `apps/api/src/routes/me.ts:19` (read and write `notesAutoLock`), `apps/web/src/lib/preferences.ts` (type and default)
- Test: `apps/api/test/locked-notes.test.ts`

**Interfaces:**
- Produces: `/api/me` `preferences.notesAutoLock: "1m" | "5m" | "15m" | "blur"`; `PATCH` preferences accepts it.

- [ ] **Step 1: Write a failing test.** `notesAutoLock defaults to 5m and saves 15m`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(api): auto-lock preference`

---

### Task 7: Lock state and vault hooks (web)

**Files:**
- Create: `apps/web/src/features/notes/locked/lock-store.tsx`, `apps/web/src/features/notes/locked/vault-api.ts`
- Modify: the app providers file that wraps TanStack Query (mount `NoteLockProvider` inside it), `apps/web/src/lib/sign-out.ts` (call `lockAll("signout")`)

**Interfaces:**
- Consumes: `@gawi/notes-core` (Task 1), vault endpoints (Task 4), `notesAutoLock` (Task 6).
- Produces:
  ```ts
  type LockReason = "manual" | "idle" | "blur" | "signout" | "other-tab";
  function NoteLockProvider(props: { children: React.ReactNode }): JSX.Element;
  function useNoteLock(): {
    unlocked: boolean;
    msLeft: number | null;                       // until auto-lock; null when locked or mode is blur
    lastReason: LockReason | null;
    unlock(passphrase: string): Promise<void>;   // throws WrongPassphraseError
    unlockWithRecovery(phrase: string): Promise<void>;
    lockAll(reason: LockReason): Promise<void>;  // runs flush hooks first, then clears key and decrypted cache, posts on BroadcastChannel("gawi-lock")
    registerFlush(fn: () => Promise<void>): () => void;  // editor registers its pending-save flush
    keepOpen(): void;                            // resets idle timer (Keep open button)
    seal(doc: unknown, noteId: string): Promise<Sealed>;
    open(sealed: Sealed, noteId: string, keyVersion: number): Promise<TiptapDoc>;
  };
  // vault-api.ts
  useVault(); useCreateVault(); usePatchVault(); useResetVault();   // TanStack Query, key ["note-vault"]
  ```
- Rules:
  - The idle timer resets on `pointerdown`, `keydown` and `scroll` (capture phase, throttled to 1 s).
  - `blur` mode locks on `visibilitychange` to hidden.
  - A `lock` message from another tab locks this tab with reason `other-tab`.
  - On lock, remove the decrypted note queries with `queryClient.removeQueries({ queryKey: ["note-plain"] })`.
  - `userId` for the additional data comes from the session.

- [ ] **Step 1: Read** `apps/web/node_modules/next/dist/docs/` on client components and context providers.
- [ ] **Step 2: Implement.** Add `@gawi/notes-core` to `apps/web/package.json`.
- [ ] **Step 3: Typecheck.** `pnpm --filter @gawi/web typecheck`. Expected: no errors.
- [ ] **Step 4: Commit.** `feat(web): in-memory lock state and vault hooks` (behaviour is tested end to end in Task 10).

---

### Task 8: Set-up, unlock, forgot and reset screens (web)

**Files:**
- Create in `apps/web/src/features/notes/locked/`: `pixel-lock.tsx` (small and large habit-grid lock, open and closed, pop animation), `setup-dialog.tsx`, `unlock-card.tsx`, `forgot-dialog.tsx`, `reset-dialog.tsx`, `passphrase-meter.tsx`, `recovery-kit.ts` (text and PDF via the browser's print to PDF of a styled hidden page)

**Interfaces:**
- Consumes: `useNoteLock`, `useCreateVault`, `usePatchVault`, `useResetVault` (Task 7); `passphraseLongEnough`, `createVault`, `changePassphrase` (Task 1).
- Produces components:
  - `<LockedNotesSetup open onOpenChange onDone />`
  - `<UnlockCard noteTitle />`
  - `<ForgotPassphrase open onOpenChange />`
  - `<ResetLockedNotes open onOpenChange />`
  - `<PixelLock size="sm" | "lg" open={boolean} />`
- Behaviour follows the design reference views:
  - **setup** intro / pass / phrase / check / done. The check step asks for words 3, 7 and 11. "Skip, I accept the risk" appears only after a second warning.
  - **unlock** card / wrong / wait / forgot / reset / after. The wait is 30 s, then 1 min, then 5 min after each 3 wrong tries, kept in memory. The "after" view shows "Locked after N minutes without activity. Your last changes were encrypted and saved first."
  - Reset needs the word "delete" typed.
  - Use `Dialog` on desktop and `Drawer` on phone, the same as the existing note dialogs.
  - If the vault is Argon2id and `wasmAvailable()` is false, the unlock card shows "This browser can't open locked notes" instead of the passphrase field.
  - Skipping the recovery phrase saves the vault with null recovery fields.
  - `@zxcvbn-ts/core` and `@zxcvbn-ts/language-en` load with `import()` inside `passphrase-meter.tsx` only.

- [ ] **Step 1: Add** `@zxcvbn-ts/core` and `@zxcvbn-ts/language-en` to web (versions checked first).
- [ ] **Step 2: Implement** each component against the matching design view, light and dark.
- [ ] **Step 3: Typecheck.** `pnpm --filter @gawi/web typecheck`. Expected: no errors.
- [ ] **Step 4: Commit.** `feat(web): locked notes set-up, unlock, forgot and reset`

---

### Task 9: Notes list, editor, lock sheets, copy line and export (web)

**Files:**
- Modify: `apps/web/src/features/notes/api.ts` (`useLockNote`, `useUnlockNote`, `useCreateLockedNote`, `usePlainNote`), `notes-view.tsx` (lock icon, "Locked" / "Open on this device" preview, Locked filter chip, green open bar with countdown and Lock now, "New locked note" in the New menu when Personal), `note-editor.tsx` (locked mode), `note-route.tsx` (show `UnlockCard` when locked and not unlocked)
- Create in `apps/web/src/features/notes/locked/`: `lock-sheet.tsx` (lock confirm, photos block, first-time set-up, remove lock; the confirm says the title and tags stay readable, and that older backups keep the readable text until they expire), `copy-line.tsx` (toolbar button and floating "Copy" next to the clicked block), `conflict-bar.tsx`, `export-sheet.tsx`, `lock-bar.tsx` (in-note countdown and 30-seconds warning with Keep open)

**Interfaces:**
- Consumes: Tasks 5, 7 and 8.
- Produces:
  - `usePlainNote(ws, note)` uses query key `["note-plain", note.id, note.updatedAt]` and returns the decrypted doc through `useNoteLock().open`.
  - Editor locked mode:
    - On autosave (the existing 800 ms debounce, page hide and close), call `seal(doc, id)` and `PATCH { cipher, iv, expectedUpdatedAt: note.updatedAt }`.
    - Register a flush with `registerFlush`.
    - On 409, show `<ConflictBar>` with "This note changed somewhere else", "Load the newer version" (the default) and "Keep mine" (re-sends with the new `updatedAt`).
    - The footer says "Encrypted on this device" and shows a word count from the browser.
    - Warn once the sealed size passes 400,000 characters: "This locked note is getting long. Split it before it reaches the limit."
  - Copy line:
    - Uses `navigator.clipboard.writeText(blockText)`.
    - After 30 s, writes `""` if `document.hasFocus()`.
    - Toast: "Copied. Gawi will clear it in 30 seconds while Gawi is open."
  - Export sheet: builds Markdown with `docMarkdown` from `@gawi/notes-core` and downloads it as a `Blob`, with the warning "This file isn't encrypted." The note menu's server export link is hidden for locked notes.
  - Attachments panel on a locked note: replaced by "Photos and files can't be added to locked notes yet."

- [ ] **Step 1: Implement**, with every view matching the design reference sections list, editor, lock and export.
- [ ] **Step 2: Typecheck.** `pnpm --filter @gawi/web typecheck`. Expected: no errors.
- [ ] **Step 3: Commit.** `feat(web): lock notes in the list and editor`

---

### Task 10: Search hint, Settings card, privacy notice, end-to-end tests

**Files:**
- Modify: the command palette results component (find it with `grep -rn "notes" apps/web/src/components | grep -i search`). For locked note results add the pixel lock, "Locked note · title match" and, when locked, the hint "Words inside your N locked notes aren't searched, only their titles." with an "Unlock to search inside them" link. When unlocked, search the decrypted docs in memory and label those matches "Searched on this device".
- Create: `apps/web/src/features/settings/locked-notes.tsx` (the card: on/off, change passphrase, auto-lock select, new recovery phrase, reset; when `hasRecovery` is false it shows "You have no recovery phrase. If you forget your passphrase, your locked notes are gone." with a Make one button); mount it in `apps/web/src/features/settings/security.tsx`.
- Modify: `apps/web/src/features/settings/data.tsx` (line: "Locked notes stay encrypted in the download. You need your passphrase or recovery phrase to read them."), `apps/web/src/app/(legal)/privacy/page.tsx` (paragraph: "Locked notes are encrypted on your device before they are saved. Gawi can't read them and can't recover them if you lose both your passphrase and your recovery phrase.")
- Create: `apps/web/e2e/locked-notes.spec.mjs`
- Modify: `docs/BUILD-STATUS.md` (tick locked notes)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write the Playwright spec**, following the style of `apps/web/e2e/notes.spec.mjs`, with these tests:
  - `set up, lock, reload stays locked, unlock opens`
  - `no plaintext body is sent`: record every request with `page.on("request")` while typing a unique word into a locked note, then check no request body contains that word.
  - `auto-lock saves the last edit first`: `page.clock.install()`, type a word, `page.clock.fastForward("05:01")` before the 800 ms debounce flushes, unlock again, check the word is there.
  - `second tab locks with the first`: two pages in one context, Lock now in page A, page B shows the unlock card.
  - `forgot with recovery phrase sets a new passphrase`
  - `wrong passphrase three times shows the wait`
  - `locked note can't take photos`
  - `search finds locked note by title only`
- [ ] **Step 2: Run it and watch it fail** on the parts not yet built.
  Run: start the API on 3001 and web on 3917 (`BETTER_AUTH_URL=http://localhost:3917`), then `pnpm --filter @gawi/web e2e locked-notes`.
  Expected: failures in search and settings only.
- [ ] **Step 3: Implement** the search hint, the Settings card, the Data line and the privacy paragraph.
- [ ] **Step 4: Run all of these.** `pnpm --filter @gawi/web e2e locked-notes && pnpm --filter @gawi/web typecheck && pnpm --filter @gawi/api test && pnpm --filter @gawi/notes-core test`. Expected: all PASS. Stop both dev servers right after.
- [ ] **Step 5: Look at it.** Take screenshots of list, unlock, editor and settings at 390 and 1440, light and dark. Compare them against the design reference and fix differences.
- [ ] **Step 6: Commit and push**, and tick BUILD-STATUS. `feat(notes): locked notes search, settings and end-to-end tests`

---

## After the last task

- Run a whole-branch review.
- Then ask the user, one question each, before: applying `0035_locked_notes.sql` to Neon, merging `feat/phase-1b` to main, deploying.
