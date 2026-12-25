const zlib = require("zlib");
const { Menu, Tray, nativeImage } = require("electron");

/**
 * Generates a crisp 32x32 (@2x Retina for 16x16pt macOS menu bar) monochrome PNG
 * template icon ("M" glyph inside a rounded badge) without needing external image tools.
 */
function createTrayIcon() {
  const size = 32;
  const raw = Buffer.alloc((size * 4 + 1) * size, 0);

  const setPx = (x, y, alpha) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const row = y * (size * 4 + 1);
    const idx = row + 1 + x * 4;
    // Template icons on macOS use black RGB with alpha mask
    raw[idx] = 0;
    raw[idx + 1] = 0;
    raw[idx + 2] = 0;
    raw[idx + 3] = Math.max(raw[idx + 3], Math.round(alpha));
  };

  // Draw rounded border ring
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.abs(x - 15.5);
      const cy = Math.abs(y - 15.5);
      const r = 5.5;
      const half = 13.0;
      const dx = Math.max(cx - (half - r), 0);
      const dy = Math.max(cy - (half - r), 0);
      const dist = Math.hypot(dx, dy) - r;
      if (dist <= 0 && dist >= -2.2) {
        setPx(x, y, 245);
      }
    }
  }

  // Draw crisp bold "M" strokes inside
  const drawRect = (x0, y0, x1, y1) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        setPx(x, y, 255);
      }
    }
  };
  const drawThickLine = (x0, y0, x1, y1, radius) => {
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy <= radius * radius) {
            setPx(Math.round(px + dx), Math.round(py + dy), 255);
          }
        }
      }
    }
  };

  drawRect(9, 10, 11, 22);
  drawRect(20, 10, 22, 22);
  drawThickLine(10, 11, 15.5, 17.5, 1.35);
  drawThickLine(21, 11, 15.5, 17.5, 1.35);

  const png = encodePng(size, size, raw);
  const img = nativeImage.createFromBuffer(png, { scaleFactor: 2.0 });
  img.setTemplateImage(true);
  return img;
}

function encodePng(width, height, rawScanlines) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(rawScanlines);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

class StudioTray {
  constructor(handlers) {
    this.handlers = handlers;
    this.tray = new Tray(createTrayIcon());
    this.tray.setToolTip("mflux studio");
    this.tray.on("double-click", () => this.handlers.showWindow());
    this.lastFingerprint = null;
  }

  update(status, settings) {
    if (!this.tray) return;
    const running = status.state === "running";
    const starting = status.state === "starting";
    const stopping = status.state === "stopping";
    const activeJobs = (status.health?.running_jobs || 0) + (status.health?.queued_jobs || 0);

    const fingerprint = JSON.stringify([
      status.state,
      status.port,
      status.url,
      activeJobs,
      Boolean(settings.keepInBackground),
      Boolean(settings.openAtLogin),
    ]);
    if (fingerprint === this.lastFingerprint) {
      return;
    }
    this.lastFingerprint = fingerprint;

    let statusLabel = "○ mflux Stopped";
    if (starting) statusLabel = "◐ Starting mflux...";
    else if (stopping) statusLabel = "◐ Stopping mflux...";
    else if (status.state === "error") statusLabel = "✕ mflux Error";
    else if (running && activeJobs > 0) statusLabel = `● Generating (${activeJobs} active)`;
    else if (running) statusLabel = `● mflux Running (:${status.port})`;

    if (process.platform === "darwin") {
      this.tray.setTitle(running && activeJobs > 0 ? ` ${activeJobs}` : "");
    }
    this.tray.setToolTip(`mflux studio — ${statusLabel}`);

    const menu = Menu.buildFromTemplate([
      { label: statusLabel, enabled: false },
      { type: "separator" },
      { label: "Open mflux studio", click: () => this.handlers.showWindow() },
      {
        label: `Open in Browser (${status.url})`,
        enabled: running,
        click: () => this.handlers.openInBrowser(),
      },
      { label: "Open Outputs Folder", click: () => this.handlers.openOutputs() },
      { type: "separator" },
      {
        label: "Start mflux in Background",
        enabled: !running && !starting && !stopping,
        click: () => this.handlers.startBackend(),
      },
      {
        label: "Stop mflux Backend",
        enabled: running || starting,
        click: () => this.handlers.stopBackend(),
      },
      {
        label: "Restart mflux Backend",
        enabled: !starting && !stopping,
        click: () => this.handlers.restartBackend(),
      },
      { type: "separator" },
      {
        label: "Keep Running in Background",
        type: "checkbox",
        checked: Boolean(settings.keepInBackground),
        click: (item) => this.handlers.toggleKeepInBackground(item.checked),
      },
      {
        label: "Launch at Login",
        type: "checkbox",
        checked: Boolean(settings.openAtLogin),
        click: (item) => this.handlers.toggleOpenAtLogin(item.checked),
      },
      { label: "Settings…", click: () => this.handlers.openSettings() },
      { type: "separator" },
      { label: "Quit mflux studio", click: () => this.handlers.quit() },
    ]);

    this.tray.setContextMenu(menu);
  }

  destroy() {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}

module.exports = { StudioTray };
