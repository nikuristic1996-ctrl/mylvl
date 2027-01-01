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
trap 'cd "$root"; git worktree remove --force "$copy" 2>/dev/null || rm -rf "$copy"; rm -f "$copy.log" "$copy.theirs"' EXIT
git worktree add -q --detach "$copy" "$base"
cd "$copy"
me=(-c user.name=joint-check -c user.email=joint-check@example.test -c commit.gpgsign=false)
for ref in "$@"; do
  if ! git "${me[@]}" merge -q --no-edit "$ref" > "$copy.log" 2>&1; then
    # Only the list of migrations may be resolved here.
    conflicts="$(git diff --name-only --diff-filter=U)"
    if other="$(grep -vxE 'supabase/production-migrations\.json|tests/productionMigrationMapping\.test\.mjs' <<< "$conflicts")" || [ -z "$conflicts" ]; then
      echo "Conflict with $ref: ${other:-$(cat "$copy.log")}"; exit 1
    fi
    git checkout -q --ours -- $conflicts
    # Prepared migrations of both sides, by version; the applied ones must be the same.
    git show ":3:supabase/production-migrations.json" > "$copy.theirs" 2>/dev/null || cp supabase/production-migrations.json "$copy.theirs"
    node -e '
      const fs = require("node:fs"), path = "supabase/production-migrations.json", [mine, theirs] = [path, process.argv[1]].map((file) => JSON.parse(fs.readFileSync(file)));
      if (JSON.stringify(mine.migrations) !== JSON.stringify(theirs.migrations)) throw new Error("different applied migrations");
      for (const entry of theirs.pending) if (!mine.pending.some((known) => known.file === entry.file)) mine.pending.push(entry);
      mine.pending.sort((a, b) => a.version.localeCompare(b.version));
      if (new Set(mine.pending.map((entry) => entry.version)).size !== mine.pending.length) throw new Error("the same provisional version twice");
      fs.writeFileSync(path, JSON.stringify(mine));' "$copy.theirs"
    git add -A && git "${me[@]}" commit -q --no-edit
    echo "list of migrations: prepared ones of both sides kept"
  fi
  echo "merged $ref ($(git rev-parse --short "$ref"))"
done
ln -s "$root/node_modules" node_modules
# The test of the list names the prepared migrations of its own branch; the one of this branch accepts others.
git checkout -q "$base" -- tests/productionMigrationMapping.test.mjs
node --experimental-strip-types --no-warnings --test --test-reporter=dot tests/productionMigrationMapping.test.mjs tests/nativePhase3.test.mjs
# SQL these pull requests bring along without a place in the list yet.
mapfile -t extra < <(git diff --name-only --diff-filter=A "$base" -- 'supabase/proposals/*.sql')
echo "additional SQL: ${extra[*]:-none}"
deno check supabase/functions/*/index.ts
bash tests/native/load-schema.sh "$database" "${extra[@]}"
bash tests/native/run-stack-checks.sh "$stack"
echo "joint check passed: this branch + $*"
