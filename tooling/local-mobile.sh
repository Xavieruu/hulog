#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
key=$(supabase status -o env 2>/dev/null|sed -n 's/^PUBLISHABLE_KEY="\(.*\)"/\1/p')
test -n "$key"
adb reverse tcp:55321 tcp:55321
adb reverse tcp:55330 tcp:55330
cd apps/mobile
exec flutter run --debug --dart-define=SUPABASE_URL=http://127.0.0.1:55321 --dart-define=HULOG_API=http://127.0.0.1:55330 --dart-define=SUPABASE_PUBLISHABLE_KEY="$key"
