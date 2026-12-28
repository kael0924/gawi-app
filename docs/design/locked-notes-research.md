# Locked notes — research

Research for Gawi's locked notes: end-to-end encrypted in the browser, one separate passphrase, personal notes only, a lock on a regular Tiptap note. Checked 2026-12-28 against official docs where possible. Anything I could not confirm from a primary source is marked **unverified**.

---

## Part 1 — Reference products

### Apple Notes (locked notes)
Sources: [Lock notes on iPhone/iPad](https://support.apple.com/en-us/102537), [Lock notes on Mac](https://support.apple.com/guide/notes/not28c5f5468), [Platform Security: Notes](https://support.apple.com/guide/security/notes-security-sec1782bcab1/web)
- **Flow:** More (…) → Lock. The note stays open while you edit it and locks when you leave. To open it, tap "View Note" → Face ID / Touch ID / password. The password is either the device passcode or a separate Notes password with an optional hint.
- **Title visible?** The docs say only that the contents are hidden. Title or first-line visibility is **unverified** in Apple's docs, though commonly observed behaviour is that the title shows in the list.
- **One vs all:** One unlock covers everything: "all locked notes in that account stay unlocked while you're using Notes" (Mac).
- **Relock:** After "several minutes" of inactivity, when you quit Notes, or when the device sleeps. A lock button next to search closes all of them at once. No exact timeout is published.
- **Forgotten password:** Apple can't recover it. You can reset the password with your Apple Account password, but notes locked with the old password still need the old one. Entering an old password lets you upgrade that note to the current one. A hint is shown after 3 wrong tries. Changing the password **re-wraps** the keys of existing notes.
- **Crypto:** PBKDF2-SHA256 (iteration count not published) produces a 16-byte key, and the note and supported attachments are encrypted with AES-GCM.
- **Restrictions:** You can't lock notes that have tags, PDFs, audio, video or iWork files, notes in IMAP accounts, or shared notes (stop sharing first).
- **Adopt:** one unlock opens all; a visible "lock all now" button; hint shown after repeated failures; re-wrap on password change.
- **Avoid:** a password reset that silently leaves old notes on a different password. This "multiple passwords" state confuses people. Gawi should have exactly one key hierarchy.

### Bear (encrypted notes, Pro)
Sources: [How to encrypt & lock notes](https://bear.app/faq/how-to-encrypt-lock-notes-with-bear/), [Encryption under the hood](https://bear.app/faq/how-does-encryption-in-bear-work-under-the-hood), [Bear blog 2019](https://blog.bear.app/2019/09/how-to-use-individual-note-encryption-bear-pro/)
- **Flow:** Long-press / right-click → Add Password (Privacy menu on Mac). You set one Note Password plus an optional hint the first time. Face ID / Touch ID is turned on automatically where available.
- **Title visible?** **Yes.** Encrypted notes "only display titles (if available) in the Note List; previews are obfuscated even if a note is unlocked". Community reports say only the title is searchable (**unverified** officially).
- **One vs all / relock:** Not documented (**unverified**).
- **Forgotten password:** "we cannot retrieve or reset it, and we cannot recover your locked notes." In "Delete Password Mode" you must delete all locked notes and empty the Trash before you can set a new password.
- **Crypto:** AES-256-GCM with a per-note key, via the Themis library (ZRTP KDF).
- **Restrictions:** No Apple Watch, Siri, Shortcuts, Share Extension or Widgets access. x-callback-url is limited. Backups keep encrypted notes encrypted. Behaviour with tags and attachments is undocumented (**unverified**).
- **Adopt:** title visible with the preview always hidden, which is exactly Gawi's plan. Backups and exports stay as ciphertext.
- **Avoid:** making people delete every locked note before they can start over. Gawi should offer a recovery key instead.

### Standard Notes (protected notes + account E2EE)
Sources: [Encryption](https://standardnotes.com/help/security/encryption), [Local data encryption (help/79)](https://standardnotes.com/help/79), 3.6 release notes ([mirror](https://newreleases.io/project/github/standardnotes/app/release/3.6.2))
- **Two separate things.** (1) *Everything* is E2EE under the account password. (2) "Protect note" is an **access gate**, not an extra layer of encryption. It asks for the app passcode (or biometrics on mobile, or the account password if there's no passcode) before showing the note.
- **Remember duration:** Protections can be "remembered" for a period you choose, from 5 minutes up to 1 week, and you can turn protection back on early from settings.
- **Title:** Item content is encrypted client-side. Titles live inside the encrypted content, so the server can't see them (inferred from the data model; not stated in so many words). The item UUID and version are readable but authenticated.
- **Crypto:** Argon2id (64 MiB, 5 iterations, p=1, 128-bit salt) produces a 512-bit output, split into a local `masterKey` and a `serverPassword`. Items use XChaCha20-Poly1305 with a **per-item key** wrapped by an items key, which is wrapped by the master key. Help/79 says passcode keys are held **in memory only** and wiped on lock.
- **Forgotten password:** The server never has the master key. No recovery flow is documented, so the data is lost (inferred).
- **Adopt:** key hierarchy (per-note key → data key → passphrase key); keys only in memory; a choice of remember durations.
- **Avoid:** calling a UI gate "protected", which misleads people. Gawi's lock must be real encryption, and the UI should say so.

### Joplin (E2EE)
Sources: [E2EE user guide](https://joplinapp.org/help/apps/sync/e2ee), [E2EE spec](https://joplinapp.org/help/dev/spec/e2ee)
- **Flow:** You turn it on from one device. That creates a Master Key protected by a password, and other devices ask for the password once the key syncs to them. Encryption is all or nothing across sync, not per note.
- **Title:** The docs don't say which fields are encrypted (**unverified**). Encrypted items may show briefly until background decryption finishes.
- **Forgotten password:** "for security reason, it cannot be recovered."
- **Password change:** "all keys are reencrypted with the new password", with no need to re-encrypt notes. This is the re-wrap pattern.
- **Adopt:** a password change only re-wraps keys.
- **Avoid:** whole-vault encryption with no recovery, and the multiple-master-key mess that comes from enabling encryption on two devices at once. Gawi should create the vault key once, on the server-side record, with a single source of truth.

### Proton (recovery phrase)
Source: [Recovery phrase](https://proton.me/support/recovery-phrase)
- A **12-word** phrase that acts as a one-time backup password. It resets the password *and* restores access to encrypted data. Resetting through email or SMS alone can leave old encrypted data locked.
- You create it from Settings → Recovery → Recovery phrase, then download it as a PDF or copy it. It's also included in the Recovery Kit made at sign-up, and you can regenerate or disable it.
- Proton advises keeping it somewhere you can reach when locked out (a printed copy, another password manager), **not** inside Proton itself.
- Whether it uses the BIP39 wordlist isn't stated (**unverified**).
- **Adopt:** a word-based recovery phrase, download as PDF, regenerate (which invalidates the old one), and the "store it outside this app" advice.
- **Avoid:** nothing major.

### 1Password (Secret Key + Emergency Kit)
Sources: [Emergency Kit](https://support.1password.com/emergency-kit/), [About your Secret Key](https://support.1password.com/secret-key-security/)
- **Secret Key:** 34 letters and numbers in dash-separated groups (e.g. `A3-ABC123-…`), **128 bits** of entropy. It's combined with the account password (two-secret key derivation), so a stolen server database can't be brute-forced from the password alone. 1Password keeps no copy: "can't recover it". It is *not* a backup code for a forgotten password.
- **Emergency Kit:** a PDF with the sign-in address, email, Secret Key, a blank space to write the password, and a setup QR code. You're prompted to save it at sign-up and can re-download it later. Suggested storage is printed, in a safe, or with a trusted person.
- **Adopt:** the Emergency Kit idea of a printable PDF with a blank line for handwriting; grouped characters with a version prefix.
- **Avoid:** two secrets that are both required at all times. Too heavy for a notes lock.

### Bitwarden (master password, no recovery)
Sources: [Forgot master password](https://bitwarden.com/help/forgot-master-password/), [Two-step recovery code](https://bitwarden.com/help/two-step-recovery-code/), [KDF algorithms](https://bitwarden.com/help/kdf-algorithms/)
- **Forgotten master password:** "no way to access, retrieve, or reset". Your options are an emailed hint, an already-unlocked device (PIN or biometrics, then export), emergency access through a trusted contact, an admin reset (Enterprise), or a trusted device / PRF passkey. Otherwise you delete the account and start over.
- **Recovery code:** only turns off two-step login. It does **not** recover the vault. People often confuse the two.
- **KDF defaults:** PBKDF2-SHA256 at **600,000** iterations (accounts below that are prompted to raise it), or Argon2id with **32 MiB, 6 iterations, p=4**.
- **Adopt:** the 600k PBKDF2 floor; plain warnings that "we can't reset this".
- **Avoid:** calling anything a "recovery code" unless it actually recovers data.

### Obsidian (no native note encryption)
Sources: [Sync security](https://obsidian.md/help/sync/security), [Meld Encrypt plugin](https://github.com/meld-cp/obsidian-encrypt)
- Local vaults are **not encrypted**. Sync is E2EE by default (AES-256-GCM, scrypt), but there's no recovery if the Sync password is lost. Some metadata isn't E2EE, such as upload device, timestamps and the path-to-content mapping.
- **Community approach:** the *Meld Encrypt* plugin (MIT) encrypts whole notes as `.mdenc` files, or inline selections. Passwords are kept in memory per session. It is "not independently audited" and warns that decrypting can write plaintext to disk, sync or backups.
- **Relevance:** this is the user's current habit (passwords in an Obsidian note). Gawi's lock would be stronger than plain Obsidian notes, and similar to Meld Encrypt with less exposure to plaintext on disk.
- **Avoid:** plaintext leaking through decrypt-then-save. Gawi must never autosave decrypted content to the server.

### Title-visibility summary
| Product | Title visible when locked | Preview | Search inside |
|---|---|---|---|
| Apple Notes | not stated in docs (**unverified**) | hidden | not stated |
| Bear | **yes** (official FAQ) | hidden even when unlocked | title only (community, **unverified**) |
| Standard Notes | encrypted along with everything else | n/a | client-side after decrypt |
| Joplin | not stated (**unverified**) | n/a | client-side |

Gawi's plan (title in plaintext, body encrypted) matches **Bear**. The UI must say so: "The title stays visible; only the body is encrypted."

---

## Part 2 — Crypto and browser facts

### Key derivation
- **Web Crypto PBKDF2:** available through `deriveKey` / `deriveBits` in secure contexts. The supported derivation algorithms are PBKDF2, HKDF, ECDH and X25519. **No Argon2** ([MDN deriveKey](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey)). MDN's example uses 100k iterations, which is too low, so don't copy it.
- **OWASP** ([Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)):
  - PBKDF2-HMAC-SHA256: **600,000** iterations. SHA512: 220,000.
  - Argon2id (pick one): m=46 MiB t=1 p=1; **m=19 MiB t=2 p=1**; m=12 MiB t=3; m=9 MiB t=4; m=7 MiB t=5.
- **Native Argon2 in browsers:** not available. The WICG draft "[Modern Algorithms in WebCrypto](https://wicg.github.io/webcrypto-modern-algos/)" (Community Group report, 21 Dec 2026) defines Argon2d/i/id, but it isn't a W3C standard and no browser implementation is documented there (**unverified** for current browser flags).
- **WASM option:** [hash-wasm](https://github.com/Daninet/hash-wasm) is **MIT** licensed, latest **4.13.0, released 2026-11-07** (npm registry). Argon2 adds about **11 kB gzipped**, and it also includes PBKDF2 and scrypt. `argon2-browser` (MIT) was last released in 2021, so it's stale and should be avoided.
- **Recommendation:** Argon2id through hash-wasm (m=19 MiB, t=2, p=1, or Standard Notes' heavier 64 MiB/t=5 if it stays under about 1 s on a phone). Store the KDF name and parameters with the vault record so they can be upgraded later. A fallback of PBKDF2-SHA256 at 600k through native Web Crypto is acceptable.

### AES-256-GCM via SubtleCrypto ([MDN AesGcmParams](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams))
- **IV:** 96 bits (12 bytes) from `crypto.getRandomValues`. **Never reuse an IV with the same key.** The IV isn't secret, so store it next to the ciphertext.
- **Tag:** defaults to 128 bits. Keep the default.
- **Random-IV ceiling:** NIST SP 800-38D limits random 96-bit IVs to about 2³² encryptions per key ([SP 800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final); not re-fetched). Not a concern per note, but it's one more reason to use a **per-note key** or to rotate keys.
- **AAD (`additionalData`):** authenticated, not encrypted, and it must match exactly at decrypt time or decryption throws. Bind each ciphertext to `{userId, noteId, version}` (and the plaintext title, if the title should be tamper-evident). That stops the server, or an attacker, from swapping one note's ciphertext into another record.

### Key wrapping ([MDN wrapKey](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/wrapKey))
- `wrapKey` supports AES-KW (RFC 3394, no IV, input must be a multiple of 64 bits; raw AES keys qualify), AES-GCM, AES-CBC, AES-CTR and RSA-OAEP. The key being wrapped must be `extractable: true`.
- **Pattern** (as in Standard Notes, Apple Notes and Joplin):
  1. Generate a random 256-bit **vault data key (DK)**.
  2. `KEK_pass = Argon2id(passphrase, salt)` → wrap DK → store `wrapped_dk_pass`.
  3. `KEK_rec = HKDF(recoveryKey)` (the recovery key is high-entropy, so HKDF is enough) → wrap DK → store `wrapped_dk_rec`.
  4. Notes are encrypted under DK, or under per-note keys wrapped by DK.
  5. **Changing the passphrase** = unwrap with the old one, re-wrap with the new one, update one row. No note is re-encrypted (Joplin: "all keys are reencrypted… notes don't need to be"; Apple: "rewraps the keys").
  6. **Forgot passphrase** = recovery key → unwrap DK → set a new passphrase → re-wrap. Then **rotate the recovery key**.
- After unwrapping, re-import DK as **non-extractable**, so page script can't export the raw bytes.

### Recovery key formats
| Format | Entropy | Example source |
|---|---|---|
| 12 BIP39 words (2048-word list, 11 bits/word, 4-bit checksum) | 128 bits | [BIP39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki), Proton uses 12 words |
| 24 BIP39 words | 256 bits | BIP39 |
| 26 Crockford base32 chars in groups of 4–6 | 130 bits | 1Password-style (34 chars incl. prefix = 128 bits) |
- **Need:** at least 128 bits, because the recovery key is attacked offline if the database leaks. BIP39 words are easy to write down, the first 4 letters identify each word, and the checksum catches typos. A maintained library is [@scure/bip39](https://www.npmjs.com/package/@scure/bip39) (MIT, 2.5.0, released 2026-12-09).
- **Recommendation:** 12 words for 128 bits, shown once with a "type words 3, 7 and 11 back" check, and a printable PDF in the style of 1Password's Emergency Kit.

### Clipboard ([MDN writeText](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText), [Clipboard API security](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API))
- Requires a **secure context**. Writes need the `clipboard-write` permission **or** transient user activation in Chromium (once granted, it persists), and transient activation in **Firefox and Safari**, which don't support the permission.
- **Clearing later:** a `setTimeout(() => writeText(""), 30000)` will usually **fail in Firefox and Safari**, because the click's activation has expired. In Chromium it works only if `clipboard-write` is granted, and it may still need focus (**unverified** for writes). The safest approach is best-effort: clear on the next user interaction or when the note locks, and show a "Clipboard will clear in 30 s" chip only when the clear actually succeeds.
- **History leaks:** Windows clipboard history (Win+V) and cloud sync record copies unless the app sets the `ExcludeClipboardContentFromMonitorProcessing` / `CanIncludeInClipboardHistory=0` formats. Native apps like Bitwarden desktop do this, and Chromium does it for Incognito. **No web API lets a page set those formats** (no evidence found of one). macOS Universal Clipboard can also send copies to nearby Apple devices (**unverified** from Apple docs in this pass). The UI copy should say: "Copied. Clipboard managers may keep a copy."

### Passphrase strength
- **NIST SP 800-63B (rev 4)** ([§3.1.1.2](https://pages.nist.gov/800-63-4/sp800-63b.html)):
  - Minimum **15 characters** for a single-factor password (8 if it's part of MFA). Allow at least 64.
  - **SHALL NOT** impose composition rules. **SHALL** check against a blocklist of common or compromised passwords. **SHALL NOT** force periodic changes.
  - A Gawi passphrase is an offline-attackable encryption secret, so treat it like a single-factor password: **15+ characters**.
- **[zxcvbn-ts](https://zxcvbn-ts.github.io/zxcvbn/guide/):** `@zxcvbn-ts/core` is **MIT**, latest **4.3.0, released 2026-11-14** (npm registry). Dictionaries are separate packages (`common` + `en` recommended) and should be lazy-loaded. It takes 5–20 ms per check at about 25 characters, and input is capped at 256 by default.
- **Recommendation:** require 15+ characters and a zxcvbn score of at least 3 (the dictionary acts as the blocklist). No "1 uppercase + 1 symbol" rules. Suggest a 4–5-word passphrase.

### Auto-lock and tabs
- Keep the unwrapped DK **only as a JS variable** (a non-extractable `CryptoKey`). **Never** put it in localStorage or sessionStorage: those are readable by any script on the origin, and localStorage persists to disk. Standard Notes keeps passcode keys "only in memory… wiped" on lock ([help/79](https://standardnotes.com/help/79)).
- A reload, closed tab or crash leaves the vault locked, which is the desired behaviour.
- **Tabs:** each tab has its own memory, so each tab unlocks on its own. Use [BroadcastChannel](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API) (same origin and storage partition, Baseline since March 2022, works in workers) to broadcast `lock`, so that locking in one tab, or auto-lock, locks every tab. Broadcast only the *lock* event, never key material.
- **Triggers:** idle timer (default 5 min, options 1 / 5 / 15 / 60 min, mirroring Apple's "several minutes" and Standard Notes' durations), `visibilitychange` hidden for N minutes, sign-out, and a manual "Lock now" button. On lock, drop the DK reference, destroy the Tiptap editor instance, and clear decrypted note state from React Query or cache.

---

## Part 3 — Recommendations for Gawi

1. **Shape:** a lock on a regular note, matching Bear and Apple. The title stays plaintext (as in Bear), and the body and preview are always hidden. The lock sheet says so explicitly.
2. **One unlock opens all** locked notes (as in Apple). The idle auto-lock defaults to 5 minutes, there's a "Lock now" button next to search, and BroadcastChannel locks every tab.
3. **Key hierarchy:** a random vault DK is wrapped twice, by an Argon2id passphrase key (hash-wasm, MIT, about 11 kB gzipped; 19 MiB/t=2 or stronger, with parameters stored per vault) and by a recovery key. PBKDF2-SHA256 at 600k is the fallback.
4. **Per note:** AES-256-GCM, a fresh 12-byte random IV on every save, and AAD = `userId|noteId|version`. Ciphertext, IV and version go to the server. Never autosave plaintext.
5. **Recovery:** a 12-word BIP39 phrase (128 bits, @scure/bip39) shown once, confirmed by retyping three words, and downloadable as an Emergency-Kit-style PDF. Using it forces a new passphrase and a new phrase.
6. **No silent loss:** state plainly "Gawi can't reset this. Without your passphrase or recovery phrase, locked notes are gone." Unlike Apple, never leave notes split across old and new passphrases.
7. **Passphrase rules:** 15+ characters, a zxcvbn-ts score of at least 3 (lazy-loaded), no composition rules, and a suggested 4–5-word passphrase. Hints are optional and stored in plaintext, so warn about that.
8. **Change passphrase** = re-wrap the DK only, which is instant with no re-encryption. Make "Regenerate recovery phrase" a separate action.
9. **Clipboard:** copying is best-effort. Clear the clipboard on lock or the next interaction, don't promise a timed clear in Firefox or Safari, and warn that clipboard history may keep a copy.
10. **Restrictions for v1:** locked notes are excluded from body search, AI quick-log, reminders and widgets, and exports stay as ciphertext unless unlocked. Avoid "protected" wording for anything that isn't real encryption (the Standard Notes lesson).
