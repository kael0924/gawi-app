// Runs before Gawi's page, sandboxed. Tells the page it's inside the Mac app (Settings then explains that
// reminders arrive as Mac notifications instead of offering browser push, which can't reach this app), and lets
// it ask the app to fetch reminders again after a change (a new reminder, new settings, a test).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld(
  "gawiDesktop",
  Object.freeze({ platform: "mac", notifications: true, refresh: () => ipcRenderer.send("gawi:refresh") }),
);
