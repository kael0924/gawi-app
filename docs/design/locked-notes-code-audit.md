# Locked notes: code audit of the current Notes feature

Read-only inventory, so every existing notes control gets a place in the locked-notes design.
Path prefixes: `web/` = `apps/web/src/`, `api/` = `apps/api/src/`, `db/` = `packages/db/src/`, `val/` = `packages/validation/src/`.
"Locked" below means the note body is encrypted in the browser and the server can't read it.

## 1. Routes

Web
- `/notes`: list, nothing open. `web/app/(app)/notes/page.tsx:6` renders `<NotesView />`.
- `/notes/[id]`: list plus the open note. `web/app/(app)/notes/[id]/page.tsx:8-13` puts `NoteRoute` in a Suspense with `NoteSkeleton` around it. `NoteRoute` reads `id` and renders `<NotesView selectedId>` (`web/features/notes/note-route.tsx:5-8`).
- `/notes?q=…`: "See all" from search. `UrlQuery` hands `?q` to the search box, then strips it from the URL (`web/lib/use-url-query.tsx:5-26`, used at `notes-view.tsx:230`).
- Nav entry: "Write" group, Notes, shown in personal and shared workspaces (`web/components/shell/nav.ts:40`). Diary is `personalOnly` and Notes is not.

API (mounted at `api/app.ts:105-106`; roles from `api/modules/notes/routes.ts:11-12`: viewers can read, members and up can write)
- `GET /api/w/:ws/notes?q&tag&sort`: list (`routes.ts:15`)
- `POST /api/w/:ws/notes`: create, takes `{title?, content?, templateId?, tags?}` (`routes.ts:16`)
- `GET /api/w/:ws/notes/:id`: one note (`routes.ts:17-21`)
- `GET /api/w/:ws/notes/:id/export`: Markdown download (`routes.ts:22-34`)
- `PATCH /api/w/:ws/notes/:id`: title, content, pinned, tags (`routes.ts:35-39`)
- `DELETE /api/w/:ws/notes/:id`: also drops the attachments (`routes.ts:40-45`)
- `GET /api/w/:ws/note-tags`, `PATCH /:id` rename, `POST /:id/merge`, `DELETE /:id` (`routes.ts:47-62`)
- Related: `GET|POST /api/w/:ws/files?target=note&id=`, `DELETE /api/w/:ws/files/:id` (`api/modules/files/routes.ts:24-55`), `GET /api/files/:id` serve (`api/app.ts:98`), `GET /api/w/:ws/search?q` (`api/app.ts:116`), `GET /api/me/export` (`api/routes/me.ts:81-87`).

## 2. Notes list (`web/features/notes/notes-view.tsx`)

- Header: "Notes" h1 (`:69`). "Manage tags" icon button opens the TagManager (`:71-79`). Split button: "New" makes a blank note (`:82-85`), and the chevron menu offers "Blank note" and "From a template…" (`:86-106`). Only shown when `canEdit`, meaning the role is not just viewer (`:41`).
- Search box: "Search notes" (`:111-120`), live on every keystroke. It sends `q` to the server's list query (`:47`, `api.ts:14-26`, keeps previous data while loading).
- Tag filter: a `Combobox` (single select, not chips), with "All tags" plus each tag and its note count as a hint (`:122-132`).
- Sort: a dropdown radio with "Last edited", "Date created" and "Title" (`:30-34`, `:133-150`). The server sorts and always puts pinned notes first (`api/modules/notes/service.ts:81-92`).
- Pinned group: the client splits the list into "Pinned" and "Notes" (`:61-62`, `:184-185`). The "Notes" label only shows when something is pinned.
- Row (`Group`, `:253-292`): title or "Untitled" (`:275`), a 1-line preview (`:276`), relative edited time (`:279`, `display.ts:6-23`), the editor's first name in shared workspaces (`:280`), and up to 3 tag badges (`:282-286`).
- States: 4 skeleton rows (`:154-159`). Empty states (`:160-181`): "No notes match" / "Try another word or tag."; "No shared notes yet" / "Notes you write here are visible to everyone in this workspace."; "No notes yet" / "Plans, recipes, lists…" with a "New note" button. Editor pane with nothing picked: "Pick a note / Changes save as you type." (`:218-225`). "Note not found" (`:203-215`).
- Phone: one pane at a time. The list is hidden when a note is open (`:238`). The open note becomes a fixed full screen over the tab bar (`:235`). The editor has a back arrow (`note-editor.tsx:97-101`). Desktop is a 2-column card, 260–320px list plus editor (`:233`).

