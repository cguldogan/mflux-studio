const EventEmitter = require("events");
const fs = require("fs");
const http = require("http");
const net = require("net");
const path = require("path");
const { spawn } = require("child_process");
const { app } = require("electron");
const { getAppRoot } = require("./settings");

const MAX_LOGS = 250;

class BackendManager extends EventEmitter {
  constructor(getSettings) {
    super();
    this.getSettings = getSettings;
    this.child = null;
    this.state = "stopped"; // stopped | starting | running | stopping | error
    this.error = null;
    this.health = null;
    this.logs = [];
    this.sseReq = null;
    this.sseReconnectTimer = null;
    this.stoppingExplicitly = false;
  }

  getBinaryPath() {
    if (app.isPackaged) {
      return path.join(process.resourcesPath, "bin", "mflux-studio");
    }
    const root = getAppRoot();
    const release = path.join(root, "target", "release", "mflux-studio");
    if (fs.existsSync(release)) return release;
    const debug = path.join(root, "target", "debug", "mflux-studio");
    if (fs.existsSync(debug)) return debug;
    return release;
  }

  getUrl() {
    const s = this.getSettings();
    return `http://${s.host}:${s.port}`;
  }

  getStatus() {
    const s = this.getSettings();
    return {
      state: this.state,
      url: this.getUrl(),
      port: s.port,
      host: s.host,
      mfluxDir: s.mfluxDir,
      outputDir: s.outputDir,
      pid: this.child ? this.child.pid : null,
      error: this.error,
      health: this.health,
      logs: this.logs.slice(-80),
    };
  }

  _appendLog(line) {
    const clean = String(line).replace(/\r/g, "").trimEnd();
    if (!clean) return;
    this.logs.push(clean);
    if (this.logs.length > MAX_LOGS) {
      this.logs.splice(0, this.logs.length - MAX_LOGS);
    }
    this.emit("log", clean);
  }

  _setState(state, error = null) {
    this.state = state;
    this.error = error;
    this.emit("status", this.getStatus());
  }

  _isPortAvailable(host, port) {
    return new Promise((resolve) => {
      const server = net.createServer();
      server.once("error", () => resolve(false));
      server.once("listening", () => {
        server.close(() => resolve(true));
      });
      server.listen(port, host);
    });
  }

  _fetchHealth(host, port, timeoutMs = 1500) {
    return new Promise((resolve) => {
      const req = http.get(
        { host, port, path: "/api/health", timeout: timeoutMs },
        (res) => {
          let body = "";
          res.on("data", (chunk) => {
            body += chunk;
          });
          res.on("end", () => {
            if (res.statusCode === 200) {
              try {
                resolve(JSON.parse(body));
                return;
              } catch {
                // fall through
              }
            }
            resolve(null);
          });
        }
      );
      req.on("error", () => resolve(null));
      req.on("timeout", () => {
        req.destroy();
        resolve(null);
      });
    });
  }

  async _refreshHealth() {
    if (this.state !== "running") return;
    const s = this.getSettings();
    const health = await this._fetchHealth(s.host, s.port);
    if (health) {
      const prevRunning = this.health?.running_jobs;
      const prevQueued = this.health?.queued_jobs;
      this.health = health;
      if (prevRunning !== health.running_jobs || prevQueued !== health.queued_jobs) {
        this.emit("status", this.getStatus());
      }
    }
  }

