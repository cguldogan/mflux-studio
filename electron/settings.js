const fs = require("fs");
const path = require("path");
const { app } = require("electron");

function getAppRoot() {
  return path.resolve(__dirname, "..");
}

function detectDefaultMfluxDir() {
  const candidates = [];
  if (process.env.MFLUX_DIR) {
    candidates.push(process.env.MFLUX_DIR);
  }
  if (!app.isPackaged) {
    candidates.push(path.resolve(getAppRoot(), "..", "mflux"));
  }
  const home = app.getPath("home");
  candidates.push(path.join(home, "src", "mflux"));
  candidates.push(path.join(home, "mflux"));

  for (const dir of candidates) {
    if (dir && fs.existsSync(path.join(dir, ".venv", "bin", "python"))) {
      return dir;
    }
  }
  return !app.isPackaged ? path.resolve(getAppRoot(), "..", "mflux") : "";
}

function getDefaultOutputDir() {
  if (process.env.MFLUX_OUTPUT_DIR) {
    return process.env.MFLUX_OUTPUT_DIR;
  }
  if (!app.isPackaged) {
    return path.join(getAppRoot(), "outputs");
  }
  return path.join(app.getPath("pictures"), "mflux-studio");
}

function getDefaultSettings() {
  return {
    mfluxDir: detectDefaultMfluxDir(),
    outputDir: getDefaultOutputDir(),
    host: process.env.MFLUX_STUDIO_HOST || "127.0.0.1",
    port: Number(process.env.MFLUX_STUDIO_PORT) || 7860,
    autoStart: true,
    keepInBackground: true,
    openAtLogin: false,
  };
}

function getSettingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

function loadSettings() {
  const defaults = getDefaultSettings();
  const filePath = getSettingsPath();
  try {
    if (!fs.existsSync(filePath)) {
      return defaults;
    }
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return {
      ...defaults,
      ...raw,
      port: Number(raw.port) || defaults.port,
    };
  } catch {
    return defaults;
  }
}

function saveSettings(partial) {
  const current = loadSettings();
  const next = {
    ...current,
    ...partial,
    port: Math.max(1024, Math.min(65535, Number(partial.port ?? current.port) || 7860)),
  };
  const filePath = getSettingsPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2) + "\n", "utf8");
  return next;
}

module.exports = {
  getAppRoot,
  loadSettings,
  saveSettings,
};
