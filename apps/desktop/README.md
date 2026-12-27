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

- Web push can't reach an Electron app, so while Gawi runs (window closed, Dock icon only, still counts) it asks
  `GET /api/notifications/desktop` every 30 seconds with the signed-in session and shows new reminders as Mac
  notifications. Clicking one opens its page. The server only lists unread reminders whose time (after quiet
  hours) is within the last two hours; the app remembers what it showed (`prefs.json` in its user data), and its
  first check after install only learns what's there, so nothing old pops up.
- The page gets `window.gawiDesktop` from `src/preload.cjs`, so Settings > Notifications explains this instead of
  offering browser push, and "Send a test" arrives as a Mac notification.
- Gawi > Open at login. The installed app turns it on at first launch; untick it to stop. When macOS opens it at
  login it stays in the Dock without showing a window.

## Not yet

- Windows build, auto-update of the shell.
