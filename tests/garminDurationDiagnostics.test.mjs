import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  diagnoseGarminActivityDuration,
  isGarminDurationDiagnosticsEnabled,
  summarizeGarminDurationFields,
} from "../supabase/functions/_shared/garminDurationDiagnostics.ts";
import { normalizeGarminActivity } from "../supabase/functions/_shared/garmin.ts";
import { classifyGarminFailure } from "../supabase/functions/_shared/garminDiagnostics.ts";

test("reports only allowlisted Garmin duration field shapes, including fractional values", () => {
  const fields = summarizeGarminDurationFields({
    activityId: "987654321",
    activityName: "PRIVATE_RUN_NAME",
    duration: 3630.5,
    durationInSeconds: "3630.25",
    elapsedDuration: -1,
    summaryDTO: { duration: 3630.5, movingDuration: 3599 },
  });

  assert.deepEqual(fields.find((item) => item.path === "duration"), {
    path: "duration", present: true, valueType: "number", numericShape: "positive_fraction", unit: "not_inferred",
  });
  assert.deepEqual(fields.find((item) => item.path === "durationInSeconds"), {
    path: "durationInSeconds", present: true, valueType: "string", stringShape: "numeric_fraction", unit: "not_inferred",
  });
  assert.deepEqual(fields.find((item) => item.path === "elapsedDuration"), {
    path: "elapsedDuration", present: true, valueType: "number", numericShape: "negative", unit: "not_inferred",
  });
  assert.deepEqual(fields.find((item) => item.path === "summaryDTO.duration"), {
    path: "summaryDTO.duration", present: true, valueType: "number", numericShape: "positive_fraction", unit: "not_inferred",
  });
  assert.deepEqual(fields.find((item) => item.path === "summaryDTO.movingDuration"), {
    path: "summaryDTO.movingDuration", present: true, valueType: "number", numericShape: "positive_integer", unit: "not_inferred",
  });
  assert.equal(fields.find((item) => item.path === "summaryDTO.elapsedDuration")?.valueType, "missing");

  const serialized = JSON.stringify(fields);
  for (const secretOrValue of ["987654321", "PRIVATE_RUN_NAME", "3630.5", "3630.25", "-1", "3599"]) {
    assert.equal(serialized.includes(secretOrValue), false, `diagnostics exposed ${secretOrValue}`);
  }
});

test("rejects foreign users before database lookup or Garmin request", async () => {
  let lookups = 0;
  let requests = 0;
  await assert.rejects(diagnoseGarminActivityDuration({
    enabled: true,
    authenticatedUserId: "foreign-user",
    configuredOwnerId: "owner-user",
    providerActivityId: "123456",
    dependencies: {
      hasImportedActivity: async () => { lookups++; return true; },
      fetchActivityDetails: async () => { requests++; return {}; },
    },
  }), /garmin_diagnostic_owner_required/);
  assert.equal(lookups, 0);
  assert.equal(requests, 0);
});

test("rejects arbitrary and non-imported activity IDs before Garmin request", async () => {
  let requests = 0;
  const dependencies = {
    hasImportedActivity: async (_userId, providerActivityId) => providerActivityId === "123456",
    fetchActivityDetails: async () => { requests++; return {}; },
  };

  await assert.rejects(diagnoseGarminActivityDuration({
    enabled: true,
    authenticatedUserId: "owner-user", configuredOwnerId: "owner-user",
    providerActivityId: "https://example.invalid/other-user", dependencies,
  }), /garmin_diagnostic_invalid_activity/);
  await assert.rejects(diagnoseGarminActivityDuration({
    enabled: true,
    authenticatedUserId: "owner-user", configuredOwnerId: "owner-user",
    providerActivityId: "654321", dependencies,
  }), /garmin_diagnostic_activity_not_imported/);
  assert.equal(requests, 0);
});

test("inspects one previously imported activity once and cannot write database or EXP", async () => {
  const calls = [];
  const dependencies = {
    hasImportedActivity: async (userId, providerActivityId) => {
      calls.push(["read", userId, providerActivityId]);
      return true;
    },
    fetchActivityDetails: async (providerActivityId) => {
      calls.push(["fetch", providerActivityId]);
      return {
        activityId: providerActivityId,
        duration: 3600.5,
        summaryDTO: { elapsedDuration: "3600.5" },
      };
    },
  };
  assert.deepEqual(Object.keys(dependencies).sort(), ["fetchActivityDetails", "hasImportedActivity"]);

  const result = await diagnoseGarminActivityDuration({
    enabled: true,
    authenticatedUserId: "owner-user", configuredOwnerId: "owner-user",
    providerActivityId: "123456", dependencies,
  });
  assert.deepEqual(calls, [["read", "owner-user", "123456"], ["fetch", "123456"]]);
  assert.equal(result.success, true);
  assert.equal(result.endpoint, "activity-service/activity/{activityId}");
  assert.equal(result.providerActivityIdReturned, false);
  assert.equal(JSON.stringify(result).includes("123456"), false);
  assert.equal(JSON.stringify(result).includes("3600.5"), false);
  assert.equal(JSON.stringify(result).includes("token"), false);
  assert.equal(result.durationFields.find((item) => item.path === "duration")?.numericShape, "positive_fraction");
  assert.equal(result.durationFields.find((item) => item.path === "summaryDTO.elapsedDuration")?.stringShape, "numeric_fraction");
});

