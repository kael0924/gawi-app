# Locked notes: design

Date: 2026-12-28. Status: ready for approval.
Design reference: `docs/design/gawi-proposal/locked-notes.html` (artifact "Gawi design proposal", page S11).
Background: `docs/design/locked-notes-research.md` (reference products, crypto facts with sources) and
`docs/design/locked-notes-code-audit.md` (every current Notes control, with file:line).

## Intent

The user keeps passwords and other secrets in notes, the way they did in Obsidian. Today Gawi notes are stored
as readable text in Neon (`notes.content` jsonb and `notes.bodyText`), so anyone with database access, a leaked
backup or a server bug could read them. Locked notes let a person put a lock on any note in their Personal space.
The note body is encrypted in the browser with a key only the person can open, before it leaves the device. The
server stores only ciphertext and cannot decrypt it.

Success: the person can keep logins in Gawi and copy them quickly, and nobody but them (not Gawi, not a database
copy) can read those notes. Losing both the passphrase and the recovery phrase loses the notes, and the product
says so plainly before that can happen.

## Goals

- Lock and unlock any note in the Personal workspace. One passphrase opens all locked notes.
- End-to-end encryption: plaintext of a locked note body never reaches the server, logs, analytics or the
  search index.
- Same Notes list and same Tiptap editor. A locked note feels like a normal note once open.
- Auto-lock after inactivity, Lock now, and lock in every open tab together.
- Recovery phrase made at set-up; forgot-passphrase flow; reset as a last resort.
- Copy-line helper for logins.
- Settings → Security card; export behaviour that never silently drops or leaks locked notes.

## Non-goals (this version)

- Locking notes in shared (Household) workspaces, or sharing a locked note.
- Encrypting attachments (photos, PDFs). Locked notes simply can't have them.
- Encrypting titles or tags.
- A password manager: no generator for site passwords, no autofill, no breach checks, no browser extension.
- Native mobile (Expo) support. The Mac desktop app loads the live site, so it works there with no extra work.
- Locking diary entries or other modules.

## Anti-goals (a failure even if it "works")

- Any path where locked plaintext is sent to the server: autosave, Quick log, search, export, error reports.
- Calling something "locked", "protected" or "private" when it is not actually encrypted.
- Silent data loss: notes split across old and new passphrases, or a reset that deletes without a typed confirm.
- Keeping the key in localStorage, sessionStorage, IndexedDB or a cookie.

## Approaches considered

1. **A lock on a normal note (chosen).** Same list and editor; a `locked` flag plus ciphertext on the note row.
   Cheapest to build, nothing new to learn, keeps tags, pin, sort and title search. Trade-off: titles and tags
   stay readable.
2. **A separate password vault screen** with structured entries (site, username, password). Better for pure
   credentials, but it is a second product inside Gawi, duplicates Notes, and goes against "reuse before building".
3. **Server-side encryption with a server key** (like `AI_KEY_SECRET`). Easy, but the server can still read the
   notes, so it doesn't meet the goal. Rejected.

The user said "go with your recommendations", so approach 1 and the recommended answers below are the decisions.

## Decisions

| Question | Decision |
|---|---|
| Shape | Lock on a normal note (approach 1). |
| Scope | Personal workspace only. API rejects lock in shared workspaces (409); the UI explains why. |
| Titles and tags | Stay plaintext. The lock sheet tells people to keep secrets out of titles. |
| Recovery phrase | Required at set-up. A "Skip, I accept the risk" link appears only on a second warning; skipping is recorded and Settings keeps nudging to make one. |
| Auto-lock default | 5 minutes of no activity. Options: 1 min, 5 min, 15 min, when I leave the tab. |
| Unlock scope | One unlock opens all locked notes in that tab. Locking (manual, idle, sign-out) locks every tab via `BroadcastChannel`. Unlocking does not spread to other tabs. |
| Attachments | Not allowed on locked notes. Locking a note that has attachments is blocked until they are removed. |
| Privacy notice | Add a paragraph: locked note text is end-to-end encrypted, Gawi cannot read or recover it. |
| Wording | "Locked note", "passphrase", "recovery phrase". Never "protected". |

## Crypto design

