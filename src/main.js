// Bubblecast desktop app: main process.
// Windows: the control panel and the recording toolbar are hidden from the capture
// (setContentProtection), the camera bubble is an always-on-top round window that the
// screen recording picks up like any other window.
const { app, BrowserWindow, ipcMain, desktopCapturer, session, screen, shell, globalShortcut, dialog } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const BUBBLE_SIZES = { s: 180, m: 240, l: 320 };
const BUBBLE_MARGIN = 24;
const TOOLBAR = { width: 380, height: 64 };
const HOTKEYS = { record: "Alt+Shift+R", pause: "Alt+Shift+P", bubble: "Alt+Shift+B", notes: "Alt+Shift+N" };
const NOTES_TYPES = ["txt", "md", "markdown", "text", "log", "ps1", "sh", "sql"];
const DEFAULTS = {
  camOn: true, micOn: true, sysOn: true, size: "m", camId: "", micId: "", displayId: "",
  lang: "", bubbleX: null, bubbleY: null, folder: "", notesFile: "", notesBounds: null,
};

let panel = null;
let bubble = null;
let toolbar = null;
let notes = null;
let settings = { ...DEFAULTS };
let recording = null; // { file, stream, path, started }
let state = { recording: false, paused: false, bubbleShown: true };

const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
const ui = (name) => path.join(__dirname, "ui", name);

function loadSettings() {
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), "utf8")) };
  } catch {
    settings = { ...DEFAULTS };
  }
  if (!settings.lang) settings.lang = app.getLocale().toLowerCase().startsWith("ru") ? "ru" : "en";
  if (!settings.folder) settings.folder = path.join(app.getPath("videos"), "Bubblecast");
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (error) {
    console.error("settings not saved", error);
  }
}

function broadcast(channel, payload) {
  for (const win of [panel, bubble, toolbar]) {
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

function chosenDisplay() {
  const all = screen.getAllDisplays();
  return all.find((d) => String(d.id) === String(settings.displayId)) || screen.getPrimaryDisplay();
}

const webPreferences = {
  preload: path.join(__dirname, "preload.js"),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  backgroundThrottling: false,
};

function createPanel() {
  panel = new BrowserWindow({
    width: 460, height: 700, minWidth: 380, minHeight: 560,
    title: "Bubblecast", backgroundColor: "#0f1117", autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, "..", "build", "icon.png"),
    webPreferences,
  });
  panel.setContentProtection(true);
  panel.loadFile(ui("panel.html"));
  panel.once("ready-to-show", () => panel.show());
  panel.on("close", () => {
    // Closing the panel ends the app. Destroy the bubble first so its camera is
    // released, then exit even if a window hangs (the camera light stayed on).
    for (const win of [bubble, toolbar]) if (win && !win.isDestroyed()) win.destroy();
    setTimeout(() => app.exit(0), 300);
  });
  panel.on("closed", () => { panel = null; });
}

function bubbleBounds() {
  const side = BUBBLE_SIZES[settings.size] || BUBBLE_SIZES.m;
  const area = chosenDisplay().workArea;
  let x = settings.bubbleX;
  let y = settings.bubbleY;
  const inside = Number.isFinite(x) && Number.isFinite(y) && screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return x >= a.x && y >= a.y && x + side <= a.x + a.width && y + side <= a.y + a.height;
  });
  if (!inside) {
    x = area.x + area.width - side - BUBBLE_MARGIN;
    y = area.y + area.height - side - BUBBLE_MARGIN;
  }
  return { x: Math.round(x), y: Math.round(y), width: side, height: side };
}

function createBubble() {
  if (bubble && !bubble.isDestroyed()) return;
  bubble = new BrowserWindow({
    ...bubbleBounds(),
    frame: false, transparent: true, resizable: false, movable: true, hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, focusable: false, fullscreenable: false, show: false,
    backgroundColor: "#00000000",
    webPreferences,
  });
  bubble.setAlwaysOnTop(true, "screen-saver");
  bubble.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  bubble.loadFile(ui("bubble.html"));
  bubble.once("ready-to-show", () => { if (settings.camOn) bubble.showInactive(); });
  bubble.on("moved", () => {
    const [x, y] = bubble.getPosition();
    settings.bubbleX = x;
    settings.bubbleY = y;
    saveSettings();
  });
  bubble.on("closed", () => { bubble = null; });
}

