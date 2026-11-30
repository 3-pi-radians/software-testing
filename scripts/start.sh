#!/usr/bin/env bash
# Starts MediConnect locally: MySQL database, patient service (:8081), frontend (:3001).
# Requires Node 20+ and a running MySQL 8+. Override DB_* variables as needed.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOGS="$ROOT/.logs"; mkdir -p "$LOGS"

export DB_HOST="${DB_HOST:-127.0.0.1}" DB_PORT="${DB_PORT:-3306}" DB_USER="${DB_USER:-root}"
export DB_PASSWORD="${DB_PASSWORD:-}" DB_NAME="${DB_NAME:-patientdb}"
export JWT_SECRET="${JWT_SECRET:-mediconnect-dev-secret-change-me}"
export ADMIN_EMAIL="${ADMIN_EMAIL:-admin@mediconnect.local}" ADMIN_PASSWORD="${ADMIN_PASSWORD:-Admin@1234}"
export PATIENT_SERVICE_URL="${PATIENT_SERVICE_URL:-http://127.0.0.1:8081}"

echo "• Creating database"
MYSQL_PWD="$DB_PASSWORD" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" < "$ROOT/db/init.sql"

wait_for() { # url label
  for _ in $(seq 1 90); do curl -sf -o /dev/null "$1" && { echo "  $2 is up"; return 0; }; sleep 1; done
  echo "  $2 did not start — see $LOGS"; exit 1
}

echo "• Starting patient service on :8081"
( cd "$ROOT/patient-service" && [ -d node_modules ] || npm install --silent )
( cd "$ROOT/patient-service" && PORT=8081 nohup npx tsx src/index.ts > "$LOGS/patient-service.log" 2>&1 & echo $! > "$LOGS/patient-service.pid" )
wait_for "http://127.0.0.1:8081/actuator/health" "patient service"

echo "• Building and starting frontend on :3001"
cd "$ROOT/frontend"
[ -d node_modules ] || npm install --silent
npx next build > "$LOGS/frontend-build.log" 2>&1
nohup npx next start -p 3001 > "$LOGS/frontend.log" 2>&1 & echo $! > "$LOGS/frontend.pid"
wait_for "http://localhost:3001/login" "frontend"
echo "Ready: http://localhost:3001  (admin: $ADMIN_EMAIL / $ADMIN_PASSWORD)"
