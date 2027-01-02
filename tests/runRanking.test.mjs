// Run ranking (order 83625): the answer of the database is checked before it is shown. The sums: tests/fixtures/run-ranking-assertions.sql.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../src/features/ranking/runRanking.ts", import.meta.url), "utf8");
// The module itself needs the browser session; the parser is plain TypeScript.
const { stripTypeScriptTypes } = await import("node:module");
const { parseRunRanking } = await import("data:text/javascript," + encodeURIComponent(stripTypeScriptTypes(source).replace(/^import .*$/m, "")));
const entry = { rank: 1, name: "Ada", level: 4, distanceKm: 12.5, totalExp: 1800, me: true };
const answer = (period, entries = [entry]) => ({ period, from: "2026-12-28", to: "2027-01-03", participating: true, entries });

test("a complete answer is taken over; EXP only in the global ranking", () => {
  assert.deepEqual(parseRunRanking(answer("global"), "global"), answer("global"));
  for (const period of ["week", "month"]) assert.equal(parseRunRanking(answer(period), period).entries[0].totalExp, null);
  assert.deepEqual(parseRunRanking(answer("week", []), "week").entries, []);
});
test("nothing but the agreed fields reaches the page", () => {
  const more = parseRunRanking(answer("global", [{ ...entry, email: "x@example.test", userId: "1" }]), "global").entries[0];
  assert.deepEqual(Object.keys(more).sort(), ["distanceKm", "level", "me", "name", "rank", "totalExp"]);
});
test("another period or a broken entry is an error, not a wrong ranking", () => {
  assert.throws(() => parseRunRanking(answer("week"), "month"));
  for (const value of [null, {}, { ...answer("week"), entries: null }]) assert.throws(() => parseRunRanking(value, "week"));
  for (const broken of [null, { ...entry, rank: 0 }, { ...entry, distanceKm: "5" }, { ...entry, distanceKm: -1 }, { ...entry, name: undefined }, { ...entry, level: NaN }]) {
    assert.throws(() => parseRunRanking(answer("week", [broken]), "week"));
  }
});
