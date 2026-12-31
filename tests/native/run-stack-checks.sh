#!/usr/bin/env bash
# Runs the real Edge Functions of this checkout and the checks in tests/native against a DISPOSABLE local Supabase whose
# schema was loaded with load-schema.sh. Synthetic accounts, dummy or missing provider keys, nothing leaves the machine.
# Usage: run-stack-checks.sh <file with the output of "supabase status -o env">
set -euo pipefail
set -a; . "$1"; set +a
cd "$(dirname "$0")/../.."
case "$API_URL" in http://127.0.0.1:*) ;; *) echo "Only a local, disposable Supabase."; exit 1 ;; esac
export SUPABASE_URL="$API_URL" SUPABASE_ANON_KEY="$ANON_KEY" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY"
export DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:55432/postgres}" MAIL_URL="${MAIL_URL:-http://127.0.0.1:54324}"
# The owner account of the Garmin function is created by the check itself with this id.
export GARMIN_OWNER_USER_ID=c0000000-0000-4000-8000-000000000001
unset GARMIN_PERSONAL_API_KEY
logs="$(mktemp -d)"; pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true; rm -rf "$logs"' EXIT
serve() { # <function> <port> [VARIABLE=value …]
  env "${@:3}" DENO_SERVE_ADDRESS="tcp:127.0.0.1:$2" deno run --allow-env --allow-net "supabase/functions/$1/index.ts" > "$logs/$1-$2.log" 2>&1 &
  pids+=($!)
  curl --silent --retry 60 --retry-connrefused --retry-delay 1 -o /dev/null -X OPTIONS -H 'Origin: http://localhost:5173' "http://127.0.0.1:$2/" \
    || { cat "$logs/$1-$2.log"; exit 1; }
}
serve delete-account 8000 ACCOUNT_DELETION_ENABLED=true
serve award-activity 8001
serve garmin-personal 8002 GARMIN_EXP_AWARDS_ENABLED=true
serve peki-adaptive 8003 PEKI_AUTO_APPLY_ENABLED=true
serve peki-scientific 8004
serve award-activity 8005 SUPABASE_URL=http://127.0.0.1:9 # its database never answers
export DELETE_FUNCTION_URL=http://127.0.0.1:8000/ FUNCTION_PORTS='{"award-activity":8001,"garmin-personal":8002,"peki-adaptive":8003,"peki-scientific":8004}' OFFLINE_FUNCTION_URL=http://127.0.0.1:8005/
node --experimental-strip-types --no-warnings --test --test-concurrency=1 "${@:2}" tests/native/supabaseStack.check.mjs tests/native/previewLock.check.mjs \
  || { tail -n 15 "$logs"/*.log; exit 1; }