All in the browser with Web Crypto (`crypto.subtle`), in a small shared module (proposed `packages/crypto-notes`
or `apps/web/src/features/notes/locked/crypto.ts`; builder's choice) with unit tests.

- **Notes key:** random 256-bit AES-GCM key per user, made at set-up. Stored only wrapped.
- **Passphrase key:** Argon2id via `hash-wasm` (MIT), parameters stored per vault. Default m = 19 MiB, t = 2,
  p = 1 (OWASP minimum); builder may raise memory if unlock stays under ~1.5 s on a mid-range phone. Fallback when
  WASM is unavailable: PBKDF2-SHA256, 600,000 iterations. 16-byte random salt. The derived key is an AES-KW key.
- **Recovery key:** 12 BIP39 English words (`@scure/bip39`, MIT, 128 bits with checksum). Because the phrase has
  full entropy, derive the AES-KW key with HKDF-SHA256 (own salt), not a slow KDF.
- **Wrapping:** notes key wrapped with AES-KW twice: by the passphrase key and by the recovery key. Changing the
  passphrase re-wraps only; notes are never re-encrypted. After unwrap, re-import as non-extractable.
- **Wrong passphrase signal:** AES-KW unwrap integrity failure. Nothing is sent to the server on a failed try.
- **Per note:** AES-256-GCM, fresh random 12-byte IV on every save, 128-bit tag, additional data
  `gawi-note|v1|<userId>|<noteId>|<keyVersion>`. Plaintext payload is `JSON.stringify({ v: 1, doc })` where `doc`
  is the Tiptap JSON. Stored base64.
- **KDF fallback:** chosen once, at set-up. If WebAssembly is unavailable then, the vault uses PBKDF2. A device without
  WebAssembly can't open an Argon2id vault and shows "This browser can't open locked notes" (every current browser
  supports WebAssembly, so this is a rare edge). (My call.)
- **keyVersion:** integer, always 1 in this version. It is kept (and bound into the additional data) so a later
  key-rotation feature can tell old and new ciphertext apart. Reset deletes the locked notes and the vault, so a new
  vault starts at 1 again with no old notes left to confuse. (My call, from the builder check.)
