// Prints the SQL that applies ONE prepared migration together with its history row under the version fixed in the
// repository (supabase/production-migrations.json, "pending"). It connects to nothing and applies nothing.
//   node tests/tools/peki-release-migration-sql.mjs 20261227210000
// Why: the Supabase MCP tool `apply_migration` stamps its own time as the version, and `supabase db push` is forbidden here.
// Everything runs in one transaction: the guard, the unchanged file and the history row take effect together or not at all.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = new URL("../..", import.meta.url).pathname;
export function releaseSql(version, root = ROOT) {
  const record = JSON.parse(readFileSync(join(root, "supabase/production-migrations.json"), "utf8"));
  const entry = (record.pending ?? []).find((item) => item.version === version);
  if (!entry) throw new Error(`${version} is not a pending migration`);
  const body = readFileSync(join(root, "supabase/migrations", entry.file), "utf8");
  if (body.includes("$release$")) throw new Error("the migration must not contain the quote tag $release$");
  const latest = record.migrations.at(-1).version;
  return `begin;
set local lock_timeout = '5s';
do $guard$
declare latest text := (select max(version) from supabase_migrations.schema_migrations);
begin
  if latest is distinct from '${latest}' then raise exception 'migration ${version} refused: latest applied version is %, expected ${latest}', latest; end if;
end
$guard$;
${body.trimEnd()}
insert into supabase_migrations.schema_migrations (version, name, statements) values ('${entry.version}', '${entry.name}', array[$release$${body}$release$]);
commit;
`;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) process.stdout.write(releaseSql(process.argv[2]));
