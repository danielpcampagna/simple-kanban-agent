#!/usr/bin/env sh
# Run opencode serve with env-based port/host/cors so Nx and the API can share config.
PORT=${OPENCODE_SERVER_PORT:-4096}
HOST=${OPENCODE_SERVER_HOSTNAME:-127.0.0.1}
if [ -n "$OPENCODE_CORS" ]; then
  exec opencode serve --port "$PORT" --hostname "$HOST" --cors "$OPENCODE_CORS"
else
  exec opencode serve --port "$PORT" --hostname "$HOST"
fi
