// Gawi for Mac: the live web app (gawi.forgeplayground.com) in its own window, with a menu bar,
// keyboard shortcuts and a Quick log hotkey. No Node in the page: the window is sandboxed and only
// ever shows Gawi; every other link opens in the default browser.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  Notification,
  nativeTheme,
  powerMonitor,
  screen,
  session,
  shell,
} from "electron";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const LIVE = "https://gawi.forgeplayground.com";
// A local build can point at the dev server; nothing else may replace the live site.
const fromEnv = process.env.GAWI_URL;
const BASE = fromEnv && /^http:\/\/localhost:\d+$/.test(fromEnv) && !app.isPackaged ? fromEnv : LIVE;
const ORIGIN = new URL(BASE).origin;
const QUICK_LOG_KEY = "Control+Alt+Space";
const WINDOW_CSS = readFileSync(join(HERE, "window.css"), "utf8");
/* Reminders: fetch the next day's list, show each at its time (web push can't reach an Electron app). */
/** Ask for a fresh list this often, and when the window comes back to the front or the Mac wakes. */
const REFRESH_MS = 60 * 60_000;
/** Look at the saved list this often. Local only: no request unless something is due. */
const TICK_MS = 15_000;
/** Coming back to the window refreshes at most this often. */
const FOCUS_REFRESH_MS = 2 * 60_000;
/** After a failed fetch (offline, server down), try again this often. */
const RETRY_MS = 5 * 60_000;
/** Older than this (a Mac asleep for hours) and it stays in the bell instead of popping up. */
const LATE_MS = 2 * 60 * 60_000;

/** Pages in the Go menu; ⌘1–⌘7 like most Mac apps. */
const PAGES = [
  ["Today", "/today"],
  ["Trackers", "/trackers"],
  ["Money", "/money"],
  ["Tasks", "/tasks"],
  ["Calendar", "/calendar"],
  ["Notes", "/notes"],
  ["Diary", "/diary"],
];

/** @type {BrowserWindow | null} */
let win = null;
let quitting = false;

const isGawi = (url) => {
  try {
    return new URL(url).origin === ORIGIN;
  } catch {
    return false;
  }
};
const openOutside = (url) => {
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:") shell.openExternal(u.href);
  } catch {
    // not a URL: ignore
  }
};

/* ---------- Window size and place, kept between launches ---------- */
const stateFile = () => join(app.getPath("userData"), "window.json");
function loadBounds() {
  try {
    const b = JSON.parse(readFileSync(stateFile(), "utf8"));
    const fits = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return b.x >= a.x - 50 && b.y >= a.y - 50 && b.x + 200 <= a.x + a.width && b.y + 100 <= a.y + a.height;
    });
    if (fits && b.width >= 800 && b.height >= 560) return b;
  } catch {
    // first launch, or the file was damaged
  }
  return { width: 1280, height: 840 };
}
function saveBounds() {
  if (!win || win.isDestroyed() || win.isFullScreen() || win.isMinimized()) return;
  try {
    writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
  } catch {
    // not worth bothering anyone about
  }
}

/* ---------- Small saved settings ---------- */
const prefsFile = () => join(app.getPath("userData"), "prefs.json");
function readPrefs() {
  try {
    return JSON.parse(readFileSync(prefsFile(), "utf8"));
  } catch {
    return null;
  }
}
function writePrefs(patch) {
  try {
    writeFileSync(prefsFile(), JSON.stringify({ ...(readPrefs() ?? {}), ...patch }));
  } catch {
    // not worth bothering anyone about
  }
}

/* ---------- Reminders as Mac notifications ---------- */
// Keys of reminders already shown (or skipped), so each pops up once; kept between launches.
const shown = new Set();
// The first list after install only learns what's past, so installing Gawi doesn't fire a burst.
let primed = false;
let upcoming = []; // { key, title, body, url, at (ms) }, soonest first
let lastFetch = 0;
let lastTry = 0;
let fetchOk = false;
let signedOut = false;
let fetching = null;
// Goes up whenever the sign-in changes; an answer that started before the change is thrown away.
let generation = 0;
const checking = new Set();
// Electron drops a notification's click handler if the object is garbage-collected while on screen.
const live = new Set();
const safePath = (u) => (typeof u === "string" && u.startsWith("/") && !u.startsWith("//") ? u : "/today");
const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

