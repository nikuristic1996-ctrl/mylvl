// An expected migration is found by its manifest entry or reported, never skipped (tests/fixtures/peki-personal-plan-db.mjs).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { preparedMigration, QUALITY } from "./support/preparedMigration.mjs";

const FILE = "20270101000000_peki_quality_feedback.sql", entry = { version: "20270101000000", name: QUALITY.name, file: FILE };
const find = ({ migrations = [], pending = [], files = [] }) => {
  const root = mkdtempSync(join(tmpdir(), "prepared-migration-"));
  try {
    mkdirSync(join(root, "supabase/migrations"), { recursive: true });
    writeFileSync(join(root, "supabase/production-migrations.json"), JSON.stringify({ migrations, pending }));
    for (const f of files) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), ""); }
    return preparedMigration(QUALITY, root)?.slice(root.length + 1) ?? null;
  } finally { rmSync(root, { recursive: true }); }
};
const sql = "supabase/migrations/" + FILE;

test("without the other pull request there is nothing to run", () => assert.equal(find({}), null));
test("the manifest entry leads to the file, whatever its version, prepared or applied", () => {
  assert.equal(find({ pending: [entry], files: [sql, ...QUALITY.belongsTo] }), sql);
  assert.equal(find({ migrations: [entry], files: [sql] }), sql);
});
test("an expected migration that is missing, unrecorded or ambiguous is an error", () => {
  assert.throws(() => find({ pending: [entry] }), /is missing/);
  assert.throws(() => find({ pending: [entry], files: ["supabase/migrations/20261231040000_peki_quality_feedback.sql"] }), /is missing/, "an older name is no replacement");
  for (const trace of [sql, ...QUALITY.belongsTo]) assert.throws(() => find({ files: [trace] }), /has no entry/, trace);
  assert.throws(() => find({ pending: [entry, entry], files: [sql] }), /2 entries/);
  assert.throws(() => find({ pending: [entry], files: [sql, "supabase/migrations/20261231040000_peki_quality_feedback.sql"] }), /more than one file/);
});
test("the database test has no file name of that migration of its own", () => {
  const fixture = readFileSync(new URL("fixtures/peki-personal-plan-db.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(fixture, /\d{14}_peki_quality_feedback/); assert.match(fixture, /preparedMigration\(QUALITY\)/);
});
