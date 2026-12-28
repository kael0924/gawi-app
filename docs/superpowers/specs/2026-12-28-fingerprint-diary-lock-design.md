# Fingerprint unlock and Diary lock: design

Date: 2026-12-28. Status: written for approval.
Proposal (the look, approved): `docs/design/gawi-proposal/fingerprint-lock.html`.
Builds on: `docs/superpowers/specs/2026-12-28-locked-notes-design.md`.

## Why

Typing a 15+ character passphrase every time the notes lock again is slow, so people pick a longer auto-lock or stop
locking. A fingerprint makes "lock often" cheap. Diary holds the most personal writing in Gawi and today opens for
anyone using a signed-in laptop or phone; the owner wants it behind the same lock.

## Goals

- Open locked notes with Touch ID (Mac browsers), phone fingerprint or face, or Windows Hello, where the device can.
- Set up per device in Settings; list, name and remove devices.
- Optional "Lock Diary too": Diary shows the unlock card until the notes lock is open, and locks with it.
- Search shows a locked Diary day by date only.
- The fingerprint never reaches Gawi. The server never holds anything that opens the notes on its own.

## Non-goals

- Fingerprint sign-in to the account. Sign-in pages and Better Auth stay as they are.
- Encrypting Diary entries. Diary lock is a screen lock (decided with the owner: "Screen lock").
- Touch ID inside the Gawi Mac app (Electron). Separate later step after a real test; until then the Mac app shows
  the passphrase only.
- A separate Diary passphrase or timer.

## Anti-goals (a failure even if it works)

- A fingerprint failure that locks someone out or counts towards the wrong-passphrase wait.
- Any way to open locked notes from server data alone.
- Diary words, moods or calendar colours visible behind the lock card or in search while locked.
- Changes to sign-in, the auth tables or the auth pages.

## Approaches considered

- **A. Gawi talks to the reader directly (chosen by the owner).** WebAuthn `navigator.credentials` with the PRF
  extension, called from Gawi's own code. The PRF output wraps the notes key; the server stores one wrapped copy per
  device in a new table. No change to sign-in.
- **B. Better Auth passkey plugin.** Its own `passkey` table and server verification, but every enrolled fingerprint
  also becomes a sign-in method, which changes the account's sign-in surface and touches auth config. The notes
  unwrapping would still be Gawi's own code, so it saves little. Rejected.
- **C. Store the notes key on the device** (IndexedDB, non-extractable). Works without PRF, but anyone with the
  unlocked device profile opens the notes with no fingerprint. Rejected.

## How it works

### Crypto (packages/notes-core)

- Enrolment: `navigator.credentials.create` with `authenticatorSelection: { residentKey: "preferred",
  userVerification: "required" }` and `extensions: { prf: { eval: { first: prfSalt } } }`, where `prfSalt` is 32
  random bytes made in the browser. Keep the credential only if `getClientExtensionResults().prf.enabled` is true.
  If the create response did not return `prf.results.first` (many authenticators only give it on `get`), run one
  `navigator.credentials.get` for that credential straight away to get it.
- From the PRF output, derive an AES-KW key with HKDF-SHA-256 (`info = "gawi notes passkey v1"`, salt = the
  user id bytes). Wrap the notes key with it, exactly like the passphrase and recovery wraps.
- The live notes key is non-extractable, so it cannot be wrapped. Enrolment always asks for the passphrase once
  (even when the notes are open), unwraps an extractable copy from the passphrase blob, wraps it, and drops it.
  This matches the proposal copy "Asks for your passphrase once, then your fingerprint". `enrolPasskey` therefore
  takes the vault and the passphrase, not a key.
- If `prf.enabled` is false, or no PRF result comes back from the follow-up `get`, write no row and show "This
  device can't unlock with a fingerprint." The website cannot delete the credential it just made on the device;
  that leftover is harmless (it opens nothing) and is accepted.
