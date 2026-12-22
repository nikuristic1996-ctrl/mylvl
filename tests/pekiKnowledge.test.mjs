import test from "node:test";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {assessPekiDatum,buildPekiKnowledgeContext,PEKI_CLAIMS,PEKI_SOURCES,retrievePekiKnowledge,validatePekiKnowledgeBase} from "../shared/domain/peki/pekiKnowledge.ts";
test("source and claim registry is unique, complete, linked and evidence-bounded",()=>{const r=validatePekiKnowledgeBase();assert.equal(r.valid,true,r.problems.join("\n"));assert.equal(r.sources,25);assert.equal(r.claims,17);assert.equal(new Set(PEKI_SOURCES.map(s=>s.id)).size,25);assert.equal(new Set(PEKI_CLAIMS.map(c=>c.id)).size,17);assert.equal(new Set(PEKI_SOURCES.map(s=>s.doi)).size,25);assert.equal(new Set(PEKI_SOURCES.map(s=>s.pmid)).size,25);assert.ok(PEKI_CLAIMS.every(c=>c.sourceIds.length&&c.ruleIds.length&&c.boundary.length>20));assert.equal(PEKI_SOURCES.find(s=>s.pmid==="31575820").title,"Prediction Equations for Marathon Performance: A Systematic Review");assert.equal(PEKI_SOURCES.find(s=>s.pmid==="27570626").authors,"Andrew J. Vickers and Emily A. Vertosick");assert.equal(PEKI_SOURCES.find(s=>s.pmid==="34478518").authors,"Anny Fredette et al.");assert.equal(PEKI_SOURCES.find(s=>s.pmid==="30534459").title,"Is There Evidence for an Association Between Changes in Training Load and Running-Related Injuries? A Systematic Review");assert.equal(PEKI_SOURCES.find(s=>s.pmid==="30534459").pmcid,"PMC6253751");assert.equal(PEKI_SOURCES.find(s=>s.pmid==="32044213").kind,"guideline");assert.equal(PEKI_SOURCES.find(s=>s.pmid==="28426511").kind,"trial");assert.ok(PEKI_CLAIMS.find(c=>c.id==="zones-method-dependent").sourceIds.includes("scudamore-vdot-2018"));assert.ok(PEKI_CLAIMS.find(c=>c.id==="race-preparation-cautious").sourceIds.includes("riegel-endurance-1981"))});
test("retrieval deterministically maps German and English to supported claims",()=>{const qs=[["Wie schnell soll ich meinen langen Lauf absolvieren?","long-run-context"],["Long Run intensity","long-run-context"],["Wie viele Kilometer darf ich pro Woche steigern?","progressive-load-individual"],["Weekly mileage progression","progressive-load-individual"],["Wann sollte ich vor einem Marathon weniger trainieren?","taper-reduce-load"],["Marathon tapering","taper-reduce-load"],["Wie viel Regeneration benötige ich?","recovery-overtraining"],["Recovery and training load","recovery-overtraining"],["Was ist Zone 2?","zones-method-dependent"],["Aerobic training zones","zones-method-dependent"]];for(const[q,id]of qs){const a=retrievePekiKnowledge(q);assert.deepEqual(a,retrievePekiKnowledge(q));assert.ok(a.some(x=>x.claim.id===id),q);assert.ok(a.every(x=>x.sources.length>0))}assert.deepEqual(retrievePekiKnowledge("quantum shoes for purple dragons"),[]);assert.ok(retrievePekiKnowledge("long run",99).length<=10)});
test("data validation distinguishes missing, plausibility, freshness, source and estimate",()=>{const now="2026-12-06T12:00:00Z",d=(value,source="garmin",quality="measured",observedAt="2026-12-05T12:00:00Z",extra={})=>({value,source,quality,observedAt,...extra});assert.equal(assessPekiDatum("weeklyDistanceKm",undefined,now).valueStatus,"missing");assert.equal(assessPekiDatum("weeklyDistanceKm",d(null),now).plausibility,"not_applicable");assert.equal(assessPekiDatum("weeklyDistanceKm",d(0),now).plausibility,"implausible");for(const n of[-1,NaN,Infinity,-Infinity,10000])assert.equal(assessPekiDatum("weeklyDistanceKm",d(n),now).plausibility,"implausible");assert.equal(assessPekiDatum("sleepHours",d(0),now).plausibility,"plausible");assert.equal(assessPekiDatum("caloriesKcal",d(0),now).plausibility,"plausible");assert.equal(assessPekiDatum("weeklyDistanceKm",d(25),now).freshness,"fresh");assert.equal(assessPekiDatum("weeklyDistanceKm",d(25,"garmin","measured","2026-11-01T12:00:00Z"),now).freshness,"stale");assert.equal(assessPekiDatum("weeklyDistanceKm",d(25,"unknown","estimated",null),now).freshness,"unknown");assert.ok(assessPekiDatum("weeklyDistanceKm",d(25,"unknown","estimated",undefined),now).warnings.includes("source-unknown"));for(const [field,val]of [["durationMinutes",60],["cadenceSpm",180],["caloriesKcal",500],["paceMinutesPerKm",6],["heartRate",150]])assert.equal(assessPekiDatum(field,d(val),now).plausibility,"plausible");assert.equal(assessPekiDatum("paceMinutesPerKm",d(0),now).plausibility,"implausible");assert.ok(assessPekiDatum("weeklyDistanceKm",d(25,"activity","measured","2026-12-05T12:00:00Z",{conflicting:true}),now).warnings.includes("conflicting-values"));assert.ok(assessPekiDatum("weeklyDistanceKm",d(25,"garmin","estimated"),now).warnings.includes("value-is-estimated"))});
test("advisory context keeps saved plan unchanged and never fills missing data",()=>{const saved=Object.freeze({plan:Object.freeze({id:"existing",workouts:Object.freeze([{id:"w1",date:"2026-12-07"}])}),history:Object.freeze([{id:"h1"}])}),before=JSON.stringify(saved),ctx=buildPekiKnowledgeContext({weeklyDistanceKm:{value:20,source:"activity",quality:"measured",observedAt:"2026-12-05T12:00:00Z"},vo2max:{value:null,source:"unknown",quality:"missing"}},"vo2max and recovery",5,"2026-12-06T12:00:00Z");assert.equal(ctx.advisoryOnly,true);assert.equal(ctx.changesPlan,false);assert.equal(ctx.dataQuality.weeklyDistanceKm.plausibility,"plausible");assert.equal(ctx.dataQuality.vo2max.valueStatus,"missing");assert.equal(ctx.dataQuality.durationMinutes.valueStatus,"missing");assert.equal(ctx.dataQuality.cadenceSpm.valueStatus,"missing");assert.equal(JSON.stringify(saved),before);assert.ok(ctx.evidence.every(x=>x.claim.grade&&x.claim.boundary&&x.claim.evidenceClass))});
test("individual pace output is marked as an estimate, not validated physiology",()=>{const c=PEKI_CLAIMS.find(x=>x.id==="pace-no-prescription");assert.match(c.statement,/model estimates/i);assert.match(c.boundary,/talk-test\/RPE/i);assert.equal(c.evidenceClass,"product_heuristic");assert.ok(c.sourceIds.includes("scudamore-vdot-2018"))});


