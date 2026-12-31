#!/usr/bin/env bash
# Loads the complete MYLVL schema (schema.sql + every production migration) into a DISPOSABLE local database.
# Usage: load-schema.sh <connection url on 127.0.0.1> [more SQL files, applied last]; the roles and the schema "auth" must exist.
set -euo pipefail
case "$1" in postgresql://*@127.0.0.1:*) ;; *) echo "Only a local, disposable database."; exit 1 ;; esac
cd "$(dirname "$0")/../.."
run() { psql "$1" -q -v ON_ERROR_STOP=1 -o /dev/null "${@:2}"; }
export PGOPTIONS="--client-min-messages=warning"
run "$1" -c 'create function public.rls_auto_enable() returns event_trigger language plpgsql as $fixture$ begin end; $fixture$' -f supabase/schema.sql
while read -r name file; do
  # This migration is only allowed while EXP are frozen, exactly as in production.
  if [ "$name" = garmin_exp_awards_9_4c2 ]; then run "$1" -f tests/fixtures/exp-maintenance-freeze-for-migration.sql; fi
  run "$1" -f "supabase/migrations/$file"
done < <(node -p "require('./supabase/production-migrations.json').migrations.map((m) => m.name + ' ' + m.file).join('\n')")
run "$1" -f tests/fixtures/exp-maintenance-release.sql
run "$1" -f supabase/proposals/native_account_deletion.sql -f supabase/proposals/native_preview_readonly.sql
for file in "${@:2}"; do run "$1" -f "$file"; done
