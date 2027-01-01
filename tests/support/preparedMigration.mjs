// The prepared migration of another pull request, found by its entry in supabase/production-migrations.json. The file name
// carries a provisional version and changes, the name does not. Three answers: not part of this checkout (null), found
// (path), or expected and not usable (error) – an expected migration is never skipped.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

/** Files that exist only together with the migration: each of them makes the migration mandatory. */
export const QUALITY = { name: "peki_quality_feedback", belongsTo: ["tests/fixtures/peki-quality-migration-guard.mjs", "tests/fixtures/peki-quality-feedback-assertions.sql"] };

export function preparedMigration({ name, belongsTo }, root = fileURLToPath(new URL("../..", import.meta.url))) {
  const record = JSON.parse(readFileSync(join(root, "supabase/production-migrations.json"), "utf8"));
  const entries = [...record.migrations, ...record.pending].filter((m) => m.name === name);
  const files = readdirSync(join(root, "supabase/migrations")).filter((f) => f.endsWith(`_${name}.sql`));
  const traces = [...files.map((f) => "supabase/migrations/" + f), ...belongsTo.filter((f) => existsSync(join(root, f)))];
  if (!entries.length) {
    if (traces.length) throw new Error(`${name} is expected (${traces.join(", ")}) but has no entry in supabase/production-migrations.json`);
    return null;
  }
  if (entries.length > 1) throw new Error(`${name} has ${entries.length} entries in supabase/production-migrations.json`);
  const path = join(root, "supabase/migrations", entries[0].file);
  if (!existsSync(path)) throw new Error(`${name} is expected by supabase/production-migrations.json but supabase/migrations/${entries[0].file} is missing`);
  if (files.length !== 1) throw new Error(`${name} has more than one file: ${files.join(", ")}`);
  return path;
}
