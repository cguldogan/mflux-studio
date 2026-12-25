const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const { loadSettings, saveSettings } = require("./settings");
const { BackendManager } = require("./backend");
const { StudioTray } = require("./tray");

let mainWindow = null;
let tray = null;
let backend = null;
let settings = null;
let isQuitting = false;
let loadedStudioUrl = null;
const APP_ICON_PATH = path.join(__dirname, "icon.png");

// Ensure single instance so clicking the app focuses the existing window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function sendToWindow(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function loadAppropriateView() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const status = backend.getStatus();
  if (status.state === "running") {
    if (loadedStudioUrl !== status.url) {
      loadedStudioUrl = status.url;
      mainWindow.loadURL(status.url).catch(() => {});
    }
  } else {
    if (loadedStudioUrl !== "loading") {
      loadedStudioUrl = "loading";
      mainWindow.loadFile(path.join(__dirname, "loading.html")).catch(() => {});
    }
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
  if (process.platform === "darwin" && app.dock) {
    app.dock.show().catch(() => {});
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#0b0d12",
    title: "mflux studio",
    icon: APP_ICON_PATH,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 14, y: 18 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  // Open external links in the user's default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  // Hide to menu bar tray instead of quitting when keepInBackground is enabled
  mainWindow.on("close", (event) => {
    if (!isQuitting && settings.keepInBackground) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    loadedStudioUrl = null;
  });

  loadAppropriateView();
}

function applyLoginItemSetting(openAtLogin) {
  if (!app.isPackaged && !openAtLogin) {
    return;
  }
  if (process.platform === "darwin" || process.platform === "win32") {
    try {
      app.setLoginItemSettings({ openAtLogin: Boolean(openAtLogin) });
    } catch {
      // ignore in unsigned dev builds if rejected by OS
    }
  }
}

function registerIpc() {
  ipcMain.handle("backend:status", () => backend.getStatus());
  ipcMain.handle("backend:start", () => backend.start());
  ipcMain.handle("backend:stop", () => backend.stop());
  ipcMain.handle("backend:restart", () => backend.restart());

  ipcMain.handle("settings:get", () => settings);
  ipcMain.handle("settings:save", (_event, partial) => {
    const prev = settings;
    settings = saveSettings(partial);
    if (prev.openAtLogin !== settings.openAtLogin) {
      applyLoginItemSetting(settings.openAtLogin);
    }
    if (tray) tray.update(backend.getStatus(), settings);
    return settings;
  });

  ipcMain.handle("dialog:pickDirectory", async (_event, { title, defaultPath }) => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: title || "Select folder",
      defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : undefined,
      properties: ["openDirectory", "createDirectory"],
    });
    if (res.canceled || !res.filePaths.length) return null;
    return res.filePaths[0];
  });

  ipcMain.handle("shell:openOutputs", async (_event, targetDir) => {
    const rootDir = path.resolve(settings.outputDir);
    let dir = rootDir;
    if (targetDir && typeof targetDir === "string") {
      const candidate = path.resolve(targetDir);
      const rel = path.relative(rootDir, candidate);
      if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) {
        dir = candidate;
      }
    }
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
    return true;
  });

  ipcMain.handle("shell:openInBrowser", async () => {
    await shell.openExternal(backend.getUrl());
    return true;
  });
}

app.on("second-instance", () => {
  showMainWindow();
});

app.on("activate", () => {
  showMainWindow();
});

app.on("window-all-closed", () => {
  // Keep running in the menu bar tray when background mode is active
  if (!settings || !settings.keepInBackground) {
    app.quit();
  }
});

app.on("before-quit", async (event) => {
  if (isQuitting) return;
  isQuitting = true;
  if (backend && backend.child) {
    event.preventDefault();
    await backend.stop();
    if (tray) tray.destroy();
    app.quit();
  } else if (tray) {
    tray.destroy();
  }
});

app.whenReady().then(async () => {
  if (process.platform === "darwin" && app.dock && fs.existsSync(APP_ICON_PATH)) {
    app.dock.setIcon(APP_ICON_PATH);
  }
  settings = loadSettings();
  applyLoginItemSetting(settings.openAtLogin);

  backend = new BackendManager(() => settings);

  tray = new StudioTray({
    showWindow: () => showMainWindow(),
    openInBrowser: () => shell.openExternal(backend.getUrl()),
    openOutputs: () => {
      fs.mkdirSync(settings.outputDir, { recursive: true });
      shell.openPath(settings.outputDir);
    },
    startBackend: () => backend.start(),
    stopBackend: () => backend.stop(),
    restartBackend: () => backend.restart(),
    toggleKeepInBackground: (checked) => {
      settings = saveSettings({ keepInBackground: checked });
      tray.update(backend.getStatus(), settings);
    },
    toggleOpenAtLogin: (checked) => {
      settings = saveSettings({ openAtLogin: checked });
      applyLoginItemSetting(checked);
      tray.update(backend.getStatus(), settings);
    },
    openSettings: () => {
      showMainWindow();
      sendToWindow("ui:openSettings");
    },
    quit: () => {
      isQuitting = false;
      app.quit();
    },
  });

  backend.on("status", (status) => {
    tray.update(status, settings);
    sendToWindow("backend:status", status);
    loadAppropriateView();
  });

  backend.on("log", (line) => {
    sendToWindow("backend:log", line);
  });

  registerIpc();
  tray.update(backend.getStatus(), settings);

  // Support --background flag so users can launch directly into the menu bar tray
  const startHidden = process.argv.includes("--background");
  if (!startHidden) {
    createMainWindow();
  }

  if (settings.autoStart) {
    backend.start();
  }
});
