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
# main before the lock: the same four functions without a guard, for the rollback and half-finished deployments.
unguarded=9abcefcdb9d8e506eb7fd3936414a027e2a92cb2
logs="$(mktemp -d)"; before="$(mktemp -d)"; older="$(mktemp -d)"; pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true; rm -rf "$logs" "$before" "$older"' EXIT
git cat-file -e "$unguarded^{commit}" 2>/dev/null || git fetch -q --depth=1 origin "$unguarded"
git archive "$unguarded" supabase/functions shared/domain package.json | tar -x -C "$before"
ln -s "$(realpath node_modules)" "$before/node_modules"
if grep -rq previewGuarded "$before"/supabase/functions/*/index.ts; then echo "Expected functions without a guard."; exit 1; fi
# The same award-activity with the guard of this checkout: protected, but with the booking code from before pull request 107.
cp -r supabase "$older/"; cp -r "$before/shared" "$before/package.json" "$older/"; ln -s "$(realpath node_modules)" "$older/node_modules"
node - "$before/supabase/functions/award-activity/index.ts" "$older/supabase/functions/award-activity/index.ts" <<'GUARD'
const fs = require("node:fs"), [from, to] = process.argv.slice(2);
let text = fs.readFileSync(from, "utf8");
const change = (old, next) => { if (text.split(old).length !== 2) throw new Error(old); text = text.replace(old, () => next); };
change("Deno.serve(async", 'Deno.serve(previewGuarded("award-activity", async');
change("serviceRoleKey, {\n    auth: { persistSession: false, autoRefreshToken: false },\n  });", "serviceRoleKey, withGuardHeader({\n    auth: { persistSession: false, autoRefreshToken: false },\n  }));");
text = 'import { previewGuarded } from "../_shared/previewGuard.ts";\nimport { withGuardHeader } from "../_shared/previewLock.ts";\n' + text.replace(/\}\);\s*$/, "}));\n");
fs.writeFileSync(to, text);
GUARD
serve() { # <function> <port> [VARIABLE=value …]
  (cd "${SOURCE:-.}" && exec env "${@:3}" DENO_SERVE_ADDRESS="tcp:127.0.0.1:$2" deno run --allow-env --allow-net "supabase/functions/$1/index.ts") > "$logs/$1-$2.log" 2>&1 &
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
SOURCE="$before" serve award-activity 8011
SOURCE="$before" serve garmin-personal 8012 GARMIN_EXP_AWARDS_ENABLED=true GARMIN_OWNER_USER_ID=c0000000-0000-4000-8000-000000000002
SOURCE="$before" serve peki-adaptive 8013 PEKI_AUTO_APPLY_ENABLED=true
SOURCE="$before" serve peki-scientific 8014
SOURCE="$older" serve award-activity 8021
export OLDER_BOOKING_PORT=8021 OLDER_BOOKING_SOURCE="$older" UNGUARDED_SOURCE="$before"
export UNGUARDED_PORTS='{"award-activity":8011,"garmin-personal":8012,"peki-adaptive":8013,"peki-scientific":8014}'
[ "$(psql "$DATABASE_URL" -XqAt -c 'select open from public.native_preview_control')" = f ] || { echo "The preview must start closed."; exit 1; }
psql "$DATABASE_URL" -Xq -o /dev/null -v ON_ERROR_STOP=1 -c 'select public.native_preview_open()'
export DELETE_FUNCTION_URL=http://127.0.0.1:8000/ FUNCTION_PORTS='{"award-activity":8001,"garmin-personal":8002,"peki-adaptive":8003,"peki-scientific":8004}' OFFLINE_FUNCTION_URL=http://127.0.0.1:8005/
checks() { node --experimental-strip-types --no-warnings --test --test-concurrency=1 "$@"; }
# The rollback closes the preview, so it comes last.
failed=0
checks "${@:2}" tests/native/supabaseStack.check.mjs tests/native/previewLock.check.mjs || failed=1
checks "${@:2}" tests/native/previewRollback.check.mjs || failed=1
if [ $failed = 1 ]; then tail -n 15 "$logs"/*.log; exit 1; fi
