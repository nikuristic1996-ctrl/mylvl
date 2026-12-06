import test from "node:test";
import assert from "node:assert/strict";
import { buildPekiKnowledgeContext, PEKI_CLAIMS, PEKI_SOURCES, retrievePekiKnowledge, validatePekiKnowledgeBase } from "../src/pekiKnowledge.ts";

test("knowledge registry has unique, linked, HTTPS references and evidence boundaries", () => {
 const report = validatePekiKnowledgeBase();
 assert.equal(report.valid, true, report.problems.join("\n"));
 assert.ok(report.sources >= 20);
 assert.ok(report.claims >= 15);
 assert.ok(PEKI_CLAIMS.every(claim => claim.boundary.length > 20));
});

test("topic retrieval is deterministic, bounded and links each claim to sources", () => {
 const first = retrievePekiKnowledge("polarized versus pyramidal 80/20", 10);
 assert.deepEqual(first, retrievePekiKnowledge("polarized versus pyramidal 80/20", 10));
 assert.ok(first.length >= 2);
 assert.ok(first.every(item => item.sources.length > 0));
 assert.ok(retrievePekiKnowledge("injury", 99).length <= 10);
 assert.equal(retrievePekiKnowledge("unmatched keyword").length, 0);
});

test("context is advisory, reports missing data, and never changes a saved plan", () => {
 const saved = Object.freeze({ plan: Object.freeze({ id:"existing", workouts:Object.freeze([{id:"w1",date:"2026-12-07"}]) }), history:Object.freeze([{id:"h1"}]) });
 const before = JSON.stringify(saved);
 const ctx = buildPekiKnowledgeContext({ weeklyDistanceKm:{value:20,source:"activity",quality:"measured"}, vo2max:{value:null,source:"unknown",quality:"missing"} }, "vo2max and recovery");
 assert.equal(ctx.advisoryOnly, true);
 assert.equal(ctx.changesPlan, false);
 assert.equal(ctx.dataQuality.weeklyDistanceKm, "measured");
 assert.equal(ctx.dataQuality.vo2max, "missing");
 assert.equal(JSON.stringify(saved), before);
 assert.ok(ctx.evidence.every(x => x.claim.grade && x.claim.boundary));
});

test("known limits remain explicit", () => {
 const pace = PEKI_CLAIMS.find(c => c.id === "pace-no-prescription");
 assert.match(pace.statement, /not yet converted/i);
 assert.match(pace.boundary, /no inferred training-pace zones/i);
 const rule8020 = PEKI_CLAIMS.find(c => c.id === "80-20-descriptive");
 assert.match(rule8020.boundary, /literal ratio/i);
});
