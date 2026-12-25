const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("mfluxDesktop", {
  platform: process.platform,
  getBackendStatus: () => ipcRenderer.invoke("backend:status"),
  startBackend: () => ipcRenderer.invoke("backend:start"),
  stopBackend: () => ipcRenderer.invoke("backend:stop"),
  restartBackend: () => ipcRenderer.invoke("backend:restart"),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (partial) => ipcRenderer.invoke("settings:save", partial),
  pickDirectory: (title, defaultPath) =>
    ipcRenderer.invoke("dialog:pickDirectory", { title, defaultPath }),
  openOutputsFolder: (dirPath) => ipcRenderer.invoke("shell:openOutputs", dirPath || null),
  openInBrowser: () => ipcRenderer.invoke("shell:openInBrowser"),
  onBackendStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on("backend:status", listener);
    return () => ipcRenderer.removeListener("backend:status", listener);
  },
  onBackendLog: (callback) => {
    const listener = (_event, line) => callback(line);
    ipcRenderer.on("backend:log", listener);
    return () => ipcRenderer.removeListener("backend:log", listener);
  },
  onOpenSettings: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("ui:openSettings", listener);
    return () => ipcRenderer.removeListener("ui:openSettings", listener);
  },
});