test("confirms the production parser currently drops fractional seconds", () => {
  const normalized = normalizeGarminActivity({
    activityId: "123456",
    activityTypeDTO: { typeKey: "running" },
    startTimeGMT: "2026-12-01T09:00:00Z",
    duration: 3600.5,
    distance: 10000,
  });
  assert.equal(normalized?.durationSeconds, null);
  assert.equal(normalized?.dataQuality, "partial");
});

test("classifies detail endpoint failures without exposing response data", () => {
  assert.equal(classifyGarminFailure("activity_detail", 503), "garmin_activity_unavailable");
});

test("diagnostic mode is disabled unless the server flag is exactly true", async () => {
  for (const value of [undefined, "", "false", "TRUE", "1", " true "]) {
    assert.equal(isGarminDurationDiagnosticsEnabled(value), false);
  }
  assert.equal(isGarminDurationDiagnosticsEnabled("true"), true);
  let lookups = 0;
  let requests = 0;
  await assert.rejects(diagnoseGarminActivityDuration({
    enabled: false, authenticatedUserId: "owner-user", configuredOwnerId: "owner-user",
    providerActivityId: "123456",
    dependencies: {
      hasImportedActivity: async () => { lookups++; return true; },
      fetchActivityDetails: async () => { requests++; return {}; },
    },
  }), /garmin_diagnostic_disabled/);
  assert.equal(lookups, 0);
  assert.equal(requests, 0);
});

test("repeated and parallel enabled invocations are not globally one-time without durable state", async () => {
  let requests = 0;
  const dependencies = {
    hasImportedActivity: async () => true,
    fetchActivityDetails: async () => { requests++; return {}; },
  };
  const input = {
    enabled: true, authenticatedUserId: "owner-user", configuredOwnerId: "owner-user",
    providerActivityId: "123456", dependencies,
  };
  await diagnoseGarminActivityDuration(input);
  await Promise.all([diagnoseGarminActivityDuration(input), diagnoseGarminActivityDuration(input)]);
  assert.equal(requests, 3, "documents that a server flag cannot serialize or consume calls across instances");
});

test("the diagnostic route fails closed before any Garmin secret or provider use", () => {
  const source = readFileSync(new URL("../supabase/functions/garmin-personal/index.ts", import.meta.url), "utf8");
  const ownerGate = source.indexOf("if (auth.user.id !== ownerId)");
  const routeStart = source.indexOf('if (body.action === "diagnose_duration")');
  const gate = source.indexOf("GARMIN_DURATION_DIAGNOSTICS_ENABLED", routeStart);
  const keyRead = source.indexOf('Deno.env.get("GARMIN_PERSONAL_API_KEY")', routeStart);
  assert.ok(ownerGate >= 0 && routeStart > ownerGate && gate > routeStart && keyRead > gate);
});
test("diagnostic route preserves the authenticated owner gate, verified JWT, and read-only contract", () => {
  const source = readFileSync(new URL("../supabase/functions/garmin-personal/index.ts", import.meta.url), "utf8");
  const config = readFileSync(new URL("../supabase/config.toml", import.meta.url), "utf8");
  const ownerGate = source.indexOf("if (auth.user.id !== ownerId)");
  const routeStart = source.indexOf('if (body.action === "diagnose_duration")');
  const clearRoute = source.indexOf('if (body.action === "clear")');
  assert.ok(ownerGate >= 0 && routeStart > ownerGate && clearRoute > routeStart);
  const route = source.slice(routeStart, clearRoute);
  assert.equal((route.match(/requestJson\(detailUrl/g) ?? []).length, 1);
  assert.equal((route.match(/requestText\(/g) ?? []).length, 1, "only the token exchange is an additional Garmin request");
  assert.match(route, /garmin_activity_imports/);
  assert.match(route, /\.eq\("user_id", userId\)/);
  assert.match(route, /\.eq\("provider_activity_id", importedProviderId\)/);
  assert.doesNotMatch(route, /\.rpc\(|\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.from\("activities"\)/);
  assert.match(config, /\[functions\.garmin-personal\]\s+verify_jwt\s*=\s*true/);
});
