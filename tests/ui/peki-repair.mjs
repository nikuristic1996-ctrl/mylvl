import assert from "node:assert/strict";
import { activityFromDatabaseRow } from "../../shared/domain/activity/activityRow.ts";
import { selectPekiRuns } from "../../shared/domain/peki/pekiRunEligibility.ts";
import { recommendPekiPaces } from "../../shared/domain/peki/pekiPace.ts";

const profile = { performanceDistanceKm: 5, performanceTimeMinutes: 30, performanceDate: "2026-12-23" };
const range = { from: "2026-12-01", to: "2027-01-04" };

export function checkRepairedRun(row, current) {
  assert.equal(row.validation_status, "user_confirmed");
  assert.equal(row.metadata.peki_objective, false);
  assert.equal(row.metadata.duration_seconds, 2750);
  assert.ok(row.source_key.startsWith("screenshot:") && !row.source_key.startsWith("screenshot:v2:"));
  const repaired = activityFromDatabaseRow(row, 610);
  const garmin = [10, 17, 24, 30].map(day => ({
    id: "garmin-import:" + day, type: "Running", date: "2026-12-" + day + "T10:00:00Z",
    source: "provider", validationStatus: "provider_verified", providerDetails: { dataQuality: "complete" },
    distance: 6, duration: 40, sourceKey: "garmin:" + day,
  }));
  const three = garmin.slice(0, 3);
  const matrix = [three, [...three, activityFromDatabaseRow(current)], [...three, repaired], garmin].map(rows => {
    const { used, objective } = selectPekiRuns(rows, range);
    assert.equal(used.length, rows.length);
    const pace = recommendPekiPaces(profile, rows, null, "2027-01-04T12:00:00Z");
    assert.equal(pace.recentRunCount, objective.length);
    return [objective.length, pace.status];
  });
  console.log("QA107-F01 repaired matrix", JSON.stringify(matrix));
  assert.deepEqual(matrix, [[3,"effort_fallback"], [3,"effort_fallback"], [3,"effort_fallback"], [4,"estimated"]]);
  assert.equal(selectPekiRuns([repaired], range).objective.length, 0);
}
