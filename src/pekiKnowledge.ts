export const PEKI_KNOWLEDGE_VERSION = "1.0.0" as const;

export type EvidenceGrade = "A" | "B" | "C" | "D" | "H";
export type SourceKind = "systematic_review" | "meta_analysis" | "consensus" | "position_stand" | "observational" | "trial" | "practice";
export type KnowledgeTopic =
  | "periodization" | "zones" | "vo2max" | "polarized_pyramidal" | "80_20"
  | "progression" | "long_run" | "intervals_tempo" | "race_preparation"
  | "recovery_overtraining" | "injury_prevention" | "taper" | "nutrition_hydration"
  | "adaptive_planning" | "football" | "pace_prescription";
export type PekiSource = { id: string; citation: string; year: number; kind: SourceKind; url: string; reviewedOn: string };
export type PekiClaim = {
  id: string; topic: KnowledgeTopic; grade: EvidenceGrade; statement: string;
  boundary: string; sourceIds: string[]; ruleIds: string[];
};
export type PekiDatum<T> = { value: T | null; source: "user" | "activity" | "garmin" | "unknown"; quality: "measured" | "estimated" | "missing"; observedAt?: string };
export type PekiKnowledgeInput = {
  weeklyDistanceKm?: PekiDatum<number>; longestRunKm?: PekiDatum<number>;
  recentRaceTimeMinutes?: PekiDatum<number>; heartRate?: PekiDatum<number>;
  vo2max?: PekiDatum<number>; hrv?: PekiDatum<number>;
  sleepHours?: PekiDatum<number>; perceivedRecovery?: PekiDatum<"fresh" | "normal" | "tired">;
  footballDays?: number[];
};
export const PEKI_SOURCES: readonly PekiSource[] = [
 {id:"doherty-marathon-2020",citation:"Doherty et al. Training determinants of marathon performance: systematic review and meta-regression.",year:2020,kind:"meta_analysis",url:"https://pubmed.ncbi.nlm.nih.gov/31704026/",reviewedOn:"2026-12-06"},
 {id:"seiler-intensity-2007",citation:"Seiler & Kjerland. Quantifying training intensity distribution in elite endurance athletes.",year:2006,kind:"observational",url:"https://doi.org/10.1080/02640410500457191",reviewedOn:"2026-12-06"},
 {id:"rosenblat-polarized-2025",citation:"Rosenblat et al. Polarized versus pyramidal training: systematic review and network meta-analysis.",year:2025,kind:"meta_analysis",url:"https://pubmed.ncbi.nlm.nih.gov/39888556/",reviewedOn:"2026-12-06"},
 {id:"olivera-polarized-2024",citation:"Oliveira et al. Polarized training in endurance athletes: systematic review and meta-analysis.",year:2024,kind:"meta_analysis",url:"https://pubmed.ncbi.nlm.nih.gov/38717713/",reviewedOn:"2026-12-06"},
 {id:"zone-methods-2021",citation:"Intensity zone definitions in middle- and long-distance running: systematic review.",year:2021,kind:"systematic_review",url:"https://pubmed.ncbi.nlm.nih.gov/34749417/",reviewedOn:"2026-12-06"},
 {id:"garmin-vo2-review-2022",citation:"INTERLIVE consensus statement on evaluation of consumer wearables for VO2max.",year:2022,kind:"consensus",url:"https://pubmed.ncbi.nlm.nih.gov/35072942/",reviewedOn:"2026-12-06"},
 {id:"hrv-guidance-2023",citation:"Systematic review of HRV-guided training and thresholds.",year:2023,kind:"systematic_review",url:"https://pmc.ncbi.nlm.nih.gov/articles/PMC10354346/",reviewedOn:"2026-12-06"},
 {id:"block-periodization-2019",citation:"Block periodization in endurance athletes: systematic review.",year:2019,kind:"systematic_review",url:"https://pmc.ncbi.nlm.nih.gov/articles/PMC6802561/",reviewedOn:"2026-12-06"},
 {id:"interval-programming-2021",citation:"Rosenblat et al. Effects of interval training programming on endurance performance: meta-analysis.",year:2021,kind:"meta_analysis",url:"https://pubmed.ncbi.nlm.nih.gov/33826121/",reviewedOn:"2026-12-06"},
 {id:"overtraining-consensus-2013",citation:"Meeusen et al. Prevention, diagnosis and treatment of the overtraining syndrome: joint consensus statement.",year:2013,kind:"consensus",url:"https://pubmed.ncbi.nlm.nih.gov/23247672/",reviewedOn:"2026-12-06"},
 {id:"running-injury-2021",citation:"Damsted et al. Training characteristics and running-related injuries: systematic review.",year:2021,kind:"systematic_review",url:"https://pubmed.ncbi.nlm.nih.gov/34478518/",reviewedOn:"2026-12-06"},
 {id:"load-injury-2025",citation:"Frandsen et al. Running load and injury risk in recreational runners: cohort study.",year:2025,kind:"observational",url:"https://pubmed.ncbi.nlm.nih.gov/40623829/",reviewedOn:"2026-12-06"},
 {id:"taper-2023",citation:"Tapering strategies and endurance performance: systematic review.",year:2023,kind:"systematic_review",url:"https://pubmed.ncbi.nlm.nih.gov/37163550/",reviewedOn:"2026-12-06"},
 {id:"nutrition-position-2016",citation:"Thomas, Erdman & Burke. Nutrition and Athletic Performance: joint position stand.",year:2016,kind:"position_stand",url:"https://pubmed.ncbi.nlm.nih.gov/26920240/",reviewedOn:"2026-12-06"},
 {id:"hydration-guideline-2019",citation:"Wilderness Medical Society clinical practice guidelines for exercise-associated hyponatremia.",year:2019,kind:"consensus",url:"https://doi.org/10.1016/j.wem.2019.11.003",reviewedOn:"2026-12-06"},
 {id:"sleep-consensus-2021",citation:"Walsh et al. Sleep and the athlete: expert consensus recommendations.",year:2021,kind:"consensus",url:"https://bjsm.bmj.com/content/55/7/356",reviewedOn:"2026-12-06"},
 {id:"race-prediction-2019",citation:"Vickers & Vertosick. Prediction of marathon performance from shorter race times.",year:2019,kind:"observational",url:"https://pubmed.ncbi.nlm.nih.gov/31575820/",reviewedOn:"2026-12-06"},
 {id:"football-concurrent-2021",citation:"Concurrent training and soccer performance: systematic review.",year:2021,kind:"systematic_review",url:"https://pubmed.ncbi.nlm.nih.gov/34442212/",reviewedOn:"2026-12-06"},
 {id:"football-concurrent-2024",citation:"Concurrent training in team sports and soccer: review of practical programming.",year:2024,kind:"practice",url:"https://pubmed.ncbi.nlm.nih.gov/39652049/",reviewedOn:"2026-12-06"},
 {id:"periodization-principles-2020",citation:"Doherty et al. Periodized training determinants and endurance performance.",year:2020,kind:"meta_analysis",url:"https://pubmed.ncbi.nlm.nih.gov/31704026/",reviewedOn:"2026-12-06"},
 {id:"long-run-marathon-2020",citation:"Doherty et al. Training determinants of marathon performance.",year:2020,kind:"meta_analysis",url:"https://pubmed.ncbi.nlm.nih.gov/31704026/",reviewedOn:"2026-12-06"},
 {id:"progression-heuristic-2025",citation:"Frandsen et al. Running load and injury risk in recreational runners.",year:2025,kind:"observational",url:"https://pubmed.ncbi.nlm.nih.gov/40623829/",reviewedOn:"2026-12-06"},
 {id:"adaptive-hrv-2023",citation:"HRV-guided training: systematic review of methods and outcomes.",year:2023,kind:"systematic_review",url:"https://pmc.ncbi.nlm.nih.gov/articles/PMC10354346/",reviewedOn:"2026-12-06"},
 {id:"half-marathon-2020",citation:"Doherty et al. Training determinants of marathon performance; applicability to race preparation is indirect.",year:2020,kind:"meta_analysis",url:"https://pubmed.ncbi.nlm.nih.gov/31704026/",reviewedOn:"2026-12-06"},
 {id:"marathon-taper-2023",citation:"Endurance tapering systematic review.",year:2023,kind:"systematic_review",url:"https://pubmed.ncbi.nlm.nih.gov/37163550/",reviewedOn:"2026-12-06"},
 {id:"pace-prediction-2019",citation:"Vickers & Vertosick. Shorter race performance and marathon prediction equations.",year:2019,kind:"observational",url:"https://pubmed.ncbi.nlm.nih.gov/31575820/",reviewedOn:"2026-12-06"}
] as const;