function loadShown() {
  const p = readPrefs();
  for (const k of Array.isArray(p?.shown) ? p.shown.slice(-500) : []) if (typeof k === "string") shown.add(k);
  primed = p?.primed === true;
}
function markShown(key) {
  shown.add(key);
  writePrefs({ shown: [...shown].slice(-500), primed: true });
}

/**
 * GET from Gawi with the window's sign-in: { body } on success, { signedOut } on 401, { offline } when the request
 * never got an answer, null for any other answer (a server error, say).
 */
async function api(path) {
  try {
    const res = await session.defaultSession.fetch(`${BASE}${path}`, {
      credentials: "include",
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    const json = res.ok && res.headers.get("content-type")?.includes("application/json");
    // Always finish reading the answer: an unread one holds a lock that stalls the next request to the same address.
    if (!json) {
      await res.body?.cancel().catch(() => {});
      return res.status === 401 ? { signedOut: true } : null;
    }
    return { body: await res.json() };
  } catch {
    return { offline: true };
  }
}

/** Fetch the next day's reminders. One request at a time. */
function refresh() {
  if (fetching) return fetching;
  const gen = generation;
  const run = (async () => {
    lastTry = Date.now();
    const r = await api("/api/notifications/desktop");
    if (gen !== generation) return; // the account changed while this was in flight
    if (!r || r.offline) {
      fetchOk = false;
      return;
    }
    fetchOk = true;
    lastFetch = Date.now();
    signedOut = !!r.signedOut;
    if (r.signedOut || !Array.isArray(r.body)) {
      upcoming = [];
      return;
    }
    upcoming = r.body
      .filter((n) => n && typeof n.key === "string" && n.key.length <= 300)
      .map((n) => ({ key: n.key, title: n.title, body: n.body, url: n.url, at: Date.parse(n.at) }))
      .filter((n) => Number.isFinite(n.at));
    if (!primed) {
      // A test from Settings is always fresh, so it still shows.
      for (const n of upcoming) if (n.at <= Date.now() && !n.key.startsWith("test:")) shown.add(n.key);
      primed = true;
      writePrefs({ shown: [...shown].slice(-500), primed: true });
    }
  })().finally(() => {
    if (fetching === run) fetching = null;
  });
  fetching = run;
  return run;
}

/** Show anything whose time has come, after a last check with Gawi. */
async function tick() {
  if (!Notification.isSupported()) return;
  const now = Date.now();
  if (now - lastFetch > REFRESH_MS || (!fetchOk && now - lastTry > RETRY_MS)) await refresh();
  for (const n of upcoming) {
    if (n.at > Date.now() || shown.has(n.key) || checking.has(n.key) || (n.retryAt ?? 0) > Date.now()) continue;
    if (Date.now() - n.at > LATE_MS) {
      markShown(n.key);
      continue;
    }
    fire(n);
  }
}

async function fire(n) {
  const gen = generation;
  checking.add(n.key);
  let item = n;
  try {
    const r = await api(`/api/notifications/desktop/check?key=${encodeURIComponent(n.key)}`);
    if (r?.signedOut) {
      upcoming = []; // signed out: forget the list, show nothing
      return;
    }
    if (!r) {
      n.retryAt = Date.now() + 60_000; // server error: ask again in a minute, never show unchecked
      return;
    }
    if (r.body && !r.body.wanted) return void markShown(n.key); // done, read, or switched off
    if (r.body?.item) item = { ...n, ...r.body.item };
    // Only a real network failure (offline) shows it from the saved list, rather than miss a real reminder.
  } finally {
    checking.delete(n.key);
  }
  if (shown.has(n.key) || gen !== generation) return; // shown already, or the account changed meanwhile
  markShown(n.key);
  const note = new Notification({ title: text(item.title, 120) || "Gawi", body: text(item.body, 240) });
  live.add(note);
  const url = safePath(item.url);
  note.on("click", () => go(url));
  note.on("close", () => live.delete(note));
  note.show();
}

/**
 * Fetch soon (signed in, Settings changed, a reminder added, a test sent), then show what's due. Calls close
 * together, like the page loads around signing in, become one fetch a moment after the last of them.
 */
let soon = null;
function refreshSoon() {
  clearTimeout(soon);
  soon = setTimeout(() => {
    soon = null;
    refresh().then(tick);
  }, 1_000);
}

/* ---------- Open at login ---------- */
const openAtLogin = () => app.getLoginItemSettings().openAtLogin;
function setOpenAtLogin(on) {
  app.setLoginItemSettings({ openAtLogin: on });
  writePrefs({ loginAsked: true });
  buildMenu();
}

/* ---------- Actions inside the page ---------- */
/** Go to a Gawi page without a full reload: click its link in the sidebar when it's there. */
function go(path) {
  if (!win) return;
  show();
  const href = JSON.stringify(path);
  win.webContents
    .executeJavaScript(
      `(() => { const a = document.querySelector('a[href=' + JSON.stringify(${href}) + ']'); if (a) { a.click(); return true } return false })()`,
    )
    .then((clicked) => {
      if (!clicked) win?.loadURL(BASE + path);
    })
    .catch(() => win?.loadURL(BASE + path));
}
function quickLog() {
  if (!win) return;
  show();
  win.webContents.executeJavaScript(`window.dispatchEvent(new Event("gawi:quick-log"))`).catch(() => {});
}
function show() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/* ---------- The window ---------- */
function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    ...b,
    minWidth: 800,
    minHeight: 560,
    title: "Gawi",
    show: false,
    // Gawi's sidebar and header reach the top edge; the traffic lights sit in the sidebar (window.css).
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 21 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#09090b" : "#ffffff",
    webPreferences: {
      preload: join(HERE, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: true,
    },
  });
  if (b.maximized) win.maximize();
  // Opened at login: stay in the Dock, quietly checking for reminders, until it's clicked.
  const atLogin = app.getLoginItemSettings().wasOpenedAtLogin;
  win.once("ready-to-show", () => {
    if (!atLogin) win?.show();
  });

  const wc = win.webContents;
  const markFullScreen = () =>
    wc
      .executeJavaScript(`document.documentElement.classList.toggle("gawi-fullscreen", ${!!win?.isFullScreen()})`)
      .catch(() => {});
  // Inserted on every page load; Gawi's in-app navigation keeps it.
  wc.on("dom-ready", () => {
    if (isGawi(wc.getURL())) wc.insertCSS(WINDOW_CSS).catch(() => {});
    markFullScreen();
  });
  win.on("enter-full-screen", markFullScreen);
  win.on("leave-full-screen", markFullScreen);
  // Only Gawi loads in the window; anything else goes to the browser.
  wc.setWindowOpenHandler(({ url }) => {
    if (isGawi(url)) win?.loadURL(url);
    else openOutside(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, url) => {
    if (isGawi(url) || url.startsWith("file:")) return;
    e.preventDefault();
    openOutside(url);
  });
  wc.on("will-redirect", (e, url) => {
    if (!isGawi(url)) e.preventDefault();
  });
  // No connection: a calm page with a Try again button instead of a blank window.
  wc.on("did-fail-load", (_e, code, _desc, url, isMain) => {
    if (!isMain || code === -3) return; // -3: the load was replaced by another, not a failure
    const back = isGawi(url) ? url : `${BASE}/today`;
    const page = pathToFileURL(join(HERE, "offline.html"));
    page.searchParams.set("to", back);
    win?.loadURL(page.href);
  });

  for (const ev of ["resize", "move"]) win.on(ev, saveBounds);
  // Signed in (or back) after the last list said signed out: fetch now, not at the next hourly refresh.
  const afterSignIn = () => {
    if (signedOut) refreshSoon();
  };
  win.webContents.on("did-navigate", afterSignIn);
  win.webContents.on("did-navigate-in-page", afterSignIn);
  // Back at the window: pick up reminders added on the phone or the website since the last list.
  win.on("focus", () => {
    if (Date.now() - lastFetch > FOCUS_REFRESH_MS) refresh().then(tick);
  });
  // Closing the window keeps Gawi in the Dock, like Mail or Discord; ⌘Q quits.
  win.on("close", (e) => {
    saveBounds();
    if (!quitting) {
      e.preventDefault();
      if (win?.isFullScreen()) {
        win.once("leave-full-screen", () => win?.hide());
        win.setFullScreen(false);
      } else win?.hide();
    }
  });
  win.on("closed", () => {
    win = null;
  });

  win.loadURL(`${BASE}/today`);
}

/* ---------- Menu bar ---------- */
function buildMenu() {
  const dev = !app.isPackaged;
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const template = [
    {
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { label: "Open at login", type: "checkbox", checked: openAtLogin(), click: (i) => setOpenAtLogin(i.checked) },
        { label: "Settings…", accelerator: "Cmd+,", click: () => go("/settings") },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        { label: "Quick log", accelerator: "Cmd+Shift+L", click: quickLog },
        { type: "separator" },
        { role: "close" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        ...(dev ? [{ role: "toggleDevTools" }] : []),
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Go",
      submenu: [
        { label: "Back", accelerator: "Cmd+[", click: () => win?.webContents.navigationHistory.goBack() },
        { label: "Forward", accelerator: "Cmd+]", click: () => win?.webContents.navigationHistory.goForward() },
        { type: "separator" },
        ...PAGES.map(([label, path], i) => ({ label, accelerator: `Cmd+${i + 1}`, click: () => go(path) })),
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [{ label: "Open Gawi in your browser", click: () => openOutside(`${BASE}/today`) }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---------- Start ---------- */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", show);
  app.setAboutPanelOptions({ applicationName: "Gawi", copyright: "Habits, money, tasks and notes in one place." });

  app.whenReady().then(() => {
    // Look like the browser Gawi is tested in: drop the Electron tag from the user agent.
    const ua = session.defaultSession.getUserAgent().replace(/\s(Electron|gawi|Gawi)\/\S+/g, "");
    session.defaultSession.setUserAgent(ua);
    app.userAgentFallback = ua;

    // Gawi may show notifications, copy to the clipboard and use the mic for voice Quick log; nothing else.
    const allowed = new Set(["notifications", "clipboard-sanitized-write", "media", "fullscreen"]);
    session.defaultSession.setPermissionRequestHandler((wc, permission, done, details) => {
      // Microphone only: an empty or mixed list (camera, screen) is refused.
      const types = details.mediaTypes ?? [];
      const media = permission !== "media" || (types.length > 0 && types.every((t) => t === "audio"));
      done(isGawi(wc.getURL()) && allowed.has(permission) && media);
    });
    session.defaultSession.setPermissionCheckHandler(
      (_wc, permission, origin, details) =>
        isGawi(origin) && allowed.has(permission) && (permission !== "media" || details.mediaType === "audio"),
    );

    // Asked for when the app was made: start at login unless it was turned off in the menu.
    if (!readPrefs()?.loginAsked && app.isPackaged) setOpenAtLogin(true);
    buildMenu();
    createWindow();
    loadShown();
    // Signed out, or someone else signed in: forget the old list at once, so its reminders never show, then
    // fetch the new person's.
    session.defaultSession.cookies.on("changed", (_e, cookie) => {
      if (!cookie.name.includes("session_token") || cookie.domain?.replace(/^\./, "") !== new URL(BASE).hostname)
        return;
      generation++;
      upcoming = [];
      fetching = null; // don't wait on a fetch made with the old sign-in
      refreshSoon();
    });
    refresh().then(tick);
    setInterval(tick, TICK_MS);
    powerMonitor.on("resume", () => refresh().then(tick));
    // Only Gawi's own pages may ask for a refresh (see preload.cjs).
    ipcMain.on("gawi:refresh", (e) => {
      if (isGawi(e.senderFrame?.url ?? "")) refreshSoon();
    });
    if (!globalShortcut.register(QUICK_LOG_KEY, quickLog))
      console.warn(`Quick log hotkey ${QUICK_LOG_KEY} is taken by another app`);
  });

  app.on("activate", show);
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => globalShortcut.unregisterAll());
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
