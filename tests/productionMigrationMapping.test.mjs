// Phase 7.2d: every repository migration is accounted for in the recorded production history, so an
// already-applied migration is never mistaken for a pending one (and applied twice). "migrations" lists only what has
// really been applied in production (with approval); a prepared file with a provisional version is listed under "pending".
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const ROOT = new URL("..", import.meta.url).pathname;
const record = JSON.parse(readFileSync(join(ROOT, "supabase/production-migrations.json"), "utf8"));
const files = readdirSync(join(ROOT, "supabase/migrations")).filter((name) => name.endsWith(".sql")).sort();

test("production migration record is complete, ordered and points at existing files", () => {
  assert.equal(record.migrations.length, 31);
  const versions = record.migrations.map((m) => m.version);
  assert.deepEqual(versions, [...versions].sort(), "production versions ascending");
  assert.equal(new Set(versions).size, versions.length);
  assert.deepEqual([...record.migrations, ...record.pending].map((m) => m.file), files, "same files, same order as the repository");
});

test("the health migration is recorded as applied, with exactly the applied SQL", () => {
  assert.deepEqual(record.migrations.at(-6), { version: "20261228161929", name: "peki_health_events", file: "20261228161929_peki_health_events.sql" });
  // Checksum of the file applied on 2026-12-28; the statement stored in the production history has the same bytes.
  const file = readFileSync(join(ROOT, "supabase/migrations", record.migrations.at(-6).file));
  assert.equal(createHash("sha256").update(file).digest("hex"), "08d1f8a99cf281bf3d90fcd19f44b75f9187e9ce65671910628e1bf7be4aba1a");
  assert.doesNotMatch(file.toString("utf8").replace(/--.*$/gm, ""), /^\s*(begin|commit|rollback)\s*;/im, "no transaction control inside the file");
});

test("the migrations of PR 106 and PR 101 are recorded as applied, with exactly the applied SQL", () => {
  // Checksums and lengths of the statements stored in the production history on 2027-01-01; the files have the same bytes.
  const applied = [
    ["20270101205005", "peki_personal_plan", "7fa279ffac4caeef3c4470cb9b0ef30282fa22e0579ff7403de09ce35771cb10", 20524],
    ["20270101212848", "peki_quality_feedback", "27a1b49991200e92320e9a7e144e5838c9ddb021e3660d5d13a15eb5d84158c7", 7905],
  ];
  assert.deepEqual(record.migrations.slice(-3, -1), applied.map(([version, name]) => ({ version, name, file: `${version}_${name}.sql` })));
  for (const [version, name, hash, bytes] of applied) {
    const file = readFileSync(join(ROOT, "supabase/migrations", `${version}_${name}.sql`));
    assert.equal(file.length, bytes);
    assert.equal(createHash("sha256").update(file).digest("hex"), hash);
  }
  // Nothing is prepared and waiting.
  assert.ok(record.pending.every((m) => !/^peki_/.test(m.name)), "neither of the two is offered for a second run");
  const code = readFileSync(join(ROOT, "supabase/migrations", record.migrations.at(-2).file), "utf8").replace(/--.*$/gm, "");
  assert.doesNotMatch(code, /^\s*(begin|commit|rollback)\s*;/im, "no transaction control inside the file");
  assert.doesNotMatch(code, /\b(insert into|update public|delete from|truncate|drop|grant|create policy|create table)\b/i, "no data, no table, no additional right");
});

test("the EXP/OCR migration of PR 100 is recorded as applied, with exactly the applied SQL", () => {
  assert.deepEqual(record.migrations.at(-5), { version: "20261231160715", name: "qa_exp_ocr_p1", file: "20261231160715_qa_exp_ocr_p1.sql" });
  // Checksum of the statement stored in the production history on 2026-12-31 (18684 bytes); the file has the same bytes.
  const file = readFileSync(join(ROOT, "supabase/migrations", record.migrations.at(-5).file));
  assert.equal(createHash("sha256").update(file).digest("hex"), "d79fb76cd72c620016677bc804b05f5baa21ed4317c6d011f73a9f6ca99bc649");
});

