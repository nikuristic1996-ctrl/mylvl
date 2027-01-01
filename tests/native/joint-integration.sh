#!/usr/bin/env bash
# The write lock together with other open pull requests, before any of them is merged. Works in a throw-away copy and a
# DISPOSABLE local Supabase; no branch of this repository or of the pull requests is changed.
# Usage: joint-integration.sh <empty database url on 127.0.0.1> <stack.env> <ref> [<ref> …]    (refs already fetched)
# Example: git fetch origin pull/106/head:refs/tmp/pr106 pull/107/head:refs/tmp/pr107
#          joint-integration.sh postgresql://postgres:postgres@127.0.0.1:55432/postgres stack.env refs/tmp/pr106 refs/tmp/pr107
set -euo pipefail
database="$1" stack="$(realpath "$2")"; shift 2
cd "$(dirname "$0")/../.."
root="$PWD" base="$(git rev-parse HEAD)" copy="$(mktemp -d)"
trap 'cd "$root"; git worktree remove --force "$copy" 2>/dev/null || rm -rf "$copy"; rm -f "$copy.log"' EXIT
git worktree add -q --detach "$copy" "$base"
cd "$copy"
me=(-c user.name=joint-check -c user.email=joint-check@example.test -c commit.gpgsign=false)
for ref in "$@"; do
  if ! git "${me[@]}" merge -q --no-edit "$ref" > "$copy.log" 2>&1; then
    # Only the list of applied migrations may be resolved here (the state of this branch); the SQL itself is found below.
    conflicts="$(git diff --name-only --diff-filter=U)"
    if other="$(grep -vxE 'supabase/production-migrations\.json|tests/productionMigrationMapping\.test\.mjs' <<< "$conflicts")" || [ -z "$conflicts" ]; then
      echo "Conflict with $ref: ${other:-$(cat "$copy.log")}"; exit 1
    fi
    git checkout -q --ours -- $conflicts && git add -- $conflicts && git "${me[@]}" commit -q --no-edit
    echo "list of applied migrations: conflict, state of this branch kept"
  fi
  echo "merged $ref ($(git rev-parse --short "$ref"))"
done
ln -s "$root/node_modules" node_modules
# SQL these pull requests bring along and that is not recorded as applied in production.
mapfile -t extra < <(git diff --name-only --diff-filter=A "$base" -- 'supabase/migrations/*.sql' 'supabase/proposals/*.sql')
mapfile -t extra < <(for file in "${extra[@]}"; do grep -q "\"$(basename "$file")\"" <(node -p "JSON.stringify(require('./supabase/production-migrations.json').migrations)") || echo "$file"; done)
echo "additional SQL: ${extra[*]:-none}"
deno check supabase/functions/*/index.ts
bash tests/native/load-schema.sh "$database" "${extra[@]}"
bash tests/native/run-stack-checks.sh "$stack"
echo "joint check passed: this branch + $*"
