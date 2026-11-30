#!/usr/bin/env bash
# Stops what start.sh started.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
for f in "$ROOT"/.logs/*.pid; do
  [ -f "$f" ] || continue
  pid=$(cat "$f"); pkill -P "$pid" 2>/dev/null; kill "$pid" 2>/dev/null; rm -f "$f"
done
for p in 3001 8081; do lsof -ti tcp:$p -sTCP:LISTEN | xargs kill 2>/dev/null; done
echo "Stopped."