## 3. Note editor (`web/features/notes/note-editor.tsx`)

- Top bar: back arrow on phone only (`:97-101`), the formatting toolbar when `canEdit` (`:102`), and a "Note actions" ⋯ menu (`:103-132`).
- Toolbar (`web/components/editor/editor-toolbar.tsx:45-55`): Bold, Italic, Strikethrough, Code | Heading (H2), Bulleted list, Numbered list, Checklist, Quote, Link. Link opens a popover with an address field and a Save/Remove button, and adds https:// when it's missing (`:60-104`).
- Editor: Tiptap StarterKit (H1-3, links that don't open on click, autolink), TaskList/TaskItem nested, placeholder "Start writing…" (`:74-89`). Read-only for viewers (`:76`).
- Title: plain input, max 200, placeholder "Untitled", queued into autosave (`:136-147`).
- Tags: `TagInput` under the title (`:148-152`, `web/components/editor/tag-input.tsx:7-60`). Enter or comma adds, Backspace removes the last, a chip × removes one, blur adds. Max 20 tags, 30 chars, case-insensitive dedupe. Each change saves straight away with a PATCH of the full tag list, with no debounce.
- Autosave: title and content edits are merged in `pending` and flushed 800ms after the last keystroke (`SAVE_DELAY`, `:25`, `:46-64`). They are also flushed on unmount and on `pagehide` (`:65-72`). A PATCH sends the full content JSON. On success the client keeps its own content and takes the server's metadata (`api.ts:68-71`).
- Save indicator: footer shows "Saving…" while dirty or a request is pending, otherwise "Edited 5 min ago [by Name]" (`:160-163`, `display.ts:2-4`). It adds " · View only" for viewers (`:163`).
- Word count: footer right, "N words" (`:165-167`). The server computes it from `bodyText`, so it only updates after a save comes back.
- ⋯ menu: "Pin to top"/"Unpin" (`:110-115`, PATCH `pinned`, editors only); "Export Markdown", a plain `<a download>` to the server export URL (`:116-121`, `api.ts:115`, open to viewers too); separator, then "Delete" (destructive), which opens the confirm (`:122-130`).
- Attachments: "Photos and files" panel under the body (`:157`, `web/features/files/attachments.tsx`):
  - Header with a count and an "Add" button (`:117-133`). Hidden file input for JPG/PNG/WebP/HEIC/PDF (`:17`, `:134-145`). Drag-and-drop anywhere on the panel (`:102-115`).
  - Empty dropzone: "Drop a photo or PDF here… Up to 4 MB each." (`:148-155`).
  - Photos are shrunk in the browser before upload (`:79`), 4 MB max (`:18`, `:80`).
  - Grid of square photo thumbnails (`:168-179`). PDF tiles show name and size and link to the file (`:181-193`).
  - Uploads show a 3×3 FillGrid with progress (`:197-209`).
  - Photo viewer dialog: arrow keys, Previous/Next, Download, Remove (`:214-310`, Download `:305`, Remove `:310`). PDF tiles have no remove control in the UI.
  - The panel is hidden for viewers when there are no files (`:92`).
  - Server: up to 20 files per item, 200 MB per person (`val/files.ts:11-13`).
  - `picture-picker.tsx` is only used for avatar and workspace pictures (`settings/profile.tsx:135`, `workspace-manage.tsx:360`), never notes.
- Templates: there's no template control inside the editor. A template only seeds a new note on the server (§4).

## 4. Dialogs

- Tag manager (`web/features/notes/tag-manager.tsx`): ResponsiveDialog "Tags", "Rename, merge or delete tags across your notes." (`:34-39`).
  - Empty state: "No tags yet. Add one under a note's title." (`:41`).
  - Each row shows the name and "N notes" (`:81-82`). Editors also get three buttons:
    - Rename: inline input (max 30) with ✓ and ✕ (`:46-78`, `:85-92`). The server answers 409 "There's already a tag called X. Merge them instead." (`service.ts:191-201`).
    - Merge: disabled when there are fewer than 2 tags (`:93-101`). It opens a 2nd dialog, "Merge “X”", with the description "N notes will move…", a "Pick a tag" select and a "Merge into Y" button (`:120-155`).
    - Delete: opens a ConfirmDialog, "Delete “X”?" / "It will be removed from N notes. The notes themselves stay." / "Delete tag" (`:102-109`, `:157-164`).
- Template dialog (`template-dialog.tsx`): "New from a template" / "A starting shape you can change freely." (`:27-28`). It's a toggle grid of 4 cards: Blank, Meeting, Recipe, Trip plan. Each card shows skeleton lines (`:35-63`, `display.ts:26-31`), and Meeting is picked by default (`:22`). "Create note" (`:30-32`) sends `templateId`. The server copies title and content from `NOTE_TEMPLATES` (`val/notes.ts:42-93`, `service.ts:114-115`).
- Delete note confirm (`note-editor.tsx:170-180`): "Delete this note?" / "“Title” will be deleted. This can't be undone." / "Delete note". It drops pending edits, then goes to `/notes`. The client removes the note from cached lists straight away (`api.ts:82-85`).

## 5. Search

- Notes list search: the server runs full text over `title || ' ' || bodyText` with prefix terms, up to 8 words, letters and digits only (`service.ts:19-22`, `:78-79`). It uses the GIN index `notes_search_idx` (`db/schema/app.ts:188`).
- Command palette:
  - Server: `notes()` in `api/modules/search/service.ts:61-81` uses the same tsvector match, pinned first then newest, 4 per group plus a total. Each result has a `snippet`, the text around the first matched word, 90 chars from `bodyText` (`:24-37`).
  - Web: a hit shows title or "Untitled", the snippet with the query highlighted, the date, and `href /notes/:id` (`web/features/search/search.tsx:86-94`; rendered at `search-palette.tsx:78-92`).
  - "See all N in Notes" goes to `/notes?q=` (`search-palette.tsx:36`, `:245-252`).
  - Create actions: "New note" (`:197-199`) and "New note “q”", which uses the query as the title (`:274-276`, `search.tsx:213-214`).

## 6. Server

- Stored in `notes` (`db/schema/app.ts:173-190`): id; tenant columns (`workspaceId`, `createdBy`, `createdAt`, `updatedAt` with $onUpdate, `:21-33`); `title` (plain text); `content` (Tiptap JSONB, never HTML); `bodyText` (plain text taken from content); `pinned`; `lastEditedBy` (user, set null on delete). Indexes: `(workspaceId, updatedAt)` and the GIN tsvector.
- Tags: `note_tags` (workspace, name, unique per workspace by lower(name), `:192-200`) and `note_tag_links` (noteId, tagId, both cascade, `:202-212`). `setTags` replaces all links and creates missing tags (`service.ts:38-63`).
- Validation (`val/notes.ts`): content must be a doc, at most 5000 top-level nodes and at most 300 KB of JSON (`:4-6`). Title max 200, tag max 30, max 20 tags (`:8-21`). `q` max 100, sort enum (`:22-26`).
- What the server derives:
  - On every create/update the server runs `sanitizeDoc` (an allowlist of nodes, marks and attributes, safe link hrefs, depth and node limits) and stores `bodyText = docText(content)` (`service.ts:115,125,140-142`; `api/lib/tiptap.ts:46-102`).
  - Preview = `left(bodyText, 200)` in SQL (`service.ts:68`).
  - Word count = `/\S+/` over bodyText, in `getNote` (`:16`, `:110`).
  - Search uses the index above. The search snippet is cut from bodyText.
- Markdown export: `docMarkdown(title, content)` on the server (`api/lib/tiptap.ts:105-153`). The route sends `text/markdown` with a cleaned-up filename (`routes.ts:22-34`).
- Account export (`api/modules/account/service.ts:47-86`, `GET /api/me/export`): JSON dump of every table with a `workspaceId`. It covers all of Personal and your own rows in shared workspaces. That means `notes` (title, content, bodyText), `note_tags` and `files` metadata rows are included, with no file bytes. `note_tag_links` has no `workspaceId`, so tag links are not exported today (`:26-28`).
- Attachments: `files` rows with `purpose='attachment'`, `targetType='note'`, `targetId` (`db/schema/app.ts:843-879`). Bytes go to private Blob under a random pathname (`files/service.ts:69-71`). They're served through `/api/files/:id` to any member of the workspace (`:208-218`). Upload checks that the note exists in the workspace (`:96-103`). Deleting a note deletes its files (`notes/routes.ts:43`, `files/service.ts:124-131`). Files are stored unencrypted, with the original name kept (cleaned).
- Shared workspaces: yes, notes live in personal and shared workspaces. Every member sees every note in a shared workspace, and viewers are read-only (`notes/routes.ts:10-12`, `api/lib/access.ts:4-12`). There's no per-note privacy. `lastEditedBy` names the editor (`notes-view.tsx:280`). When someone deletes their account, the notes they wrote in a shared workspace are handed to that workspace's owner (`account/service.ts:116-138`). App admins never see content (`access.ts:16`).
- No other reader of note content: Quick log, Today, Review, Progress/XP, tasks and backlinks don't read `notes` or `bodyText`. A grep of `apps/api/src/modules` and `apps/web/src/features` finds note content only in notes, search, files (target check) and account export. Diary uses the same Tiptap pipeline separately (`api/modules/diary/service.ts:60-177`).
- Client cache: React Query in memory only, no persistence. The open note uses `staleTime: Infinity` and doesn't refetch on focus (`api.ts:28-36`).

## 7. Settings

- Nav (`web/features/settings/settings-nav.tsx:19-28`), "You" group: Profile, Appearance, Game & celebrations, Notifications, Quick log. "Account" group: Workspaces, Security, Data & account. Phone list summaries are at `:66-75`. Security shows "Password, signed-in devices" and Data shows "Download your data, delete account".
- Security (`security.tsx:222-236`), header "Your password, two-step sign-in and the devices signed in to your account.":
  - Password section (`:89-128`): current, new and confirm fields, a min-length/breach hint, and a submit button. "Changing it signs you out everywhere else."
  - Two-step sign-in (`two-factor.tsx:297-370`): an authenticator app row, turn-off confirm, and "Make new backup codes?".
  - "Where you're signed in" (`security.tsx:176-218`): a sign-out-others button and per-device "Sign out".
- Data & account (`data.tsx:115-147`):
  - "Your data": "Download your data", a JSON download via `/api/me/export` (`:120-130`).
  - Privacy/Terms links (`:131-141`).
  - "Danger zone": "Delete account" with a password dialog (`:28-110`, `:142-144`).
- Where a new section fits: a "Locked notes" section on the Security page after Two-step sign-in. It would hold set/change the lock passphrase, recovery key, and auto-lock timeout. The other choice is its own `{slug:"locked-notes", group:"Account"}` entry between Security and Data. Its export line belongs in Data → "Your data", as a second Row for locked notes, because the server export can only hold ciphertext.

## 8. Impact of locked notes (body unreadable on the server)

1. Routes: `GET/PATCH /notes/:id` carry ciphertext. `/notes/:id/export` can't produce Markdown, and the search endpoint can't match. Needs an unlock state per route (locked screen at `/notes/[id]`).
2. List search box: server full text can't see locked bodies. Only titles match, and only if titles stay plaintext. Otherwise search runs in the browser over unlocked notes or is skipped.
3. Tag filter: still works if tags stay plaintext metadata. Encrypting tags breaks the server filter, counts and the Combobox.
4. Sort: Last edited and Date created still work. Title sort breaks only if titles are encrypted.
5. Pinned group: still works (`pinned` is metadata).
6. Row preview: gone. `left(bodyText,200)` would be empty or ciphertext, so the row needs a "Locked" placeholder or lock icon.
7. Row title and editor name: fine if the title stays plain. If the title is hidden, rows read "Locked note".
8. Empty states: need a "locked" variant ("Unlock to search inside locked notes").
9. Phone layout: needs a full-screen unlock pane in place of the editor.
10. Editor title: stays plain, or moves into the encrypted payload. That's a decision to make.
11. Toolbar and editor: unchanged once unlocked, but the editor must be hidden until unlocked. Server `sanitizeDoc` can't run, so the client must sanitise before rendering, or Tiptap's schema is relied on.
12. Tags in the editor: fine as plain metadata. Their names leak what the note is about, so warn about that.
13. Word count: the server can't count. Count on the client after decrypting, or hide it while locked.
14. Autosave: still debounced, but each PATCH sends `{ciphertext, iv}` in place of the JSON doc. The 300 KB limit applies to ciphertext, which runs about 1.37× larger once base64-encoded. "Saving…" is unchanged, and "Edited …" stays.
15. Pin menu item: unchanged.
16. Export Markdown: the server can't do it. The browser has to build the Markdown from decrypted JSON (port `docMarkdown`), or the item is disabled while locked.
17. Delete and confirm: unchanged. It may need "you don't need to unlock to delete" copy.
18. Attachments: files are stored and served unencrypted. Either encrypt in the browser before upload, which breaks the thumbnail `<img src>`, the server type check (`sniff`) and the image viewer unless they decrypt into blob URLs, or hide or disable attachments on locked notes. File names leak too.
19. Templates: still work, but the client must encrypt the template content after creating the note, or the server seeds it in plaintext first. Locked creation needs a client-side seed.
20. Tag manager (rename, merge, delete): unaffected if tags stay plain.
21. Command palette: locked notes won't match on body and won't have a snippet. Show the title only or leave them out. "See all" carries the same limit.
22. "New note “q”" from the palette: creates an unlocked note, so it needs a "lock it" path or stays unlocked by default.
23. Server-derived `bodyText`, preview and search index: must be stored empty for locked notes. The GIN index ignores them.
24. Account data export: includes ciphertext only. Needs a client-side "export locked notes (decrypted)" Row in Data, or a clear note that the JSON holds encrypted blobs plus key metadata.
25. Shared workspaces: other members can't decrypt without a shared key. The simplest rule is that locked notes are personal-workspace only (the user is the only one using it for now). The "No shared notes" copy says notes are visible to everyone, so a locked note in a shared space contradicts it.
26. Account deletion handover: handing a locked note to the owner gives them ciphertext they can't read. Another reason to limit locking to Personal.
27. Quick log, Today, Review, tasks: no impact. None of them read note content.
28. Settings: needs a new section (passphrase or recovery, auto-lock, forget on this device). A password change doesn't re-key notes unless the design ties the two together. Losing the passphrase loses the notes, so the recovery-key flow needs prominent space.
29. Client cache: decrypted content sits in React Query memory (`staleTime: Infinity`). The design needs an auto-lock that clears `["note", ws, id]` and the editor.