function setBubbleVisible(visible) {
  state.bubbleShown = visible;
  if (!settings.camOn) visible = false;
  if (visible) {
    createBubble();
    if (bubble.webContents.isLoading()) bubble.once("ready-to-show", () => bubble.showInactive());
    else bubble.showInactive();
  } else if (bubble && !bubble.isDestroyed()) {
    // Destroy, not hide: on Windows a hidden transparent window comes back deaf to the mouse.
    // A fresh window on show also releases the camera while the bubble is off.
    bubble.destroy();
    bubble = null;
  }
  broadcast("state", state);
}

function createToolbar() {
  const area = chosenDisplay().workArea;
  toolbar = new BrowserWindow({
    width: TOOLBAR.width, height: TOOLBAR.height,
    x: Math.round(area.x + (area.width - TOOLBAR.width) / 2), y: area.y + area.height - TOOLBAR.height - 16,
    frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true,
    hasShadow: false, show: false, focusable: true, webPreferences,
  });
  toolbar.setAlwaysOnTop(true, "screen-saver");
  toolbar.setContentProtection(true);
  toolbar.loadFile(ui("toolbar.html"));
  toolbar.once("ready-to-show", () => toolbar.showInactive());
  toolbar.on("closed", () => { toolbar = null; });
}

// Notes: a script or cheat sheet that only you see. Content protection keeps it out of the video.
function readNotes() {
  if (!settings.notesFile) return { name: "", text: "" };
  try {
    return { name: path.basename(settings.notesFile), text: fs.readFileSync(settings.notesFile, "utf8") };
  } catch (err) {
    return { name: path.basename(settings.notesFile), text: "", error: err.message };
  }
}

function openNotes() {
  if (notes && !notes.isDestroyed()) { notes.show(); notes.focus(); return; }
  const area = chosenDisplay().workArea;
  const b = settings.notesBounds || { width: 460, height: 640, x: area.x + 24, y: area.y + 24 };
  notes = new BrowserWindow({
    ...b, minWidth: 260, minHeight: 200, title: "Bubblecast notes", alwaysOnTop: true,
    autoHideMenuBar: true, show: false, webPreferences,
  });
  notes.setAlwaysOnTop(true, "screen-saver");
  notes.setContentProtection(true);
  notes.loadFile(ui("notes.html"));
  notes.once("ready-to-show", () => notes.show());
  const remember = () => { if (notes && !notes.isDestroyed()) { settings.notesBounds = notes.getBounds(); saveSettings(); } };
  notes.on("moved", remember);
  notes.on("resized", remember);
  notes.on("closed", () => { notes = null; });
}

function toggleNotes() {
  if (notes && !notes.isDestroyed()) { notes.close(); return; }
  if (settings.notesFile) openNotes();
  else chooseNotes();
}

async function chooseNotes() {
  const res = await dialog.showOpenDialog(panel, {
    properties: ["openFile"], filters: [{ name: "Text", extensions: NOTES_TYPES }, { name: "All", extensions: ["*"] }],
  });
  if (res.canceled || !res.filePaths[0]) return readNotes();
  settings.notesFile = res.filePaths[0];
  saveSettings();
  openNotes();
  if (notes && !notes.isDestroyed()) notes.webContents.send("notes", readNotes());
  broadcast("settings", settings);
  return readNotes();
}

