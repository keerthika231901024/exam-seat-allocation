#!/usr/bin/env bash
# Start command on Render. The free plan's disk is wiped on every restart, so the
# saved database copy is first downloaded from the private GitHub backup repository
# (BACKUP_GITHUB_REPO / BACKUP_GITHUB_TOKEN), then the administrator login is
# (re-)created from the ADMIN_EMAIL / ADMIN_PASSWORD environment variables.
set -euo pipefail
cd "$(dirname "$0")/../backend"

# Render provides the public https URL of the service.
export APP_URL="${APP_URL:-${RENDER_EXTERNAL_URL:-}}"

node scripts/restore-db.js

if [[ -n "${ADMIN_EMAIL:-}" && -n "${ADMIN_PASSWORD:-}" ]]; then
  node scripts/create-admin.js --email "$ADMIN_EMAIL" --name "${ADMIN_NAME:-Administrator}"
else
  echo "[start] ADMIN_EMAIL / ADMIN_PASSWORD not set: no administrator login was created." >&2
fi

exec node src/server.js
