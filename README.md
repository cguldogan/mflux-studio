<div align="center">

<img src="build/icon.png" width="110" alt="mflux studio icon" />

# mflux studio

**A native macOS Electron + Rust community desktop UI & background wrapper powered by [`mflux-community/mflux`](https://github.com/mflux-community/mflux) for running local image generation on Apple Silicon.**

[![Website](https://img.shields.io/badge/website-mflux--studio-7c6cff?logo=githubpages&logoColor=white)](https://cguldogan.github.io/mflux-studio/)
[![CI](https://github.com/cguldogan/mflux-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/cguldogan/mflux-studio/actions/workflows/ci.yml)
[![Latest Release](https://img.shields.io/github/v/release/cguldogan/mflux-studio)](https://github.com/cguldogan/mflux-studio/releases/latest)
[![Powered by mflux](https://img.shields.io/badge/powered%20by-mflux--community%2Fmflux-111827?logo=github&logoColor=white)](https://github.com/mflux-community/mflux)
![Apple Silicon macOS](https://img.shields.io/badge/platform-Apple%20Silicon%20macOS-000000?logo=apple&logoColor=white)
![Electron + Rust](https://img.shields.io/badge/stack-Electron%20%2B%20Rust-dea584?logo=rust&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

</div>

---

## Download (macOS Apple Silicon)

Download the latest Apple Silicon (`arm64`) **`.dmg`** installer or **`.zip`** archive from the [**GitHub Releases**](https://github.com/cguldogan/mflux-studio/releases/latest) page, then drag **mflux studio** into `/Applications`.

> **First launch note (unsigned builds):** Release builds are not currently notarized with an Apple Developer ID. If macOS reports that the app is damaged or from an unidentified developer, clear the quarantine attribute once in Terminal before opening:
>
> ```bash
> xattr -cr "/Applications/mflux studio.app"
> ```

**Runtime requirement:** A local [`mflux`](https://github.com/mflux-community/mflux) checkout with its Python `.venv` installed (for example via `uv`). Select your local `mflux` folder once in **Settings** on first launch.

## Highlights

- **Background Menu Bar Mode** — Close the window without interrupting active runs. `mflux` stays alive in the macOS menu bar tray with live status (`Running` / `Generating` / `Stopped`), Start / Stop / Restart controls, optional **Launch at Login**, and instant browser access at `http://127.0.0.1:7860`.
- **Projects & Workspaces** — Organize generations into isolated workspaces (`outputs/` for `Default`, `outputs/projects/<slug>/` for named projects) with one-click switching, creating, renaming, clearing, deleting, and moving images between projects.
- **Zero Hardcoded Models (`mflux-capabilities`)** — Auto-discovers every installed CLI, model family, variant, and honored option live from your local `mflux` checkout via `mflux-capabilities`. Controls for negative prompts, guidance, quantization (`-q`), and memory flags (`--low-ram`, `--vae-tiling`, `--small-text-encoder`, `--ssd-stream`, etc.) adapt automatically to each CLI.
- **Smart Local Cache & Per-Quantization Detection** — Scans your HuggingFace Hub cache, surfaces locally cached models at the top of the picker, and detects per-quantization availability (`4`, `6`, `8`, `bf16`, or upstream weights) to auto-select cached quantizations and avoid unexpected multi-gigabyte downloads.
- **Compare Across Downloaded Models (A/B Sweep)** — Run a single prompt sequentially across all (or a chosen subset of) your locally downloaded models with a shared seed, auto-skipping models that already ran that prompt in the active project, optional dedicated comparison workspace, and one-click **Cancel All**.
- **Single-Load Multi-Seed Batching** — Generate batches of up to 8 seeds in a single `mflux` invocation so weights load into unified memory once. Jobs run through a memory-safe single-flight queue with real-time `tqdm` step progress, live log streaming over SSE, and one-click cancellation.
- **Fast Gallery with JPEG Thumbnails** — Saves full-resolution PNGs alongside `.studio.json` sidecar metadata and auto-generated 400px JPEG thumbnails (`.thumbs/`) for instant browsing, search, exact CLI command copying, and one-click parameter remixing.

## Architecture

| Layer | Location | Responsibilities |
|---|---|---|
| **Electron Desktop Shell** | `electron/` | Native macOS window, menu bar tray with live generation status, close-to-tray background mode, Start/Stop/Restart sidecar management, native Finder folder picker, login-item integration, and graceful backend teardown on Quit. |
| **Rust Local Server Sidecar** | `src/` + `web/` | Single compiled binary (`axum` + `tokio`) managed by Electron or run standalone. Embeds the browser UI (`web/`), runs `mflux-capabilities` introspection, scans the HF cache, executes a single-flight generation queue, streams SSE updates, and serves project galleries and 400px JPEG thumbnails. |

## Quick Start (From Source)

### Prerequisites

- Apple Silicon Mac with a local [`mflux`](https://github.com/mflux-community/mflux) checkout (`.venv` configured via `uv`)
- [Rust](https://www.rust-lang.org/) (`cargo`)
- [Node.js](https://nodejs.org/) 20+ (`npm`)

### Run Locally

```bash
git clone https://github.com/cguldogan/mflux-studio.git
cd mflux-studio
npm install
npm start
```

You can also use the included helper script or npm scripts:

```bash
./start.sh              # Build release backend if needed & launch Electron app
./start.sh --background # Start directly into the macOS menu bar tray (no window)
./start.sh --headless   # Run only the standalone Rust web server (no Electron)

npm run start:bg        # Build release backend & start directly in the menu bar tray
```

## Building a macOS `.dmg`

Packaging compiles the Rust release binary and bundles it inside the Electron app at `Resources/bin/mflux-studio`:

```bash
npm run dist      # Creates dist/mflux studio-*.dmg (Apple Silicon arm64)
npm run dist:dir  # Creates unpacked dist/mac-arm64/mflux studio.app
```

## Desktop & Background Settings

Open **Settings** from the top bar or the macOS menu bar tray to configure:

- **Local `mflux` repository** — path to your local `mflux` checkout containing `.venv` (auto-detected / defaults to `../mflux` in dev)
- **Outputs folder** — root directory for PNGs, `.thumbs/`, and `.studio.json` sidecars (`./outputs` in dev, `~/Pictures/mflux-studio` in packaged `.app`)
- **Local server port** — default `7860`
- **Keep `mflux` running in menu bar when window closes** — enabled by default
- **Auto-start `mflux` server on app launch** — enabled by default
- **Launch `mflux studio` at login** — optional macOS login item

Settings are persisted in Electron's user data directory (`~/Library/Application Support/mflux-studio/settings.json`).

## Headless Rust Server Mode

Run the Rust server directly without Electron and open `http://127.0.0.1:7860` in any browser:

```bash
cargo run --release -- --mflux-dir ../mflux --port 7860
```

| Flag | Environment Variable | Default |
|---|---|---|
| `--mflux-dir` | `MFLUX_DIR` | `../mflux` |
| `--mflux-bin-dir` | `MFLUX_BIN_DIR` | `<mflux-dir>/.venv/bin` |
| `--output-dir` | `MFLUX_OUTPUT_DIR` | `./outputs` |
| `--hf-cache-dir` | `HF_HUB_CACHE` | `~/.cache/huggingface/hub` |
| `--host` | `MFLUX_STUDIO_HOST` | `127.0.0.1` |
| `--port` | `MFLUX_STUDIO_PORT` | `7860` |

## HTTP & SSE API

| Method & Path | Description |
|---|---|
| `GET /api/health` | Server status, detected `mflux` version, and active/queued job counts |
| `GET /api/capabilities` | Auto-discovered CLIs, model variants, options, and per-quantization cache status |
| `POST /api/capabilities/refresh` | Re-run `mflux-capabilities` discovery without restarting |
| `POST /api/generate` | Enqueue a generation job (returns HTTP `202` and the job record) |
| `POST /api/generate/batch` | Enqueue a multi-model comparison batch (returns HTTP `202`) |
| `GET /api/jobs` / `GET /api/jobs/{id}` | List recent jobs or inspect a specific job |
| `POST /api/jobs/{id}/cancel` | Cancel a queued or running job |
| `POST /api/jobs/cancel-all` | Cancel all running and queued jobs |
| `GET /api/events` | Server-Sent Events stream (`job_updated`, `job_progress`, `job_log`, `gallery_updated`) |
| `GET /api/projects` / `POST /api/projects` | List or create project workspaces |
| `PATCH /api/projects/{id}` / `DELETE /api/projects/{id}` | Rename or delete a project workspace |
| `DELETE /api/projects/{id}/images` | Clear all images inside a project workspace |
| `GET /api/gallery?project={id}` | List saved gallery items (supports `project`, `offset`, `limit`) |
| `DELETE /api/gallery/{id}` / `POST /api/gallery/{id}/move` | Delete an item or move it between projects |
| `GET /api/images/{project}/{filename}` | Serve full-resolution PNG output (also `/api/images/{filename}` for `default`) |
| `GET /api/thumbs/{project}/{filename}` | Serve cached 400px JPEG thumbnail (also `/api/thumbs/{filename}` for `default`) |

## Built On & Acknowledgments

`mflux studio` is an independent community desktop companion UI and background process wrapper — all MLX inference, model implementations, quantization, and CLI introspection (`mflux-capabilities`) are powered by [**`mflux-community/mflux`**](https://github.com/mflux-community/mflux).

Huge thanks to the people and projects that make this possible:

- **[`mflux-community/mflux`](https://github.com/mflux-community/mflux)** ([MIT License](https://github.com/mflux-community/mflux/blob/main/LICENSE)) — Originally created by [**Filip Strand**](https://github.com/filipstrand) and maintained by the [**`mflux-community`**](https://github.com/mflux-community) organization:
  - [**Filip Strand (`@filipstrand`)**](https://github.com/filipstrand) — Creator of `mflux`
  - [**Anthony Wu (`@anthonywu`)**](https://github.com/anthonywu) — Toolchain, CI, releases, and `mflux.web`
  - [**plz12345 (`@plz12345`)**](https://github.com/plz12345) — DevOps, Krea 2, and Boogu
  - [**Mariano Abad (`@fxd0h`)**](https://github.com/fxd0h) — ControlNets, training, Lens, and the `mflux-capabilities` option contract that drives `mflux studio`'s zero-hardcoded model discovery
  - [**Ian Scrivener (`@ianscrivener`)**](https://github.com/ianscrivener) — Hugging Face, community, CUDA, and model builds
  - And all [**`mflux` contributors and testers**](https://github.com/mflux-community/mflux/graphs/contributors)
- **Apple MLX Team** — [**MLX**](https://github.com/ml-explore/mlx) and [**mlx-examples**](https://github.com/ml-explore/mlx-examples) for native Apple Silicon machine learning
- **Upstream Model & Ecosystem Authors** — [Hugging Face Diffusers](https://github.com/huggingface/diffusers), [Transformers](https://github.com/huggingface/transformers), and the researchers and teams behind every generative image model supported by `mflux` (Black Forest Labs, Tongyi Lab, Qwen Team, Bria, Krea.ai, Ideogram, Baidu, Microsoft, ByteDance, and more — see [`mflux`'s full acknowledgements](https://github.com/mflux-community/mflux#-acknowledgements))

> **Note:** `mflux studio` is an independent companion project and is not officially affiliated with or endorsed by `mflux-community`. It does not bundle `mflux` or model weights; it runs against your own local `mflux` installation.

## License

`mflux studio` is released under the [MIT License](LICENSE).

Upstream [`mflux`](https://github.com/mflux-community/mflux) is licensed under the [MIT License](https://github.com/mflux-community/mflux/blob/main/LICENSE) (Copyright © 2026 Filip Strand). Individual model checkpoints downloaded via Hugging Face remain subject to their respective upstream model licenses.