- Unlock: `navigator.credentials.get` with `allowCredentials` = this user's credential ids, `userVerification:
  "required"`, and `prf: { evalByCredential: { [id]: { first: prfSalt } } }`. Pick the row matching the returned
  credential id, derive the key, unwrap. A wrong or failed unwrap surfaces as "Fingerprint didn't work".
- Challenges are random bytes made in the browser. The server does not verify assertions: security rests on the
  PRF secret, which only the authenticator can produce after user verification. Without it the stored blob is
  useless, the same as the passphrase blob.
- rpId: the page host (`gawi.forgeplayground.com`, `localhost` in dev). Credentials therefore work only on that
  host; a preview URL simply won't offer the option.
- New exports: `prfSupported()`, `enrolPasskey(vault, passphrase, user) → { credentialId, prfSalt, wrappedByPasskey,
  transports }`, `unwrapWithPasskey(vault, passkeys) → CryptoKey`, plus `PasskeyCancelledError` and
  `PasskeyFailedError`.

### Data (packages/db)

New table `note_vault_passkeys`, migration `packages/db/migrations/0036_note_vault_passkeys.sql` (latest applied is
0035_locked_notes; new file only):

| column | type | notes |
|---|---|---|
| id | uuid pk | |
| userId | uuid, FK note_vaults.userId, on delete cascade | so "Reset locked notes" removes every device |
| credentialId | text, unique | base64url |
| name | text | "This Mac (Chrome)" style, editable later |
| prfSalt | text | base64 |
| wrappedByPasskey | text | AES-KW blob |
| keyVersion | integer | must equal the vault's keyVersion; a guard only. Today the only thing that changes the key is Reset, which deletes the vault and, by cascade, every row, so there is no "stale row" state in the UI |
| transports | jsonb text[] | hint for `allowCredentials` |
| createdAt, lastUsedAt | timestamptz | |

Neon gets the migration only after the owner approves it.

### API (apps/api, module note-vault)

- `GET /api/me/note-vault` also returns `passkeys: [{ id, credentialId, name, prfSalt, wrappedByPasskey,
  keyVersion, transports, createdAt, lastUsedAt }]`.
- `POST /api/me/note-vault/passkeys` adds one row (validated with zod in packages/validation; keyVersion must
  match the vault; max 10 per person).
- `PATCH /api/me/note-vault/passkeys/:id/used` sets lastUsedAt (fire and forget).
- `DELETE /api/me/note-vault/passkeys/:id` removes one row. Owner-only by userId.
- Changing the passphrase keeps the rows (the notes key is unchanged). Anything that bumps keyVersion (reset,
  rekey) makes old rows unusable; reset deletes them via cascade.

### Web (apps/web)

- `lock-store.tsx`: add `unlockWithPasskey()` next to `unlock()`, built on the existing `finishUnlock`, so the epoch
  guard, auto-lock and cross-tab locking apply unchanged. Failures never touch `wrong-tries.ts`.
- `unlock-card.tsx`: when this device has a usable passkey row and `prfSupported()`, lead with "Unlock with
  fingerprint" and a "Use passphrase instead" link; states ready, waiting, failed, passphrase, as in the proposal.
  Otherwise the card is unchanged. "This device has one" = a credential id remembered in localStorage at enrolment
  (only the id, no secret), checked against the server list. If localStorage has no id but the server lists rows
  (cleared browser data, synced passkey on another device), the passphrase card shows a small "Use fingerprint"
  link that tries all listed credentials; success re-saves the id.
- The fingerprint prompt starts only from a button press, never on page load. `NotAllowedError` (cancelled or
  timed out) returns to the ready state with no message. Any other failure, or an unwrap failure, shows the failed
  state. There is no cap on fingerprint tries; they never touch the wrong-passphrase wait.
- `features/settings/locked-notes.tsx`: card title "Locked notes and Diary"; rows Fingerprint (list, Add this
  device, Remove) and Lock Diary too (switch). Adding asks for the passphrase once if the notes are locked, then the
  fingerprint. Copy as in the proposal.
- Preference `diaryLock: boolean` (default false) in `packages/validation/src/settings.ts` preferences, beside
  `notesAutoLock`. Turning it on with no vault opens the existing locked-notes set-up first and turns it on when
  set-up finishes. Turning it off needs the notes unlocked (the switch shows the unlock card first). When no vault
  exists (for example after Reset) the flag is ignored and Reset also sets it back to off.
- Scope of the Diary lock, as the owner decided (screen lock): the Diary pages (`/diary`, `/diary/[date]`, including
  their calendar and search side panel) and the Cmd-K search rows. Review moods, On this day on Today, Today's mood
  buttons and exports keep working. The search API still returns snippets; the client hides them while locked.
- `features/diary/diary-view.tsx` and the `/diary/[date]` route: when `diaryLock` is on and notes are locked,
  render the unlock card ("Diary is locked") and do not run the diary queries (`enabled: false`). On lock, remove
  `["diary-day"]`, `["diary-month"]`, `["diary-search"]`, `["diary-otd"]` from the query cache, at the same moment
  locked notes drop their key. The header shows the "Open · Lock now" pill while open.
- `features/search/search.tsx`: diary hits get `lock: "locked"` and no snippet or mood while Diary is locked
  (the row type already supports `lock`).
- Today's mood buttons keep working while locked (they only save a mood).

## Constraints

- Owner design rules: no emoji, gradients, purple or sparkles; pixel lock and 7x7 icons; light and dark; 44px
  phone targets; reduced motion respected (the waiting pulse stops).
- No change to sign-in pages or Better Auth config. No edits to applied migrations. Neon migration, merge and
  deploy each need the owner's approval.
- CSP needs no change (WebAuthn is not script).

## Testing

- notes-core unit tests: HKDF derivation is stable; wrap with PRF output then unwrap returns the same key; a
  different PRF output fails with `PasskeyFailedError`.
- API tests: add, list, delete, owner-only, keyVersion mismatch refused, 10-device cap, cascade on vault reset.
- Playwright with a Chrome virtual authenticator (CDP `WebAuthn.addVirtualAuthenticator` with
  `hasPrf: true`, `hasUserVerification: true`, `isUserVerified: true`): enrol, lock, unlock with fingerprint,
  cancelled fingerprint falls back without counting a wrong try, remove device hides the button, Diary lock hides
  content and search snippets, Diary opens and locks with notes.

## Left to the builder

File layout inside notes-core, exact copy of error toasts beyond the proposal, and device naming
(from `navigator.userAgentData` or the user agent, editable later).
