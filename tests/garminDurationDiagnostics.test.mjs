import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  diagnoseGarminActivitySearch,
  isGarminDurationDiagnosticsEnabled,
  summarizeGarminDurationFields,
} from "../supabase/functions/_shared/garminDurationDiagnostics.ts";
import { normalizeGarminActivity, unwrapGarminActivityList } from "../supabase/functions/_shared/garmin.ts";
import { classifyGarminFailure } from "../supabase/functions/_shared/garminDiagnostics.ts";

const activity = (id, extra = {}) => ({
  activityId: id,
  activityTypeDTO: { typeKey: "running" },
  startTimeGMT: "2026-12-01T09:00:00Z",
  distance: 10000,
  ...extra,
});

test("summarizes only duration field shapes at root and nested levels", () => {
  const output = summarizeGarminDurationFields({
    activityId: "987654321", activityName: "PRIVATE_RUN_NAME",
    duration: 3630.5, durationInSeconds: "3630", elapsedDuration: -1,
    summaryDTO: { duration: "3630.25", movingDuration: 3599 },
    other: { timings: { elapsedDurationInSeconds: 3590.5 } },
  });
  assert.deepEqual(output.map(({ path, valueType, numericShape, stringShape, unit }) => ({ path, valueType, numericShape, stringShape, unit })), [
    { path: "root.duration", valueType: "number", numericShape: "positive_fraction", stringShape: undefined, unit: "not_inferred" },
    { path: "root.durationInSeconds", valueType: "string", numericShape: undefined, stringShape: "numeric_integer", unit: "not_inferred" },
    { path: "root.elapsedDuration", valueType: "number", numericShape: "negative", stringShape: undefined, unit: "not_inferred" },
    { path: "nested_depth_1.duration", valueType: "string", numericShape: undefined, stringShape: "numeric_fraction", unit: "not_inferred" },
    { path: "nested_depth_1.movingDuration", valueType: "number", numericShape: "positive_integer", stringShape: undefined, unit: "not_inferred" },
    { path: "nested_depth_3.elapsedDurationInSeconds", valueType: "number", numericShape: "positive_fraction", stringShape: undefined, unit: "not_inferred" },
  ]);
  const serialized = JSON.stringify(output);
  for (const privateValue of ["987654321", "PRIVATE_RUN_NAME", "3630.5", "3630.25", "3599", "3590.5", "-1"]) {
    assert.equal(serialized.includes(privateValue), false, `exposed ${privateValue}`);
  }
  assert.equal(serialized.includes("not_inferred"), true);
});

test("selects only the imported activity from a multi-activity search window", async () => {
  const calls = [];
  const result = await diagnoseGarminActivitySearch({
    enabled: true, authenticatedUserId: "owner", configuredOwnerId: "owner", providerActivityId: "222",
    dependencies: {
      findImportedActivityStart: async (userId, id) => { calls.push(["lookup", userId, id]); return "2026-12-01T09:00:00Z"; },
      fetchActivitySearch: async (from, until) => { calls.push(["search", from, until]); return [
        activity(111, { duration: 1234 }),
        activity(222, { summaryDTO: { elapsedDuration: 3750.5 }, activityName: "PRIVATE_TARGET_NAME" }),
        activity(333, { durationInSeconds: "42" }),
      ]; },
      normalizeActivity: normalizeGarminActivity,
      unwrapActivities: unwrapGarminActivityList,
    },
  });
  assert.deepEqual(calls, [["lookup", "owner", "222"], ["search", "2026-11-30", "2026-12-02"]]);
  assert.equal(result.matchedExactlyOneImportedActivity, true);
  assert.deepEqual(result.durationFields.map((field) => field.path), ["nested_depth_1.elapsedDuration"]);
  const output = JSON.stringify(result);
  for (const privateValue of ["111", "222", "333", "PRIVATE_TARGET_NAME", "3750.5", "1234"]) {
    assert.equal(output.includes(privateValue), false, `exposed ${privateValue}`);
  }
});

test("rejects owner mismatch before database lookup or API request", async () => {
  let lookups = 0, requests = 0;
  await assert.rejects(diagnoseGarminActivitySearch({
    enabled: true, authenticatedUserId: "other", configuredOwnerId: "owner", providerActivityId: "123",
    dependencies: {
      findImportedActivityStart: async () => { lookups++; return "2026-12-01T00:00:00Z"; },
      fetchActivitySearch: async () => { requests++; return []; },
      normalizeActivity: normalizeGarminActivity, unwrapActivities: unwrapGarminActivityList,
    },
  }), /garmin_diagnostic_owner_required/);
  assert.equal(lookups, 0); assert.equal(requests, 0);
});

test("rejects invalid or unimported IDs before Activity Search", async () => {
  let requests = 0;
  const dependencies = {
    findImportedActivityStart: async (_userId, id) => id === "123" ? "2026-12-01T00:00:00Z" : null,
    fetchActivitySearch: async () => { requests++; return []; },
    normalizeActivity: normalizeGarminActivity, unwrapActivities: unwrapGarminActivityList,
  };
  await assert.rejects(diagnoseGarminActivitySearch({ enabled: true, authenticatedUserId: "owner", configuredOwnerId: "owner", providerActivityId: "not-an-id", dependencies }), /garmin_diagnostic_invalid_activity/);
  await assert.rejects(diagnoseGarminActivitySearch({ enabled: true, authenticatedUserId: "owner", configuredOwnerId: "owner", providerActivityId: "456", dependencies }), /garmin_diagnostic_activity_not_imported/);
  assert.equal(requests, 0);
});