test("retrieval uses bounded word and phrase matches without accidental substrings",()=>{
 assert.deepEqual(retrievePekiKnowledge("restaurant"),[]);
 assert.deepEqual(retrievePekiKnowledge("restaurant menu and recipe"),[]);
 const cases=[
  ["Schlafqualität und Regeneration","recovery-overtraining"],
  ["Sleep quality and recovery","recovery-overtraining"],
  ["Long Runs","long-run-context"],
  ["Herzfrequenzzonen und lactate threshold","zones-method-dependent"],
  ["Weekly mileage progression","progressive-load-individual"]
 ];
 for(const[q,id]of cases)assert.ok(retrievePekiKnowledge(q).some(x=>x.claim.id===id),q);
 const multi=retrievePekiKnowledge("Sleep recovery before marathon preparation");
 assert.ok(multi.some(x=>x.claim.id==="recovery-overtraining"));
 assert.ok(multi.some(x=>x.claim.id==="race-preparation-cautious"));
 assert.deepEqual(retrievePekiKnowledge("unknown topic: restaurant reviews and quantum socks"),[]);
});

test("recommendation-readiness is deterministic and conservative",()=>{
 const now="2026-12-06T12:00:00Z";
 const d=(value,source="garmin",quality="measured",observedAt="2026-12-05T12:00:00Z",extra={})=>({value,source,quality,observedAt,...extra});
 const assess=(field,data)=>assessPekiDatum(field,data,now).recommendationUse;
 assert.equal(assess("weeklyDistanceKm",d(25)),"trusted");
 assert.equal(assess("weeklyDistanceKm",d(25,"activity","measured")),"trusted");
 assert.equal(assess("weeklyDistanceKm",d(25,"garmin","estimated")),"context_only");
 assert.equal(assess("weeklyDistanceKm",d(25,"unknown","measured")),"context_only");
 assert.equal(assess("weeklyDistanceKm",d(25,"invalid-source","measured")),"unusable");
 assert.equal(assess("weeklyDistanceKm",d(25,"garmin","invalid-quality")),"unusable");
 assert.equal(assess("weeklyDistanceKm",d(25,"user","measured")),"context_only");
 assert.equal(assess("weeklyDistanceKm",d(25,"garmin","measured",null)),"context_only");
 assert.equal(assess("weeklyDistanceKm",d(25,"garmin","measured","2026-11-01T12:00:00Z")),"context_only");
 assert.equal(assess("weeklyDistanceKm",d(25,"garmin","measured","2026-12-20T12:00:00Z")),"context_only");
 assert.equal(assess("weeklyDistanceKm",d(-1)),"unusable");
 assert.equal(assess("weeklyDistanceKm",d(NaN)),"unusable");
 assert.equal(assess("weeklyDistanceKm",d(Infinity)),"unusable");
 assert.equal(assess("weeklyDistanceKm",d(25,"garmin","measured","2026-12-05T12:00:00Z",{conflicting:true})),"unusable");
 assert.equal(assess("weeklyDistanceKm",d(25,"garmin","missing")),"unusable");
 assert.equal(assess("weeklyDistanceKm",d(null,"garmin","measured")),"unusable");
 assert.equal(assess("weeklyDistanceKm",{value:undefined,source:"garmin",quality:"measured"}),"unusable");
 assert.equal(assess("weeklyDistanceKm",undefined),"unusable");
 assert.equal(assess("unknownField",d(4)),"context_only");
 assert.equal(assess("sleepHours",d(0)),"trusted");
 const undefinedResult=assessPekiDatum("weeklyDistanceKm",{value:undefined,source:"garmin",quality:"measured"},now);
 assert.ok(undefinedResult.warnings.includes("undefined-value"));
 assert.ok(undefinedResult.warnings.includes("nonmissing-quality-has-no-value"));
});

