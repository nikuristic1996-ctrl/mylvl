// Phase 7.2d: cloud load of the browser app — explicit column lists and when ended seasons are archived.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { ACTIVITY_VIEW_COLUMNS, TRANSACTION_VIEW_COLUMNS } from "../src/services/cloudColumns.ts";
import { nextSeasonArchiveState, seasonArchiveDue } from "../src/services/seasonArchive.ts";

const ROOT = new URL("..", import.meta.url).pathname;
// Base schema (supabase/schema.sql) plus every migration, in order.
const migrations = [readFileSync(join(ROOT, "supabase/schema.sql"), "utf8"), ...readdirSync(join(ROOT, "supabase/migrations"))
  .filter((name) => name.endsWith(".sql")).sort().map((name) => readFileSync(join(ROOT, "supabase/migrations", name), "utf8"))].join("\n");

/** Column names of `table` declared by the base schema and migrations (create table + alter table … add column). */
function migrationColumns(table) {
  const columns = new Set();
  const create = new RegExp(`create table (?:if not exists )?public\\.${table}\\s*\\(([\\s\\S]*?)\\n\\);`, "gi");
  for (const match of migrations.matchAll(create)) {
    for (const line of match[1].split("\n")) {
      const name = /^\s*([a-z_][a-z0-9_]*)\s+/i.exec(line)?.[1]?.toLowerCase();
      if (name && !["constraint", "primary", "unique", "check", "foreign", "exclude"].includes(name)) columns.add(name);
    }
  }
  const alter = new RegExp(`alter table (?:if exists )?(?:only )?public\\.${table}\\b([\\s\\S]*?);`, "gi");
  for (const match of migrations.matchAll(alter)) {
    for (const added of match[1].matchAll(/add column (?:if not exists )?([a-z_][a-z0-9_]*)/gi)) columns.add(added[1].toLowerCase());
  }
  return columns;
}

/** Source columns of a PostgREST select list (`alias:column->key` reads `column`). */
const selectedColumns = (select) => select.split(",").map((spec) => spec.trim()).map((spec) => /^\w+:(\w+)->\w+$/.exec(spec)?.[1] ?? spec);

test("every column the cloud load selects exists in the schema/migrations (no select('*'), no unknown column)", () => {
  for (const [table, select] of [["activities", ACTIVITY_VIEW_COLUMNS], ["experience_transactions", TRANSACTION_VIEW_COLUMNS]]) {
    const known = migrationColumns(table);
    assert.ok(known.size > 5, `migrations declare ${table}`);
    assert.ok(!select.includes("*"), `${table}: explicit columns`);
    for (const column of selectedColumns(select)) assert.ok(known.has(column), `${table}.${column} exists in supabase/schema.sql or supabase/migrations`);
  }
});

test("the activity view needs exactly the fields activityFromDatabaseRow reads; only projected metadata fields leave the server", () => {
  const mapper = readFileSync(join(ROOT, "shared/domain/activity/activityRow.ts"), "utf8");
  const body = mapper.slice(mapper.indexOf("export function activityFromDatabaseRow"));
  const read = new Set([...body.matchAll(/item\.([a-z_]+)/g)].map((match) => match[1]).filter((name) => name !== "metadata"));
  const selected = new Set(ACTIVITY_VIEW_COLUMNS.split(",").map((spec) => spec.split(":")[0]));
  for (const field of read) assert.ok(selected.has(field), `activityFromDatabaseRow reads ${field}, so the view selects it`);
  assert.ok(ACTIVITY_VIEW_COLUMNS.split(",").includes("peki_objective:metadata->peki_objective"));
  assert.match(ACTIVITY_VIEW_COLUMNS, /(^|,)demo:metadata->demo(,|$)/, "the demo flag is read via a JSON path");
  assert.ok(!/(^|,)metadata(,|$)/.test(ACTIVITY_VIEW_COLUMNS), "the full metadata document is not loaded");
  assert.ok(!/(^|,)metadata(,|$)/.test(TRANSACTION_VIEW_COLUMNS), "EXP calculation details are not loaded");
  for (const column of ["id", "activity_id", "exp_amount", "transaction_type", "created_at"]) assert.ok(TRANSACTION_VIEW_COLUMNS.split(",").includes(column));
});

