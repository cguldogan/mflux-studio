#!/bin/zsh
set -e
cd "${0:A:h}"

MFLUX_DIR=${MFLUX_DIR:-../mflux}
PORT=${MFLUX_STUDIO_PORT:-7860}
HOST=${MFLUX_STUDIO_HOST:-127.0.0.1}

if [[ ! -x ./target/release/mflux-studio ]]; then
  echo "Building mflux-studio (release)..."
  cargo build --release
fi

exec ./target/release/mflux-studio \
  --mflux-dir "$MFLUX_DIR" \
  --host "$HOST" \
  --port "$PORT" \
  "$@"