test("source inspection and claim-grade rationale are disclosed for every registry entry",()=>{
 const documentation=readFileSync(new URL("../docs/PEKI_KNOWLEDGE_BASE.md",import.meta.url),"utf8");
 const audit=documentation.split("### Tatsächlich eingesehene Publikationsteile")[1]?.split("### Korrekturen")[0]??"";
 const rationale=documentation.split("### Evidenzgrade")[1]?.split("## Themenabdeckung")[0]??"";
 for(const source of PEKI_SOURCES)assert.match(audit,new RegExp("\\|\\s*"+source.pmid+"\\s*\\|"),source.pmid);
 for(const claim of PEKI_CLAIMS)assert.ok(rationale.includes(claim.id),claim.id);
 assert.ok(audit.includes("vollständige Volltextprüfung wird ausdrücklich **nicht** behauptet"),"documentation must explicitly state that full text was not reviewed");
});

// Running Only (E-K1, knowledge 1.2.1): football questions no longer retrieve an active multisport recommendation. The
// claim and its sources stay in the register so stored proposals of rule version ≤ 6.10.9.2 remain explainable.
test("RO-U: football questions retrieve no claim; the football claim stays registered for history",()=>{
 for(const q of ["Wie beeinflusst Fussball meine Marathonvorbereitung?","Football and concurrent training","Fußballtraining","soccer"])assert.equal(retrievePekiKnowledge(q).some(x=>x.claim.topic==="football"),false,q);
 const claim=PEKI_CLAIMS.find(c=>c.id==="football-load");
 assert.ok(claim);assert.deepEqual(claim.sourceIds,["football-concurrent-2021","football-concurrent-2024"]);
 assert.equal(validatePekiKnowledgeBase().valid,true);
});
