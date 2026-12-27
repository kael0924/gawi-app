# Gawi for Mac

The live web app (gawi.forgeplayground.com) in its own Mac window, built with Electron 45.

- Own window and Dock icon. Gawi's sidebar and header run to the top edge, with the window buttons in the sidebar (`src/window.css`, added by the app only, so the website is unchanged).
- Menu bar: Go → Today, Trackers, Money, Tasks, Calendar, Notes, Diary (⌘1–⌘7), Back/Forward (⌘[ ⌘]), Settings (⌘,), File → Quick log (⇧⌘L).
- Quick log from anywhere: Control+Option+Space brings Gawi forward and opens Quick log.
- Closing the window keeps Gawi in the Dock; ⌘Q quits. Size and position are remembered.
- Only Gawi's own pages load in the window; other links open in your browser. The page has no Node access (sandboxed).
- No connection: a "You're offline" screen with Try again (`src/offline.html`).
- Updates: the app loads the live site, so every deploy reaches it. Rebuild only when the desktop shell itself changes.

## Run and build

From this folder:

```sh
pnpm start          # against the live site
pnpm start:local    # against the dev server on localhost:3000 (run `pnpm dev` at the repo root first)
pnpm dist           # builds dist/Gawi-<version>-arm64.dmg (Apple Silicon)
```

The icon is `build/icon.svg` (Gawi mark on Apple's 1024 grid); `build/icon.png` is its render.

## Signing

Ad-hoc signed (no Apple Developer ID), so macOS asks once: right-click Gawi → Open, or System Settings → Privacy & Security → Open Anyway. A copy built on this Mac opens without that. To publish it for others, sign with a Developer ID and notarize (Apple Developer Program, US$99/year).

## Reminders and start at login

Web push can't reach an Electron app, so the app fetches what's coming up and shows each reminder itself.

- `GET /api/notifications/desktop` lists the next 24 hours of reminders (and up to two hours late), at the time
  each should show after quiet hours, built by the same code as the server's reminder job. The app asks when it
  starts, every hour, when the window comes back to the front, when the Mac wakes, right after signing in, and
  when the page changes something (a reminder added or removed, settings saved, a test sent; see
  `src/preload.cjs`).
- Every 15 seconds it looks at that saved list (no request). When one is due it asks
  `GET /api/notifications/desktop/check?key=...` whether it's still wanted (task still open, tracker not logged,
  not read in the bell, setting still on), then shows it. Offline, it shows it anyway rather than miss it.
- Each reminder shows once (`prefs.json` in the app's user data). The first list after install marks what's
  already past as seen, so nothing old pops up.
- About 15 to 25 requests a day per person, so the database can still sleep between them.
- Gawi > Open at login. The installed app turns it on at first launch; untick it to stop. Opened at login, it
  stays in the Dock without showing a window.

## Not yet

- Windows build, auto-update of the shell.