export const PEKI_CLAIMS: readonly PekiClaim[] = [
 {id:"periodization-context",topic:"periodization",grade:"A",statement:"Periodization can organize training emphasis over time, but evidence does not establish one universally best calendar model for every runner.",boundary:"Select a simple structure around the event, current capacity and available days; do not imply that block or linear periodization guarantees better results.",sourceIds:["block-periodization-2019","doherty-marathon-2020"],ruleIds:["plan.phase"]},
 {id:"zones-method-dependent",topic:"zones",grade:"A",statement:"Training-zone boundaries depend on the measurement method and threshold definition; heart-rate zones are estimates rather than universal physiological cutoffs.",boundary:"Use tested individual thresholds when available. Never infer exact zones from age alone or a single workout.",sourceIds:["zone-methods-2021"],ruleIds:["intensity.guardrail"]},
 {id:"vo2-device-uncertainty",topic:"vo2max",grade:"A",statement:"Consumer wearable VO2max estimates require criterion validation and should be treated as uncertain context.",boundary:"Do not diagnose health or prescribe a pace from one device estimate.",sourceIds:["garmin-vo2-review-2022"],ruleIds:["data.quality"]},
 {id:"polarized-not-universal",topic:"polarized_pyramidal",grade:"A",statement:"Polarized and pyramidal distributions are both used; comparative evidence does not show a universal winner across performance outcomes and populations.",boundary:"PEKI should not force a fixed zone percentage as a medical or scientific law.",sourceIds:["rosenblat-polarized-2025","olivera-polarized-2024"],ruleIds:["intensity.balance"]},
 {id:"80-20-descriptive",topic:"80_20",grade:"B",statement:"An approximately 80/20 easy-to-hard distribution is a commonly described pattern in some endurance cohorts, not a mandatory prescription for each recreational runner.",boundary:"Do not enforce a literal ratio when intensity-zone data or training volume is sparse.",sourceIds:["seiler-intensity-2007","zone-methods-2021"],ruleIds:["intensity.balance"]},
 {id:"progressive-load-individual",topic:"progression",grade:"B",statement:"Progression should reflect the runner's recent tolerance and recovery; observational load-injury findings do not support a universal safe weekly-increase percentage.",boundary:"Never use a fixed 10% rule as a guarantee or increase load automatically when pain is reported.",sourceIds:["load-injury-2025","running-injury-2021"],ruleIds:["load.progression","safety.pain"]},
 {id:"long-run-context",topic:"long_run",grade:"A",statement:"Higher training volume and frequency are associated with marathon performance in pooled cohorts; this does not establish a required universal long-run distance.",boundary:"Set the long run within weekly load, experience, available recovery and event goal.",sourceIds:["long-run-marathon-2020"],ruleIds:["workout.long"]},
 {id:"intervals-individual",topic:"intervals_tempo",grade:"A",statement:"Interval benefits depend on the protocol, baseline fitness and outcome; the evidence does not identify one interval recipe as best for everyone.",boundary:"Use effort-based guidance when individualized threshold pace is unavailable.",sourceIds:["interval-programming-2021"],ruleIds:["workout.quality"]},
 {id:"race-preparation-cautious",topic:"race_preparation",grade:"B",statement:"Shorter race performances can help frame a possible longer-race range, but prediction is uncertain and depends on endurance preparation and conditions.",boundary:"Do not present a predicted marathon or half-marathon finish time as promised or as an individualized prescription without validated inputs.",sourceIds:["race-prediction-2019","half-marathon-2020"],ruleIds:["race.readiness"]},
 {id:"recovery-overtraining",topic:"recovery_overtraining",grade:"A",statement:"Overtraining syndrome is a clinical diagnosis of exclusion; persistent underperformance and fatigue warrant recovery and, where appropriate, professional assessment.",boundary:"PEKI must not diagnose overtraining or make a single wearable metric a diagnosis.",sourceIds:["overtraining-consensus-2013","sleep-consensus-2021"],ruleIds:["recovery.guardrail"]},
 {id:"injury-not-single-factor",topic:"injury_prevention",grade:"A",statement:"Running injury risk is multifactorial and evidence linking individual training parameters to injury is mixed.",boundary:"No mileage rule can guarantee injury prevention; pain that alters movement should stop automated progression.",sourceIds:["running-injury-2021","load-injury-2025"],ruleIds:["safety.pain"]},
 {id:"taper-reduce-load",topic:"taper",grade:"A",statement:"A taper typically reduces training volume before competition while preserving some intensity, but duration and size depend on context.",boundary:"Do not add missed sessions during taper or promise a performance effect for a particular taper length.",sourceIds:["taper-2023"],ruleIds:["plan.taper"]},
 {id:"nutrition-individual",topic:"nutrition_hydration",grade:"A",statement:"Sports nutrition and fluid needs depend on event duration, conditions, tolerance and individual health; guidance should remain general and practical.",boundary:"Avoid medical nutrition prescriptions, supplement claims, and forced drinking; refer to qualified professionals for medical needs.",sourceIds:["nutrition-position-2016","hydration-guideline-2019"],ruleIds:["safety.nutrition"]},
 {id:"adaptive-signal-quality",topic:"adaptive_planning",grade:"A",statement:"Adaptive plans should use multiple signals and account for measurement uncertainty; HRV methods vary and do not justify reacting to every single reading.",boundary:"Require user confirmation for material plan changes and retain the saved plan until an explicit replacement.",sourceIds:["adaptive-hrv-2023","sleep-consensus-2021"],ruleIds:["plan.adaptation","data.quality"]},
 {id:"football-load",topic:"football",grade:"A",statement:"Football contributes substantial intermittent and high-intensity load; combining it with running requires schedule-aware recovery, while the evidence is context-specific.",boundary:"Count football as context for recovery, not as an automatically converted running distance or exact training load.",sourceIds:["football-concurrent-2021","football-concurrent-2024"],ruleIds:["schedule.other_sport"]},
 {id:"pace-no-prescription",topic:"pace_prescription",grade:"H",statement:"PEKI can show arithmetic pace derived from a user-entered race result, but recent race performance is not yet converted into validated individualized training-pace prescriptions.",boundary:"Display no inferred training-pace zones until a separately reviewed algorithm and validation set exist.",sourceIds:["race-prediction-2019"],ruleIds:["pace.current_limit"]},
 {id:"80-20-evidence-boundary",topic:"80_20",grade:"B",statement:"The 80/20 label is a heuristic summary of intensity distribution reports; zone model and session-count versus time-in-zone definitions change the apparent ratio.",boundary:"PEKI must state the measurement basis and leave the ratio unavailable when session data is incomplete.",sourceIds:["seiler-intensity-2007","zone-methods-2021"],ruleIds:["intensity.balance"]}
] as const;

