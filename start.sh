#!/usr/bin/env bash
# =============================================================================
# Netdex Wiki Launcher (Supabase Cloud DB / Local Postgres / Standalone)
#
# Usage:
#   ./start.sh              # Launch app (uses DATABASE_URL from .env if set)
#   ./start.sh --tunnel     # Launch app + public https://*.trycloudflare.com URL
#   ./start.sh --standalone # Force user-space PostgreSQL 16 mode
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ -f "${ROOT_DIR}/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${ROOT_DIR}/.env"
  set +a
fi

if [[ -z "${JAVA_HOME:-}" && -d "/home/onar/.jdks/ms-17.0.20.1" ]]; then
  export JAVA_HOME="/home/onar/.jdks/ms-17.0.20.1"
  export PATH="${JAVA_HOME}/bin:${PATH}"
fi
export PATH="/home/onar/.local/bin:${PATH}"

DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-netdex}"
DB_USER="${DB_USER:-admin}"
DB_PASSWORD="${DB_PASSWORD:-p123}"

ENABLE_TUNNEL=false
FORCE_STANDALONE=false
for arg in "$@"; do
  case "${arg}" in
    --tunnel) ENABLE_TUNNEL=true ;;
    --standalone) FORCE_STANDALONE=true ;;
  esac
done

SPRING_ARGS=""
if [[ "${FORCE_STANDALONE}" == "true" ]]; then
  echo "==> Mode: User-space PostgreSQL 16 (--standalone)"
  SPRING_ARGS="-Dspring-boot.run.profiles=standalone"
elif [[ -n "${DATABASE_URL:-}" ]]; then
  echo "==> Connected to Cloud PostgreSQL via DATABASE_URL"
elif command -v psql >/dev/null 2>&1 && PGPASSWORD="${DB_PASSWORD}" psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -tAc "SELECT 1 FROM animal_species LIMIT 1;" >/dev/null 2>&1; then
  echo "==> Connected to local native PostgreSQL (${DB_HOST}:${DB_PORT}/${DB_NAME})"
else
  echo "==> No cloud DATABASE_URL or initialized local DB found; starting user-space PostgreSQL 16 (--standalone)"
  SPRING_ARGS="-Dspring-boot.run.profiles=standalone"
fi

cleanup() {
  echo ""
  echo "==> Shutting down Netdex Wiki services..."
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" "${TUNNEL_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "==> Starting Spring Boot + Spring JDBC Backend on http://localhost:${PORT:-8080} ..."
(
  cd "${ROOT_DIR}/backend"
  ./mvnw spring-boot:run ${SPRING_ARGS}
) &
BACKEND_PID=$!

echo "==> Starting React/Vite Encyclopedia Frontend on http://localhost:5173 ..."
(
  cd "${ROOT_DIR}/frontend"
  npm run dev -- --host 0.0.0.0
) &
FRONTEND_PID=$!

if [[ "${ENABLE_TUNNEL}" == "true" ]] && command -v cloudflared >/dev/null 2>&1; then
  echo "==> Opening public Cloudflare Quick Tunnel..."
  cloudflared tunnel --url http://localhost:5173 --no-autoupdate --protocol http2 &
  TUNNEL_PID=$!
fi

echo "==> Netdex Wiki running!"
echo "    Local UI    : http://localhost:5173"
echo "    Backend API : http://localhost:${PORT:-8080}/api/home"
wait
