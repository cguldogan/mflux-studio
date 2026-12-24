# mflux-studio

A fast, self-contained **Rust** web studio for running local [`mflux`](https://github.com/mflux-community/mflux) text-to-image generation on Apple Silicon.

## Features

- **Zero hardcoded model lists**: Auto-discovers all installed CLIs, model variants, and honored options live from your local `mflux` checkout via `mflux-capabilities`.
- **Local cache detection**: Scans your HuggingFace Hub cache and surfaces already-downloaded models at the top of the model picker.
- **Dynamic controls**: Automatically adapts negative prompt, guidance, quantization choices, and memory flags (`--low-ram`, `--vae-tiling`, `--small-text-encoder`, `--ssd-stream`, etc.) to what each CLI actually honours.
- **Live progress & logs over SSE**: Single-flight job queue (safe for unified GPU memory) with real-time `tqdm` step progress, live log streaming, and one-click cancellation.
- **Persistent gallery & remixing**: Saves images and `.studio.json` sidecar metadata to `outputs/` so you can browse history, copy exact CLI commands, or remix any past generation's settings in one click.

## Quick Start

```bash
git clone https://github.com/cguldogan/mflux-studio.git
cd mflux-studio
./start.sh
```

Then open [http://127.0.0.1:7860](http://127.0.0.1:7860).

Or run directly with `cargo`:

```bash
cargo run --release -- --mflux-dir ../mflux --port 7860
```

## Configuration

All options can be passed as CLI flags or environment variables:

| Flag | Env Var | Default |
|---|---|---|
| `--mflux-dir` | `MFLUX_DIR` | `../mflux` |
| `--mflux-bin-dir` | `MFLUX_BIN_DIR` | `<mflux-dir>/.venv/bin` |
| `--output-dir` | `MFLUX_OUTPUT_DIR` | `./outputs` |
| `--hf-cache-dir` | `HF_HUB_CACHE` | `~/.cache/huggingface/hub` |
| `--host` | `MFLUX_STUDIO_HOST` | `127.0.0.1` |
| `--port` | `MFLUX_STUDIO_PORT` | `7860` |

## API Endpoints

- `GET /api/health` — server status, detected `mflux` version, and queue counts
- `GET /api/capabilities` — auto-discovered commands, model variants, options, and local cache status
- `POST /api/capabilities/refresh` — re-run `mflux-capabilities` discovery without restarting
- `POST /api/generate` — enqueue a text-to-image generation job (returns HTTP `202` + job record)
- `GET /api/jobs` / `GET /api/jobs/{id}` — inspect active and recent jobs
- `POST /api/jobs/{id}/cancel` — cancel a queued or running job
- `GET /api/events` — Server-Sent Events stream (`job_updated`, `job_progress`, `job_log`, `gallery_updated`)
- `GET /api/gallery` / `DELETE /api/gallery/{id}` — list or delete saved outputs
- `GET /api/images/{filename}` — serve generated images
