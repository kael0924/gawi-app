// Gawi for Mac: the live web app (gawi.forgeplayground.com) in its own window, with a menu bar,
// keyboard shortcuts and a Quick log hotkey. No Node in the page: the window is sandboxed and only
// ever shows Gawi; every other link opens in the default browser.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { app, BrowserWindow, globalShortcut, Menu, Notification, nativeTheme, screen, session, shell } from "electron";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const LIVE = "https://gawi.forgeplayground.com";
// A local build can point at the dev server; nothing else may replace the live site.
const fromEnv = process.env.GAWI_URL;
const BASE = fromEnv && /^http:\/\/localhost:\d+$/.test(fromEnv) && !app.isPackaged ? fromEnv : LIVE;
const ORIGIN = new URL(BASE).origin;
const QUICK_LOG_KEY = "Control+Alt+Space";
const WINDOW_CSS = readFileSync(join(HERE, "window.css"), "utf8");
/** How often the app asks Gawi for reminders to show (web push can't reach an Electron app). */
const POLL_MS = 30_000;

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
// Ids already shown, so each reminder pops up once; kept between launches.
const shown = new Set();
let firstPoll = true;
function loadShown() {
  const v = readPrefs()?.shown;
  for (const id of Array.isArray(v) ? v.slice(-300) : []) if (typeof id === "string") shown.add(id);
  firstPoll = shown.size === 0;
}
// Electron drops a notification's click handler if the object is garbage-collected while on screen.
const live = new Set();
const safePath = (u) => (typeof u === "string" && u.startsWith("/") && !u.startsWith("//") ? u : "/today");
const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

async function pollReminders() {
  if (!Notification.isSupported()) return;
  let items;
  try {
    const res = await session.defaultSession.fetch(`${BASE}/api/notifications/desktop`, {
      credentials: "include",
      headers: { accept: "application/json" },
    });
    // Signed out or offline: try again next time.
    if (!res.ok || !res.headers.get("content-type")?.includes("application/json")) return;
    items = await res.json();
  } catch {
    return;
  }
  if (!Array.isArray(items)) return;
  const fresh = items.filter((n) => n && typeof n.id === "string" && !shown.has(n.id));
  for (const n of fresh) shown.add(n.id);
  if (fresh.length) writePrefs({ shown: [...shown].slice(-300) });
  // The very first check only learns what's already there, so installing Gawi doesn't fire a burst.
  if (firstPoll) {
    firstPoll = false;
    return;
  }
  for (const n of fresh.slice(0, 5).reverse()) {
    const note = new Notification({ title: text(n.title, 120) || "Gawi", body: text(n.body, 240) });
    live.add(note);
    const url = safePath(n.url);
    note.on("click", () => go(url));
    note.on("close", () => live.delete(note));
    note.show();
  }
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
    pollReminders();
    setInterval(pollReminders, POLL_MS);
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
