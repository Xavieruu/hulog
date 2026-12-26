#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
# Only pass the local database URL to the server process.
DATABASE_URL=$(supabase status -o env 2>/dev/null | sed -n 's/^DB_URL="\(.*\)"/\1/p')
case "$DATABASE_URL" in *"@127.0.0.1:55322/"*) ;; *) echo "Start Hulog local Supabase first" >&2; exit 1;; esac
export DATABASE_URL SUPABASE_URL=http://127.0.0.1:55321 WEB_ORIGIN=${WEB_ORIGIN:-http://127.0.0.1:3298}
exec node --import tsx apps/api/src/server.ts
