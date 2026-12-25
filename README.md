# mflux-studio

A local **Electron + Rust** desktop studio for running [`mflux`](https://github.com/mflux-community/mflux) text-to-image generation on Apple Silicon — with a macOS menu bar tray so `mflux` can stay running in the background even when the window is closed.

## Architecture

- **Electron shell (`electron/`)**: Native macOS window, menu bar tray with live status (`Running` / `Generating` / `Stopped`), close-to-tray background mode, Start/Stop/Restart backend controls, Finder folder picker for settings, and clean sidecar teardown on Quit.
- **Rust local server sidecar (`src/`)**: Single fast binary (`axum` + `tokio`) managed by Electron (or runnable standalone with `--headless`), embedding the browser UI (`web/`), auto-discovering all installed `mflux` CLIs via `mflux-capabilities`, running a single-flight generation queue, and streaming live progress over SSE.

## Features

- **Background menu bar mode**: Close the window without stopping generations — `mflux` stays alive in the macOS menu bar tray. Launch straight into the tray with `npm run start:bg` or `./start.sh --background`, or enable **Launch at Login** in Settings.
- **Start / Stop / Restart mflux anytime**: Control the local `mflux-studio` server directly from the macOS menu bar tray or the top bar inside the app, and open it in any browser at `http://127.0.0.1:7860`.
- **Zero hardcoded model lists**: Auto-discovers all installed CLIs, model variants, and honored options live from your local `mflux` checkout via `mflux-capabilities`.
- **Local cache detection**: Scans your HuggingFace Hub cache and surfaces already-downloaded models at the top of the model picker.
- **Dynamic controls**: Adapts negative prompt, guidance, quantization choices (`-q`), and memory flags (`--low-ram`, `--vae-tiling`, `--small-text-encoder`, `--ssd-stream`, etc.) to what each CLI actually honours.
- **Live progress & logs over SSE**: Single-flight job queue (safe for Apple Silicon unified memory) with real-time `tqdm` step progress, live log streaming, and one-click cancellation.
- **Persistent gallery & remixing**: Saves PNG outputs and `.studio.json` sidecar metadata to your outputs folder so you can search history, copy exact CLI commands, or remix any past generation's settings in one click.

## Prerequisites

- Apple Silicon Mac with a local [`mflux`](https://github.com/mflux-community/mflux) checkout (with `.venv` set up via `uv`)
- [Rust](https://www.rust-lang.org/) (`cargo`)
- [Node.js](https://nodejs.org/) 20+ (`npm`)

## Quick Start (Electron Desktop App)

```bash
git clone https://github.com/cguldogan/mflux-studio.git
cd mflux-studio
npm install
npm start
```

Or use the helper script:

```bash
./start.sh              # Build if needed & open the Electron desktop app
./start.sh --background # Start directly into the macOS menu bar tray (no window)
./start.sh --headless   # Run only the standalone Rust web server (no Electron)
```

### Build a Native macOS `.app` / `.dmg`

Bundles the compiled Rust `mflux-studio` binary inside the Electron `.app` (`Resources/bin/mflux-studio`):

```bash
npm run dist      # Creates dist/mflux studio-*.dmg (arm64)
npm run dist:dir  # Creates unpacked dist/mac-arm64/mflux studio.app
```

## Desktop & Background Settings

Click **⚙ Settings** in the top bar (or **Settings…** from the menu bar tray) to configure:

- **Local mflux repository** — path to your local `mflux` checkout containing `.venv` (defaults to `../mflux` in dev)
- **Outputs folder** — where generated PNGs and `.studio.json` sidecars are saved (`./outputs` in dev, `~/Pictures/mflux-studio` in packaged `.app`)
- **Local server port** — default `7860`
- **Keep mflux running in menu bar when window closes** — enabled by default
- **Auto-start mflux server on app launch** — enabled by default
- **Launch mflux studio at login** — optional macOS login item

Settings are stored in Electron's user data directory (`~/Library/Application Support/mflux-studio/settings.json`).

## Headless Rust Server Mode

You can also run the Rust server standalone without Electron:

```bash
cargo run --release -- --mflux-dir ../mflux --port 7860
```

| Flag | Env Var | Default |
|---|---|---|
| `--mflux-dir` | `MFLUX_DIR` | `../mflux` |
| `--mflux-bin-dir` | `MFLUX_BIN_DIR` | `<mflux-dir>/.venv/bin` |
| `--output-dir` | `MFLUX_OUTPUT_DIR` | `./outputs` |
| `--hf-cache-dir` | `HF_HUB_CACHE` | `~/.cache/huggingface/hub` |
| `--host` | `MFLUX_STUDIO_HOST` | `127.0.0.1` |
| `--port` | `MFLUX_STUDIO_PORT` | `7860` |

## HTTP & SSE API Endpoints

- `GET /api/health` — server status, detected `mflux` version, and queue counts
- `GET /api/capabilities` — auto-discovered commands, model variants, options, and local cache status
- `POST /api/capabilities/refresh` — re-run `mflux-capabilities` discovery without restarting
- `POST /api/generate` — enqueue a text-to-image generation job (returns HTTP `202` + job record)
- `GET /api/jobs` / `GET /api/jobs/{id}` — inspect active and recent jobs
- `POST /api/jobs/{id}/cancel` — cancel a queued or running job
- `GET /api/events` — Server-Sent Events stream (`job_updated`, `job_progress`, `job_log`, `gallery_updated`)
- `GET /api/gallery` / `DELETE /api/gallery/{id}` — list or delete saved outputs
- `GET /api/images/{filename}` — serve generated images
