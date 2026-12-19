#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55321 NEXT_PUBLIC_HULOG_API=http://127.0.0.1:55330
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$(supabase status -o env 2>/dev/null|sed -n 's/^PUBLISHABLE_KEY="\(.*\)"/\1/p')
test -n "$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
cd apps/web
node_modules/.bin/next build
exec node_modules/.bin/next start -H 127.0.0.1 -p 3298