test("stops when a bounded search returns no match or more than one copy of the target ID", async () => {
  const deps = (rows) => ({
    findImportedActivityStart: async () => "2026-12-01T00:00:00Z",
    fetchActivitySearch: async () => rows,
    normalizeActivity: normalizeGarminActivity, unwrapActivities: unwrapGarminActivityList,
  });
  const input = { enabled: true, authenticatedUserId: "owner", configuredOwnerId: "owner", providerActivityId: "222" };
  await assert.rejects(diagnoseGarminActivitySearch({ ...input, dependencies: deps([activity(111)]) }), /garmin_diagnostic_search_match_missing/);
  await assert.rejects(diagnoseGarminActivitySearch({ ...input, dependencies: deps([activity(222), activity(222)]) }), /garmin_diagnostic_search_match_ambiguous/);
});

test("does not run when server diagnostic flag is absent or false", async () => {
  for (const value of [undefined, "", "false", "TRUE", "1"]) assert.equal(isGarminDurationDiagnosticsEnabled(value), false);
  assert.equal(isGarminDurationDiagnosticsEnabled("true"), true);
  let lookups = 0;
  await assert.rejects(diagnoseGarminActivitySearch({
    enabled: false, authenticatedUserId: "owner", configuredOwnerId: "owner", providerActivityId: "123",
    dependencies: {
      findImportedActivityStart: async () => { lookups++; return null; },
      fetchActivitySearch: async () => { throw new Error("should not run"); },
      normalizeActivity: normalizeGarminActivity, unwrapActivities: unwrapGarminActivityList,
    },
  }), /garmin_diagnostic_disabled/);
  assert.equal(lookups, 0);
});

test("documents that an enabled manual retry can trigger another read-only search", async () => {
  let searches = 0;
  const input = {
    enabled: true, authenticatedUserId: "owner", configuredOwnerId: "owner", providerActivityId: "222",
    dependencies: {
      findImportedActivityStart: async () => "2026-12-01T00:00:00Z",
      fetchActivitySearch: async () => { searches++; return [activity(222, { duration: 3600 })]; },
      normalizeActivity: normalizeGarminActivity, unwrapActivities: unwrapGarminActivityList,
    },
  };
  await diagnoseGarminActivitySearch(input);
  await diagnoseGarminActivitySearch(input);
  assert.equal(searches, 2, "each explicit server invocation performs one search; no global once-only lock is present");
});

test("the current importer ignores duration data nested in a summary object and drops decimal seconds", () => {
  const nested = normalizeGarminActivity(activity(222, { summaryDTO: { duration: 3600 } }));
  const fractional = normalizeGarminActivity(activity(222, { duration: 3600.5 }));
  assert.equal(nested?.durationSeconds, null);
  assert.equal(fractional?.durationSeconds, null);
  assert.equal(nested?.dataQuality, "partial");
  assert.equal(fractional?.dataQuality, "partial");
});

test("classifies Activity Search failures without exposing Garmin response data", () => {
  assert.equal(classifyGarminFailure("activity_search", 503), "garmin_activity_unavailable");
});

test("diagnostic route keeps JWT/owner gates, feature flag, read-only lookup, and one token plus one search request", () => {
  const source = readFileSync(new URL("../supabase/functions/garmin-personal/index.ts", import.meta.url), "utf8");
  const config = readFileSync(new URL("../supabase/config.toml", import.meta.url), "utf8");
  const ownerGate = source.indexOf("if (auth.user.id !== ownerId)");
  const routeStart = source.indexOf('if (body.action === "diagnose_duration")');
  const routeEnd = source.indexOf('if (body.action === "clear")', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(ownerGate >= 0 && routeStart > ownerGate);
  assert.ok(route.includes("GARMIN_DURATION_DIAGNOSTICS_ENABLED"));
  assert.equal((route.match(/requestText\\(/g) ?? []).length, 1, "one token exchange");
  assert.equal((route.match(/requestJson\\(searchRequest.url/g) ?? []).length, 1, "one Activity Search request");
  assert.doesNotMatch(route, /activity-service\\/activity\\/|\.rpc\\(|\.insert\\(|\.update\\(|\.upsert\\(|\.delete\\(|\.from\\("activities"\\)/);
  assert.match(route, /buildGarminActivitySearchRequest\\(0, 100/);
  assert.match(route, /\.select\\("provider_activity_id,started_at"\\)/);
  assert.match(config, /\\[functions\\.garmin-personal\\]\\s+verify_jwt\\s*=\\s*true/);
  const normalSync = source.slice(routeEnd);
  assert.match(normalSync, /if \\(body.action !== "sync"\\)/);
  assert.match(normalSync, /admin\\.rpc\\("upsert_garmin_activity_imports"/);
});