- **Passphrase rules:** at least 15 characters, no composition rules, strength shown with `@zxcvbn-ts/core`
  (MIT), loaded lazily on the set-up and change dialogs only. Continue is enabled at 15+ characters and matching
  confirm; the meter is advice. No passphrase hints (they'd be stored readable).
- **Wrong-try cooldown:** client-side only: after 3 wrong tries 30 s, then 1 min, then 5 min, kept in memory for the
  tab. The slow KDF is the real protection; this is to slow casual guessing on a shared computer.

## Data model (migration `0035_locked_notes`)

New table `note_vaults` (one per user):

- `userId uuid` PK, FK `user.id` on delete cascade
- `kdf text` (`argon2id` | `pbkdf2-sha256`), `kdfParams jsonb`, `salt text`
- `wrappedByPassphrase text`
- `recoverySalt text null`, `wrappedByRecovery text null` (null only if recovery was skipped)
- `keyVersion integer not null default 1`
- `recoveryCreatedAt timestamptz null`, `createdAt`, `updatedAt`

`notes` gains:

- `locked boolean not null default false`
- `cipher text null`, `iv text null`, `keyVersion integer null`
- check constraint: `locked = false OR (cipher IS NOT NULL AND iv IS NOT NULL AND keyVersion IS NOT NULL)`
- When `locked`, the server keeps `content` = empty doc and `bodyText` = '' so preview, word count and the
  `notes_search_idx` tsvector hold nothing from the body.

`user_preferences` gains `notesAutoLock text not null default '5m'` (`1m` | `5m` | `15m` | `blur`).

Validation (`packages/validation/src/notes.ts`): `cipher` base64, max 450 KB (300 KB doc × ~1.37 base64 overhead,
plus margin); `iv` base64 of 12 bytes.

Migrations follow the existing rule: new file only, never edit an applied one. Applying it to Neon needs the
user's explicit approval.

## API (Hono, `apps/api/src/modules/notes` and a new `note-vault` module)

- `GET /api/me/note-vault`: wrapped blobs, kdf, params, keyVersion, `hasRecovery`. 404 when not set up.
- `POST /api/me/note-vault`: create (409 if one exists).
- `PATCH /api/me/note-vault`: replace `wrappedByPassphrase` (change passphrase, recovery reset of passphrase) and/or
  recovery fields (new recovery phrase). Requires the current `updatedAt` to avoid lost updates.
- `DELETE /api/me/note-vault`: reset. One transaction deletes every locked note the user created in their Personal
  workspace, then the vault.
- `POST /api/w/:ws/notes` accepts `{ title, tags, locked: true, cipher, iv, keyVersion }` for a new locked note.
- `PATCH /api/w/:ws/notes/:id` on a locked note accepts `cipher`, `iv`, `title`, `pinned`, tags; rejects `content`
  (400). On a normal note it rejects `cipher`.
- `POST /api/w/:ws/notes/:id/lock` `{ cipher, iv, keyVersion }`: sets `locked`, stores cipher, clears
  `content`/`bodyText`. 409 if the workspace is not personal, the note has attachments, or no vault exists.
- **Conflicts:** `PATCH` on a locked note must send `expectedUpdatedAt`; the server returns 409 with the current
  `updatedAt` if it differs, because ciphertext can't be merged and last-write-wins would silently lose edits from
  another tab or device. The editor then shows a bar: "This note changed somewhere else" with "Load the newer
  version" (default) or "Keep mine" (overwrites). Normal notes keep today's behaviour. (My call.)
- `POST /api/w/:ws/notes/:id/unlock` `{ content }`: removes the lock, stores content, recomputes `bodyText`.
- Lists and `GET note` return `locked`, and for locked notes `cipher`, `iv`, `keyVersion` and an empty preview.
- Files: attaching to a locked note returns 409 (`files/service.ts`).
- Search service: unchanged query; locked rows match by title only because `bodyText` is empty. Return `locked`
  so the palette can show the lock.
- Markdown export route returns 409 for locked notes (export runs in the browser instead).
- Account `exportData`: include `locked`, `cipher`, `iv`, `keyVersion` per note and the vault's wrapped blobs, plus
  a note in the JSON that locked notes need the passphrase or recovery phrase.
- Server never logs request bodies for these routes.

## Web app

- **Lock state store:** memory only (React context or Zustand), holds the non-extractable notes key and decrypted
  docs. Idle timer resets on pointer, key and scroll activity inside the app; `blur` mode locks on
  `visibilitychange` to hidden. Lock = clear key, destroy the editor, remove decrypted notes from the TanStack Query
  cache, post `{ type: 'lock' }` on `BroadcastChannel('gawi-lock')`. Also lock on sign-out.
- **Editor:** same Tiptap editor. For locked notes, autosave (800 ms debounce, page hide, editor close, and right
  before an auto-lock) encrypts and sends `{ cipher, iv }`. Footer says "Encrypted on this device"; word count is
  computed in the browser. Size warning near the cipher limit.
- **Copy line:** button in the toolbar and a floating "Copy" next to the clicked line. Writes the block's text with
  `navigator.clipboard.writeText`; after 30 s writes an empty string if the document still has focus. Toast says
  "while Gawi is open", never promises more.
- **Lock sheet honesty:** locking an existing note deletes the readable copy from the live database, but Neon's
  point-in-time history and earlier backups keep it until they expire. The lock sheet says so (as drawn), without a
  number of days. Writing secrets straight into a "New locked note" avoids this, and the New menu offers it.
- **List:** pixel lock (`GawiIcon name="lock"`), preview replaced by "Locked" / "Open on this device", "Locked"
  filter chip, green open bar with countdown and Lock now. New menu gains "New locked note" in Personal.
- **Unlock card**, **set-up wizard**, **forgot/reset**, **lock and remove-lock sheets**, **search palette hint**,
  **Settings → Security card** (`features/settings/locked-notes.tsx`), **Data & account line**, **export sheet**:
  as drawn in the design reference. Dialogs are shadcn `Dialog` on desktop, `Drawer` on phone.
- **Client export:** move the Tiptap-to-Markdown converter from `apps/api/src/lib/tiptap.ts` into a shared package
  so the browser can export an open locked note as a Blob.
- **Quick log, Today, widgets:** do not read locked notes (they don't today; keep it that way).

## Constraints

- Next 16 conventions: read `apps/web/node_modules/next/dist/docs/` before writing Next code (AGENTS.md).
- Auth pages are not touched.
- Brand: habit-grid pixel icons, green for "open", no emoji, gradients or purple. Light and dark. Reduced motion.
- New dependencies: `hash-wasm`, `@scure/bip39`, `@zxcvbn-ts/core` (+ English language pack), all MIT. Check current
  versions and docs before use.
- Approvals still required separately: applying the migration to Neon, merging to main, deploying.

## Testing

- Crypto module unit tests: wrap/unwrap round trip, wrong passphrase fails, recovery path, AAD mismatch (note id or
  user id swapped) fails, IV uniqueness across saves, PBKDF2 fallback.
- API tests (existing `apps/api/test` style): lock/unlock, reject `content` on locked notes, reject lock in a shared
  workspace, reject lock with attachments, reject attachment upload on locked note, search doesn't match body
  words of locked notes, server export 409, account export contains cipher not plaintext, reset deletes only the
  user's locked notes.
- Browser check (Playwright): set-up, lock, reload (stays locked), unlock, edit, auto-lock, second tab locks with
  the first, forgot with recovery phrase. Confirm by inspecting network requests that no plaintext body is sent.

## Calls made after the builder check

keyVersion stays 1 for now; KDF fallback chosen at set-up only; an `updatedAt` conflict check plus a conflict bar for
locked notes; the lock sheet states that backups keep older readable copies. The design reference names
`PUT /note-vault`; this document's `PATCH` wins.

## Left to the builder

- Exact module location for the crypto code and the lock store.
- Argon2id memory above the OWASP minimum, after measuring on a phone.
- Whether `PATCH /note-vault` uses `updatedAt` or a version counter for concurrency.
- Copy of microcopy not shown in the design reference, following its tone.
- Recovery kit PDF layout (the 12 words, date, short instructions; generated in the browser).