test("the screenshot migration of PR 107 is recorded as applied, with exactly the applied and reviewed SQL", () => {
  const entry = record.migrations.at(-4);
  assert.deepEqual(entry, { version: "20270101162622", name: "exp_live_screenshot", file: "20270101162622_exp_live_screenshot.sql" });
  // Checksum of the statement stored in the production history on 2027-01-01 (10977 bytes); the file has the same bytes.
  const sql = readFileSync(join(ROOT, "supabase/migrations", entry.file), "utf8");
  assert.equal(createHash("sha256").update(sql).digest("hex"), "e3ca377d73ca5b4f2cdfea356fcb39300fcfc0df799fcf4c3a5b3beeed16ffc9");
  const draft = readFileSync(join(ROOT, "supabase/proposals/exp_live_screenshot.sql"), "utf8");
  assert.equal(createHash("sha256").update(draft).digest("hex"), "c7265609cd05ce9b62a39e9147c548f98c3e46090d660986a5dee253bb66c360");
  assert.equal(sql, draft.replace(/^begin;\n/m, "").replace(/commit;\n$/, ""));
  assert.doesNotMatch(sql, /^\s*(begin|commit|rollback)\s*;/im);
});

test("nothing in the repository applies migrations to production", () => {
  // Nothing in CI, build or deployment pushes migrations to a linked project.
  const automation = [...readdirSync(join(ROOT, ".github/workflows")).map((item) => ".github/workflows/" + item), "package.json", "vercel.json"];
  for (const path of automation) assert.doesNotMatch(readFileSync(join(ROOT, path), "utf8"), /supabase\s+(db\s+push|migration\s+(up|repair)|link)/, path);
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
  assert.equal(record.migrations.at(-7), entry, "directly before the health migration");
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

test("the screenshot bundle of PR 113 is recorded as applied, with exactly the applied SQL", () => {
  const entry = record.migrations.at(-1);
  assert.deepEqual(entry, { version: "20270102145526", name: "screenshot_bundle", file: "20270102145526_screenshot_bundle.sql" });
  assert.ok(record.pending.every((m) => m.name !== entry.name), "not offered for a second run");
  // Checksum of the statement stored in the production history on 2027-01-02 (2454 bytes); the file has the same bytes.
  const sql = readFileSync(join(ROOT, "supabase/migrations", entry.file), "utf8");
  assert.equal(createHash("sha256").update(sql).digest("hex"), "c4280863afe35ad91007fe93677a1b673efda573effd1c66ca14d1e3c57cd261");
  assert.doesNotMatch(sql, /^\s*(begin|commit|rollback)\s*;/im, "no transaction control inside the file");
  assert.doesNotMatch(sql, /\b(drop|truncate|create table|alter table|delete from|create policy)\b/i);
});

test("the run ranking is prepared, not applied, and only adds the consent and two reading functions", () => {
  const entry = record.pending.find((m) => m.name === "run_ranking");
  assert.ok(entry && record.migrations.every((m) => m.name !== entry.name && m.version < entry.version));
  const sql = readFileSync(join(ROOT, "supabase/migrations", entry.file), "utf8");
  assert.match(sql.split("\n")[0], /^-- PREPARED – NOT APPLIED TO PRODUCTION\./);
  const code = sql.replace(/--.*$/gm, "");
  assert.doesNotMatch(code, /^\s*(begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(code, /\b(insert into|delete from|truncate|drop|create table|create policy|alter policy|create trigger|update public)\b/i, "no data and no protection is changed");
  assert.deepEqual(code.match(/^grant .*$/gm), ["grant update (ranking_visible) on public.profiles to authenticated;", "grant execute on function public.run_ranking(text) to authenticated;"]);
});