function fileName() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `Bubblecast ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function registerHotkeys() {
  globalShortcut.register(HOTKEYS.record, () => broadcast("hotkey", "record"));
  globalShortcut.register(HOTKEYS.pause, () => broadcast("hotkey", "pause"));
  globalShortcut.register(HOTKEYS.bubble, () => setBubbleVisible(!state.bubbleShown));
  globalShortcut.register(HOTKEYS.notes, toggleNotes);
}

function wireIpc() {
  ipcMain.handle("settings:get", () => ({ settings, hotkeys: HOTKEYS, platform: process.platform, state }));
  ipcMain.handle("settings:set", (_e, patch) => {
    const before = { ...settings };
    settings = { ...settings, ...patch };
    saveSettings();
    if (patch.size && patch.size !== before.size && bubble && !bubble.isDestroyed()) bubble.setBounds(bubbleBounds());
    if (patch.displayId !== undefined && patch.displayId !== before.displayId) {
      settings.bubbleX = null;
      settings.bubbleY = null;
      if (bubble && !bubble.isDestroyed()) bubble.setBounds(bubbleBounds());
    }
    if (patch.camOn !== undefined) setBubbleVisible(patch.camOn);
    broadcast("settings", settings);
    return settings;
  });
  ipcMain.handle("displays:list", () => screen.getAllDisplays().map((d, i) => ({
    id: String(d.id), label: `${i + 1}: ${d.size.width}×${d.size.height}${d.id === screen.getPrimaryDisplay().id ? " ★" : ""}`,
  })));
  ipcMain.handle("bubble:toggle", () => setBubbleVisible(!state.bubbleShown));

  ipcMain.handle("rec:open", (_e, ext) => {
    fs.mkdirSync(settings.folder, { recursive: true });
    const file = path.join(settings.folder, `${fileName()}.${ext}`);
    recording = { path: file, stream: fs.createWriteStream(file), bytes: 0 };
    state = { ...state, recording: true, paused: false };
    if (panel) panel.minimize();
    createToolbar();
    broadcast("state", state);
    return file;
  });
  ipcMain.handle("rec:chunk", (_e, data) => new Promise((resolve, reject) => {
    if (!recording) return resolve(false);
    const buf = Buffer.from(data);
    recording.bytes += buf.length;
    recording.stream.write(buf, (error) => (error ? reject(error) : resolve(true)));
  }));
  ipcMain.handle("rec:state", (_e, patch) => {
    state = { ...state, ...patch };
    broadcast("state", state);
  });
  ipcMain.handle("rec:tick", (_e, ms) => { if (toolbar && !toolbar.isDestroyed()) toolbar.webContents.send("tick", ms); });
  ipcMain.handle("rec:close", () => new Promise((resolve) => {
    if (!recording) return resolve(null);
    const done = { path: recording.path, bytes: recording.bytes };
    recording.stream.end(() => resolve(done));
    recording = null;
    state = { ...state, recording: false, paused: false };
    if (toolbar && !toolbar.isDestroyed()) toolbar.close();
    if (panel) { panel.restore(); panel.focus(); }
    broadcast("state", state);
  }));
  ipcMain.handle("toolbar:command", (_e, command) => {
    if (command === "bubble") return setBubbleVisible(!state.bubbleShown);
    if (panel) panel.webContents.send("hotkey", command);
  });
  ipcMain.handle("file:open", (_e, file) => shell.openPath(file));
  ipcMain.handle("file:show", (_e, file) => shell.showItemInFolder(file));
  ipcMain.handle("notes:read", () => readNotes());
  ipcMain.handle("notes:choose", () => chooseNotes());
  ipcMain.handle("notes:toggle", () => toggleNotes());
  ipcMain.handle("folder:choose", async () => {
    const res = await dialog.showOpenDialog(panel, { properties: ["openDirectory", "createDirectory"], defaultPath: settings.folder });
    if (res.canceled || !res.filePaths[0]) return settings.folder;
    settings.folder = res.filePaths[0];
    saveSettings();
    return settings.folder;
  });
  ipcMain.on("bubble:moveTo", (_e, x, y) => {
    if (!bubble || bubble.isDestroyed() || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const side = BUBBLE_SIZES[settings.size] || BUBBLE_SIZES.m;
    bubble.setBounds({ x: Math.round(x), y: Math.round(y), width: side, height: side });
  });
  ipcMain.on("bubble:dropped", () => {
    if (!bubble || bubble.isDestroyed()) return;
    const [x, y] = bubble.getPosition();
    settings.bubbleX = x;
    settings.bubbleY = y;
    saveSettings();
  });
  ipcMain.handle("bubble:size", (_e, size) => {
    if (!BUBBLE_SIZES[size]) return;
    settings.size = size;
    saveSettings();
    if (bubble && !bubble.isDestroyed()) bubble.setBounds(bubbleBounds());
    broadcast("settings", settings);
  });
}

function allowMedia() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(["media", "display-capture"].includes(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => ["media", "display-capture"].includes(permission));
  ses.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } });
      const wanted = String(chosenDisplay().id);
      const source = sources.find((s) => s.display_id === wanted) || sources[0];
      const audio = settings.sysOn && process.platform === "win32" ? "loopback" : undefined;
      callback(audio ? { video: source, audio } : { video: source });
    } catch (error) {
      console.error("screen source", error);
      callback({});
    }
  }, { useSystemPicker: false });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (panel) { panel.restore(); panel.focus(); }
    if (settings.camOn) setBubbleVisible(true);
  });
  app.whenReady().then(() => {
    loadSettings();
    allowMedia();
    wireIpc();
    createPanel();
    createBubble();
    registerHotkeys();
  });
  app.on("will-quit", () => globalShortcut.unregisterAll());
  app.on("window-all-closed", () => app.quit());
}
