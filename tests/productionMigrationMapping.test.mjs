// Phase 7.2d: every repository migration is accounted for in the recorded production history, so an
// already-applied migration is never mistaken for a pending one (and applied twice). "migrations" lists only what has
// really been applied in production (with approval); a prepared file with a fixed version is listed under "pending".
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { releaseSql } from "./tools/peki-release-migration-sql.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const record = JSON.parse(readFileSync(join(ROOT, "supabase/production-migrations.json"), "utf8"));
const files = readdirSync(join(ROOT, "supabase/migrations")).filter((name) => name.endsWith(".sql")).sort();

test("production migration record is complete, ordered and points at existing files", () => {
  assert.equal(record.migrations.length, 25);
  const versions = record.migrations.map((m) => m.version);
  assert.deepEqual(versions, [...versions].sort(), "production versions ascending");
  assert.equal(new Set(versions).size, versions.length);
  assert.deepEqual([...record.migrations, ...record.pending].map((m) => m.file), files, "same files, same order as the repository");
});

test("the pending health migration has a fixed version after the latest applied one and is never applied by the repository", () => {
  const version = "20261227210000", name = "peki_health_events";
  assert.deepEqual(record.pending, [{ version, name, file: `${version}_${name}.sql` }]);
  assert.ok(version > record.migrations.at(-1).version);
  assert.ok(!record.migrations.some((m) => m.name.includes("peki_health")), "not recorded as applied");
  const file = readFileSync(join(ROOT, "supabase/migrations", record.pending[0].file), "utf8");
  // The release SQL carries exactly this file, its history row and the expected predecessor in one transaction.
  const sql = releaseSql(version);
  assert.ok(sql.startsWith("begin;\n") && sql.endsWith("commit;\n"));
  assert.equal(sql.split(file.trimEnd()).length, 3, "the file as statement and as history content");
  assert.match(sql, /latest is distinct from '20261220184835'/);
  assert.throws(() => releaseSql("20261220184835"), /not a pending migration/, "an applied migration cannot be released again");
  assert.doesNotMatch(file.replace(/--.*$/gm, ""), /^\s*(begin|commit|rollback)\s*;/im, "no transaction control inside the file");
  // Nothing in CI, build or deployment pushes migrations to a linked project.
  const automation = [...readdirSync(join(ROOT, ".github/workflows")).map((item) => ".github/workflows/" + item), "package.json", "vercel.json"];
  for (const path of automation) assert.doesNotMatch(readFileSync(join(ROOT, path), "utf8"), /supabase\s+(db\s+push|migration\s+(up|repair)|link)|peki-release-migration-sql/, path);
});

test("the PEKI MP409 hotfix file carries its production version and is marked as applied", () => {
  const hotfix = record.migrations.find((m) => m.version === "20261213205420");
  assert.deepEqual(hotfix, { version: "20261213205420", name: "peki_save_conflict_not_retryable", file: "20261213205420_peki_save_conflict_not_retryable.sql" });
  const sql = readFileSync(join(ROOT, "supabase/migrations", hotfix.file), "utf8");
  assert.match(sql.split("\n")[0], /APPLIED TO PRODUCTION on 2026-12-13 as migration version 20261213205420/);
});

test("the Phase 9.4d migrations are exact copies of the approved proposals with their production versions", () => {
  for (const [version, name] of [["20261215205010", "exp_award_maintenance_9_4c8"], ["20261215205804", "garmin_exp_awards_9_4c2"]]) {
    const entry = record.migrations.find((m) => m.version === version);
    assert.deepEqual(entry, { version, name, file: `${version}_${name}.sql` });
    const [header, ...rest] = readFileSync(join(ROOT, "supabase/migrations", entry.file), "utf8").split("\n");
    assert.match(header, new RegExp(`^-- APPLIED TO PRODUCTION on 2026-12-15 as migration version ${version} `));
    assert.equal(rest.join("\n"), readFileSync(join(ROOT, "supabase/proposals", `${name}.sql`), "utf8"));
  }
});

test("the Phase 9.5d.7a scientific server migration is an exact copy of the approved proposal (R5)", () => {
  const version = "20261220184835";
  const name = "peki_scientific_server_9_5d5";
  const entry = record.migrations.find((m) => m.version === version);
  assert.deepEqual(entry, { version, name, file: `${version}_${name}.sql` });
  assert.equal(record.migrations.at(-1), entry, "latest production migration");
  const [header, ...rest] = readFileSync(join(ROOT, "supabase/migrations", entry.file), "utf8").split("\n");
  assert.match(header, new RegExp(`^-- APPLIED TO PRODUCTION on 2026-12-20 as migration version ${version} `));
  assert.equal(rest.join("\n"), readFileSync(join(ROOT, "supabase/proposals", `${name}.sql`), "utf8"));
});

test("the RLS initplan proposal is not a migration and only rewrites the 7 advisor policies", () => {
  const proposal = readFileSync(join(ROOT, "supabase/proposals/rls_auth_uid_initplan.sql"), "utf8");
  assert.match(proposal, /^-- PROPOSAL ONLY \(Phase 7\.2d\) – NOT A MIGRATION, NOT APPLIED\./);
  assert.ok(!files.some((name) => name.includes("initplan")), "not in supabase/migrations");
  const statements = proposal.replace(/--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean);
  assert.equal(statements.length, 7);
  for (const statement of statements) {
    assert.match(statement, /^alter policy [a-z_]+_own on public\.[a-z_]+\s/);
    assert.doesNotMatch(statement, /(?<!select )auth\.uid\(\)/, "every auth.uid() is wrapped in a select");
  }
  assert.deepEqual(statements.map((statement) => statement.split(/\s+/)[2]).sort(), [
    "garmin_activity_imports_select_own", "garmin_sync_state_select_own", "peki_activity_links_select_own",
    "peki_adaptation_events_select_own", "peki_coach_state_insert_own", "peki_coach_state_select_own", "peki_coach_state_update_own"]);
});
