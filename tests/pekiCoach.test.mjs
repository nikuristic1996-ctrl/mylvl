import test from "node:test";
import assert from "node:assert/strict";
import {
  handlePekiCoachRequest,
  preparePekiCoachContext,
} from "../supabase/functions/_shared/pekiCoach.ts";

const origin = "https://mylvl-chi.vercel.app";
const auth = async (token) => token === "test-jwt" ? { id: "owner-test" } : null;
const request = (body, headers = {}) => new Request("https://supabase.example/functions/v1/peki-coach", {
  method: "POST",
  headers: { origin, authorization: "Bearer test-jwt", "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});
const measured = {
  weeklyDistanceKm: { value: 32, source: "garmin", quality: "measured", observedAt: "2026-12-06T10:00:00Z", unit: "km" },
  paceMinutesPerKm: { value: 5.5, source: "garmin", quality: "measured", observedAt: "2026-12-06T10:00:00Z", unit: "min/km" },
};

test("retrieval includes only registered claims and traceable source references", () => {
  const context = preparePekiCoachContext("long run marathon preparation", "en", measured, "2026-12-06T12:00:00Z");
  assert.equal(context.knowledgeVersion, "1.1.0");
  assert.ok(context.scientificEvidence.length > 0);
  assert.ok(context.scientificEvidence.every((claim) => ["A", "B", "C", "D", "H"].includes(claim.grade)));
  assert.ok(context.scientificEvidence.every((claim) => claim.sources.length > 0 && claim.sources.every((source) => source.id && source.title && source.year && source.url)));
  assert.ok(context.scientificEvidence.every((claim) => claim.boundary.length > 0));
});

test("retrieval keeps unknown questions evidence-empty instead of fabricating claims", () => {
  const context = preparePekiCoachContext("how to tune a bicycle derailleur", "en", {}, "2026-12-06T12:00:00Z");
  assert.equal(context.scientificEvidence.length, 0);
  assert.equal(context.individualTrainingData.trusted.length, 0);
  assert.ok(context.individualTrainingData.unusable.length > 0);
});

test("training data is divided by existing deterministic quality assessment", () => {
  const context = preparePekiCoachContext("weekly training load", "de-CH", {
    ...measured,
    longestRunKm: { value: 18, source: "garmin", quality: "estimated", observedAt: "2026-12-06T10:00:00Z", unit: "km" },
    sleepHours: { value: 8, source: "unknown", quality: "measured", observedAt: "2026-12-06T10:00:00Z", unit: "h" },
  }, "2026-12-06T12:00:00Z");
  assert.deepEqual(context.individualTrainingData.trusted.map((item) => item.field).sort(), ["paceMinutesPerKm", "weeklyDistanceKm"]);
  assert.equal(context.individualTrainingData.contextOnly.length, 1);
  assert.equal(context.individualTrainingData.contextOnly[0].field, "longestRunKm");
  assert.ok(context.individualTrainingData.unusable.some((item) => item.field === "sleepHours"));
  assert.ok(context.individualTrainingData.unusable.every((item) => !("value" in item)));
});

test("missing, stale, conflicting, and unusable health values are never promoted to trusted measurements", () => {
  const context = preparePekiCoachContext("recovery and sleep", "en", {
    sleepHours: { value: 7, source: "garmin", quality: "measured", observedAt: "2025-01-01T00:00:00Z", unit: "h" },
    hrv: { value: 80, source: "garmin", quality: "measured", observedAt: "2026-12-06T10:00:00Z", conflicting: true, unit: "ms" },
    vo2max: { value: null, source: "unknown", quality: "missing", unit: "ml/kg/min" },
  }, "2026-12-06T12:00:00Z");
  assert.equal(context.individualTrainingData.trusted.length, 0);
  assert.ok(context.individualTrainingData.contextOnly.some((item) => item.field === "sleepHours" && item.warnings.includes("measurement-stale")));
  assert.ok(context.individualTrainingData.unusable.some((item) => item.field === "hrv"));
  assert.ok(context.individualTrainingData.unusable.some((item) => item.field === "vo2max"));
});

test("server adapter requires authentication and refuses client-supplied training data", async () => {
  let providerCalls = 0;
  const provider = { generate: async () => { providerCalls++; return { answer: "x", citationIds: [] }; } };
  const handler = { authenticate: auth, provider, loadTrainingData: async () => measured };
  const unauth = await handlePekiCoachRequest(new Request("https://supabase.example/functions/v1/peki-coach", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ question: "Long run?", locale: "en" }),
  }), handler);
  assert.equal(unauth.status, 401);
  const injected = await handlePekiCoachRequest(request({ question: "Long run?", locale: "en", trainingData: { weeklyDistanceKm: 999 } }), handler);
  assert.equal(injected.status, 400);
  assert.equal(await injected.json().then((value) => value.code), "unsupported_request_field");
  assert.equal(providerCalls, 0);
});