export function validatePekiKnowledgeBase() {
 const ids = new Set<string>();
 const problems: string[] = [];
 for (const source of PEKI_SOURCES) {
   if (ids.has(source.id)) problems.push("duplicate source id: " + source.id);
   ids.add(source.id);
   if (!/^https:\/\//.test(source.url)) problems.push("source must use HTTPS: " + source.id);
   if (!Number.isInteger(source.year) || source.year < 1900) problems.push("invalid source year: " + source.id);
 }
 const claimIds = new Set<string>();
 for (const claim of PEKI_CLAIMS) {
   if (claimIds.has(claim.id)) problems.push("duplicate claim id: " + claim.id);
   claimIds.add(claim.id);
   for (const id of claim.sourceIds) if (!ids.has(id)) problems.push("unknown source " + id + " for " + claim.id);
   if (!claim.statement.trim() || !claim.boundary.trim()) problems.push("claim missing boundary: " + claim.id);
 }
 return { valid: problems.length === 0, problems, version: PEKI_KNOWLEDGE_VERSION, sources: PEKI_SOURCES.length, claims: PEKI_CLAIMS.length };
}
const keywords: Record<KnowledgeTopic, string[]> = {
 periodization:["period","phase","periodization"], zones:["zone","heart rate","threshold"], vo2max:["vo2max","vo2 max"], polarized_pyramidal:["polarized","pyramidal"], "80_20":["80/20","80 20"], progression:["load","progress","volume"], long_run:["long run"], intervals_tempo:["interval","tempo"], race_preparation:["race","marathon","half marathon"], recovery_overtraining:["recovery","fatigue","overtraining"], injury_prevention:["injury","pain"], taper:["taper"], nutrition_hydration:["nutrition","hydration","fuel"], adaptive_planning:["adaptive","adapt"], football:["football","soccer"], pace_prescription:["pace","training pace"]
};
export function retrievePekiKnowledge(query: string, limit = 5) {
 const normalized = query.toLocaleLowerCase();
 const topics = (Object.keys(keywords) as KnowledgeTopic[]).filter(topic => keywords[topic].some(word => normalized.includes(word)));
 return PEKI_CLAIMS.filter(claim => topics.includes(claim.topic)).slice(0, Math.max(0, Math.min(10, limit))).map(claim => ({ claim, sources: PEKI_SOURCES.filter(source => claim.sourceIds.includes(source.id)) }));
}
export function buildPekiKnowledgeContext(input: PekiKnowledgeInput, query: string, limit = 5) {
 const evidence = retrievePekiKnowledge(query, limit);
 const dataQuality = Object.fromEntries(Object.entries(input).map(([key, datum]) => [key, datum && typeof datum === "object" && "quality" in datum ? datum.quality : "missing"]));
 return { knowledgeVersion: PEKI_KNOWLEDGE_VERSION, evidence, dataQuality, advisoryOnly: true as const, changesPlan: false as const };
}
