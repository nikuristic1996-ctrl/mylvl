// Prints what is recognised in each of the 20 scenarios: node --experimental-strip-types tests/tools/fit-scenarios.mjs
import * as sdk from "@garmin/fitsdk";
import { readFitFile } from "../../supabase/functions/_shared/fitFile.ts";
import { detectSections } from "../../shared/domain/activitySections/detect.ts";
import { compareWithPlan } from "../../shared/domain/activitySections/handover.ts";
import { fileOf, SCENARIOS } from "../support/fitScenarios.mjs";
const SHORT = { warmup: "W", work: "F", recovery: "r", cooldown: "C", easy: "e" };
for (const s of SCENARIOS) {
  const d = detectSections(await readFitFile(fileOf(s), sdk)), x = d.summary;
  console.log(`${s.id}. ${s.title}\n   ${d.status} / ${d.source} / ${d.reliability} / ${d.pattern}  reps ${x.reps}${x.cutReps ? ` (+${x.cutReps} cut)` : ""}  fast ${x.workSeconds} s, ${x.workMeters ?? "-"} m, ${x.workPace ?? "-"} s/km  each ${x.eachMeters ?? "-"} m / ${x.eachSeconds ?? "-"} s  ${d.reasons.join(" ")}\n   ${d.sections.map((p) => `${SHORT[p.kind]}${p.seconds}s${p.meters !== undefined ? `/${p.meters}m` : ""}`).join(" ") || "no sections"}`);
  if (s.plan) console.log("   " + JSON.stringify(compareWithPlan(s.plan, d, s.answer)));
}
