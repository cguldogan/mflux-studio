#!/bin/zsh
# Launch mflux-studio:
#   ./start.sh              Start the Electron desktop app (with menu bar background tray)
#   ./start.sh --background Start directly into the macOS menu bar tray (no window)
#   ./start.sh --headless   Run only the standalone Rust web server without Electron
set -e
cd "${0:A:h}"

MFLUX_DIR=${MFLUX_DIR:-../mflux}
PORT=${MFLUX_STUDIO_PORT:-7860}
HOST=${MFLUX_STUDIO_HOST:-127.0.0.1}

if [[ ! -x ./target/release/mflux-studio ]]; then
  echo "Building Rust backend (release)..."
  cargo build --release
fi

if [[ "$1" == "--headless" ]]; then
  shift
  exec ./target/release/mflux-studio \
    --mflux-dir "$MFLUX_DIR" \
    --host "$HOST" \
    --port "$PORT" \
    "$@"
fi

if [[ ! -d ./node_modules/electron ]]; then
  echo "Installing Electron dependencies..."
  npm install
fi

export MFLUX_DIR
export MFLUX_STUDIO_HOST="$HOST"
export MFLUX_STUDIO_PORT="$PORT"

exec npx electron . "$@"