test("ended seasons are archived on the first load of a sign-in, not again until a season boundary passes", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const season = { endsAt: "2027-01-10T00:00:00Z" };
  assert.equal(seasonArchiveDue(null, 1, now), true, "first load of the page");
  const afterFirst = nextSeasonArchiveState(null, 1, { archived: true, season, scheduledSeason: null });
  assert.deepEqual(afterFirst, { generation: 1, archived: true, dueAt: season.endsAt });
  assert.equal(seasonArchiveDue(afterFirst, 1, now), false, "a refresh before the season ends does not archive");
  assert.equal(seasonArchiveDue(afterFirst, 2, now), true, "another sign-in (new scope generation) archives again");
  assert.equal(seasonArchiveDue(afterFirst, 1, new Date(season.endsAt)), true, "once the season has ended (ends_at <= now)");
  // A refresh without archiving keeps the archived flag and takes the newest boundary.
  const refreshed = nextSeasonArchiveState(afterFirst, 1, { archived: false, season: { endsAt: "2027-01-03T00:00:00Z" }, scheduledSeason: null });
  assert.deepEqual(refreshed, { generation: 1, archived: true, dueAt: "2027-01-03T00:00:00Z" });
});

test("season archive boundary: earliest known end; no season → never due again; a failed or foreign load does not count", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const both = nextSeasonArchiveState(null, 1, { archived: true, season: { endsAt: "2027-02-01T00:00:00Z" }, scheduledSeason: { endsAt: "2027-01-15T00:00:00Z" } });
  assert.equal(both.dueAt, "2027-01-15T00:00:00Z", "earliest end of current and scheduled season");
  const scheduledOnly = nextSeasonArchiveState(null, 1, { archived: true, season: null, scheduledSeason: { endsAt: "2027-03-01T00:00:00Z" } });
  assert.equal(scheduledOnly.dueAt, "2027-03-01T00:00:00Z");
  const none = nextSeasonArchiveState(null, 1, { archived: true, season: null, scheduledSeason: null });
  assert.equal(none.dueAt, null);
  assert.equal(seasonArchiveDue(none, 1, new Date("2030-01-01T00:00:00Z")), false);
  // A load that did not archive (archived: false) never marks the scope as archived.
  const notArchived = nextSeasonArchiveState(null, 1, { archived: false, season: null, scheduledSeason: null });
  assert.equal(seasonArchiveDue(notArchived, 1, now), true);
  // State of an earlier scope does not carry over.
  const foreign = nextSeasonArchiveState(both, 2, { archived: false, season: null, scheduledSeason: null });
  assert.equal(foreign.archived, false);
});

test("view rows map exactly like full rows, including the demo flag PEKI relies on", async () => {
  const { activityFromViewRow } = await import("../src/services/cloudColumns.ts");
  const { activityFromDatabaseRow } = await import("../shared/domain/activity/activityRow.ts");
  const base = { id: "a1", activity_type: "running", activity_date: "2026-12-01T07:00:00Z", duration: 30, duration_minutes: 31, distance: 5, distance_km: 5.2,
    steps: null, calories: 300, active_calories: null, repetitions: null, hold_seconds: null, notes: "n", source: "manual", source_key: "k", validation_status: "unverified" };
  for (const demo of [true, false, null, undefined]) {
    const full = activityFromDatabaseRow({ ...base, metadata: demo === undefined ? {} : { demo, exercise_validation: { frames: 900 } } }, 40);
    assert.deepEqual(activityFromViewRow({ ...base, demo }, 40), full, `demo=${demo}`);
  }
  assert.equal(activityFromViewRow({ ...base, demo: true }).demo, true);
  assert.equal(activityFromViewRow({ ...base, demo: null }).demo, false);
});

test("explicit training-only metadata survives browser, database and timeline mapping independently of the key", async () => {
  const { activityFromViewRow } = await import("../src/services/cloudColumns.ts");
  const { activityFromDatabaseRow } = await import("../shared/domain/activity/activityRow.ts");
  const { buildActivityTimeline } = await import("../shared/domain/activity/activityTimeline.ts");
  const { selectPekiRuns } = await import("../shared/domain/peki/pekiRunEligibility.ts");
  const base = { id: "manual-id", activity_type: "running", activity_date: "2026-12-31T12:20:00Z",
    duration_minutes: 45.83, distance_km: 6.1, validation_status: "user_confirmed" };
  for (const [source, source_key, flag, count] of [
    ["screenshot", "screenshot:historic", false, 0], ["screenshot", undefined, false, 0],
    ["manual", "other", false, 0], ["screenshot", "screenshot:historic", undefined, 1],
    ["screenshot", "screenshot:historic", true, 1], ["screenshot", "screenshot:v2:new", true, 0],
  ]) {
    const row = { ...base, source, source_key };
    const view = activityFromViewRow({ ...row, peki_objective: flag }, 610);
    assert.deepEqual(view, activityFromDatabaseRow({ ...row, metadata: { peki_objective: flag } }, 610));
    const { used, objective } = selectPekiRuns(buildActivityTimeline([view], []), { from: "2026-12-31", to: "2026-12-31" });
    assert.equal(used.length, 1);
    assert.equal(objective.length, count);
  }
});