test("production adapter remains explicitly inactive and never invokes a model", async () => {
  let providerCalls = 0;
  const result = await handlePekiCoachRequest(request({ question: "Wie plane ich Long Runs?", locale: "de-CH" }), {
    authenticate: auth, provider: null,
  });
  assert.equal(result.status, 503);
  assert.equal((await result.json()).code, "peki_ai_not_configured");
  assert.equal(providerCalls, 0);
});

test("future provider responses can cite only retrieved registered sources", async () => {
  let providerInput;
  const provider = { generate: async (input) => {
    providerInput = input;
    return { answer: "Long runs should be individualized.", citationIds: [input.scientificEvidence[0].sources[0].id], generalCoachRecommendations: ["Keep effort comfortable."] };
  }};
  const result = await handlePekiCoachRequest(request({ question: "long run marathon", locale: "en" }), {
    authenticate: auth,
    provider,
    loadTrainingData: async () => measured,
  });
  assert.equal(result.status, 200);
  const body = await result.json();
  assert.equal(body.changesPlan, false);
  assert.equal(body.awardsExp, false);
  assert.equal(body.triggersSync, false);
  assert.equal(body.citations.length, 1);
  assert.equal(providerInput.responseLanguage, "en");
  assert.equal(providerInput.individualTrainingData.trusted.length, 2);
});

test("provider errors and fabricated citations fail closed with safe errors", async () => {
  const badCitationProvider = { generate: async () => ({ answer: "unverified", citationIds: ["unknown-source"] }) };
  const badCitation = await handlePekiCoachRequest(request({ question: "long run", locale: "en" }), {
    authenticate: auth, provider: badCitationProvider, loadTrainingData: async () => measured,
  });
  assert.equal(badCitation.status, 502);
  assert.equal((await badCitation.json()).code, "unsupported_citation");
  const brokenProvider = { generate: async () => { throw new Error("private raw error"); } };
  const failure = await handlePekiCoachRequest(request({ question: "long run", locale: "en" }), {
    authenticate: auth, provider: brokenProvider, loadTrainingData: async () => measured,
  });
  assert.equal(failure.status, 502);
  assert.equal((await failure.json()).code, "coach_temporarily_unavailable");
});

test("server adapter validates language, question size, method, and browser origin", async () => {
  const base = { authenticate: auth, provider: null };
  const badLocale = await handlePekiCoachRequest(request({ question: "hello there", locale: "fr" }), base);
  assert.equal(badLocale.status, 400);
  const oversized = await handlePekiCoachRequest(request({ question: "x".repeat(1201), locale: "en" }), base);
  assert.equal(oversized.status, 400);
  const wrongOrigin = await handlePekiCoachRequest(request({ question: "hello", locale: "en" }, { origin: "https://attacker.example" }), base);
  assert.equal(wrongOrigin.status, 403);
  const wrongMethod = await handlePekiCoachRequest(new Request("https://supabase.example/functions/v1/peki-coach", { method: "GET", headers: { origin } }), base);
  assert.equal(wrongMethod.status, 405);
});