  /**
   * Event-driven SSE subscriber for `/api/events` so the macOS menu bar tray updates
   * immediately on job state changes without periodic HTTP polling.
   */
  _startEventStream() {
    this._stopEventStream();
    if (this.state !== "running") return;

    const s = this.getSettings();
    const req = http.get(
      {
        host: s.host,
        port: s.port,
        path: "/api/events",
        headers: { Accept: "text/event-stream" },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          this._scheduleSseReconnect();
          return;
        }
        let buffer = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          buffer += chunk;
          let idx;
          while ((idx = buffer.indexOf("\n\n")) !== -1) {
            const frame = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            const dataLine = frame
              .split("\n")
              .find((l) => l.startsWith("data:"));
            if (!dataLine) continue;
            const raw = dataLine.slice(5).trim();
            if (!raw || raw === "keepalive") continue;
            try {
              const evt = JSON.parse(raw);
              if (evt.type === "job_updated") {
                this._refreshHealth();
              }
            } catch {
              // ignore non-JSON frames
            }
          }
        });
        res.on("end", () => this._scheduleSseReconnect());
        res.on("error", () => this._scheduleSseReconnect());
      }
    );

    req.on("error", () => this._scheduleSseReconnect());
    this.sseReq = req;
  }

  _scheduleSseReconnect() {
    this.sseReq = null;
    if (this.state !== "running") return;
    if (this.sseReconnectTimer) return;
    this.sseReconnectTimer = setTimeout(() => {
      this.sseReconnectTimer = null;
      this._startEventStream();
    }, 3000);
  }

  _stopEventStream() {
    if (this.sseReconnectTimer) {
      clearTimeout(this.sseReconnectTimer);
      this.sseReconnectTimer = null;
    }
    if (this.sseReq) {
      this.sseReq.destroy();
      this.sseReq = null;
    }
  }

  async start() {
    if (this.state === "running" || this.state === "starting") {
      return this.getStatus();
    }

    const s = this.getSettings();
    const bin = this.getBinaryPath();

    this.logs = [];
    this.health = null;
    this.stoppingExplicitly = false;

    if (!fs.existsSync(bin)) {
      const msg = `Backend binary not found at ${bin}. Run "npm run build:backend" first.`;
      this._appendLog(msg);
      this._setState("error", msg);
      return this.getStatus();
    }

    if (!s.mfluxDir || !fs.existsSync(path.join(s.mfluxDir, ".venv", "bin", "python"))) {
      const msg = `Valid mflux repository (.venv/bin/python) not found at "${s.mfluxDir || "(unset)"}". Open Settings to select your mflux folder.`;
      this._appendLog(msg);
      this._setState("error", msg);
      return this.getStatus();
    }

    // Fail fast if another process already holds the configured port
    const portFree = await this._isPortAvailable(s.host, s.port);
    if (!portFree) {
      const msg = `Port ${s.port} on ${s.host} is already in use. Stop the other server or change the port in Settings.`;
      this._appendLog(msg);
      this._setState("error", msg);
      return this.getStatus();
    }

    fs.mkdirSync(s.outputDir, { recursive: true });

    this._setState("starting", null);
    this._appendLog(`Starting mflux-studio on http://${s.host}:${s.port}...`);

    const args = [
      "--mflux-dir",
      s.mfluxDir,
      "--output-dir",
      s.outputDir,
      "--host",
      s.host,
      "--port",
      String(s.port),
    ];

    const child = spawn(bin, args, {
      cwd: s.mfluxDir,
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.child = child;

    const handleStream = (chunk) => {
      const lines = chunk.toString("utf8").split(/\r?\n/);
      for (const line of lines) {
        if (line.trim()) this._appendLog(line);
      }
    };
    child.stdout.on("data", handleStream);
    child.stderr.on("data", handleStream);

    child.on("error", (err) => {
      this._stopEventStream();
      this.child = null;
      this._appendLog(`Spawn error: ${err.message}`);
      this._setState("error", err.message);
    });

    child.on("exit", (code, signal) => {
      this._stopEventStream();
      const wasExplicit = this.stoppingExplicitly;
      this.child = null;
      this.health = null;
      if (wasExplicit) {
        this._appendLog("mflux-studio stopped.");
        this._setState("stopped", null);
      } else {
        const msg = `mflux-studio exited unexpectedly (code=${code}, signal=${signal || "none"}).`;
        this._appendLog(msg);
        this._setState("error", msg);
      }
    });

    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      if (!this.child || this.state === "error" || this.state === "stopped") {
        return this.getStatus();
      }
      const health = await this._fetchHealth(s.host, s.port);
      if (health && health.status === "ok") {
        this.health = health;
        this._setState("running", null);
        this._startEventStream();
        return this.getStatus();
      }
      await new Promise((r) => setTimeout(r, 300));
    }

    const timeoutMsg = "Timed out waiting for mflux-studio backend to become healthy.";
    this._appendLog(timeoutMsg);
    await this.stop();
    this._setState("error", timeoutMsg);
    return this.getStatus();
  }

  async stop() {
    this._stopEventStream();
    if (!this.child) {
      this.health = null;
      this._setState("stopped", null);
      return this.getStatus();
    }

    this.stoppingExplicitly = true;
    this._setState("stopping", null);
    this._appendLog("Stopping mflux-studio...");

    const proc = this.child;
    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      proc.once("exit", done);
      try {
        proc.kill("SIGTERM");
      } catch {
        done();
      }

      setTimeout(() => {
        if (!settled) {
          try {
            proc.kill("SIGKILL");
          } catch {
            // ignore
          }
          done();
        }
      }, 4000);
    });

    this.child = null;
    this.health = null;
    this._setState("stopped", null);
    return this.getStatus();
  }

  async restart() {
    await this.stop();
    return this.start();
  }
}

module.exports = { BackendManager };
