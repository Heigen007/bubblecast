// The only bridge between the windows and the main process.
const { contextBridge, ipcRenderer } = require("electron");

const on = (channel) => (handler) => {
  const listener = (_event, payload) => handler(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld("bubblecast", {
  getSettings: () => ipcRenderer.invoke("settings:get"),
  setSettings: (patch) => ipcRenderer.invoke("settings:set", patch),
  listDisplays: () => ipcRenderer.invoke("displays:list"),
  toggleBubble: () => ipcRenderer.invoke("bubble:toggle"),
  moveBubble: (x, y) => ipcRenderer.send("bubble:moveTo", x, y),
  bubbleDropped: () => ipcRenderer.send("bubble:dropped"),
  setBubbleSize: (size) => ipcRenderer.invoke("bubble:size", size),
  openRecording: (ext) => ipcRenderer.invoke("rec:open", ext),
  writeChunk: (buffer) => ipcRenderer.invoke("rec:chunk", buffer),
  setState: (patch) => ipcRenderer.invoke("rec:state", patch),
  tick: (ms) => ipcRenderer.invoke("rec:tick", ms),
  closeRecording: () => ipcRenderer.invoke("rec:close"),
  toolbarCommand: (command) => ipcRenderer.invoke("toolbar:command", command),
  openFile: (file) => ipcRenderer.invoke("file:open", file),
  showFile: (file) => ipcRenderer.invoke("file:show", file),
  chooseFolder: () => ipcRenderer.invoke("folder:choose"),
  readNotes: () => ipcRenderer.invoke("notes:read"),
  chooseNotes: () => ipcRenderer.invoke("notes:choose"),
  toggleNotes: () => ipcRenderer.invoke("notes:toggle"),
  onNotes: on("notes"),
  onState: on("state"),
  onSettings: on("settings"),
  onHotkey: on("hotkey"),
  onTick: on("tick"),
});
