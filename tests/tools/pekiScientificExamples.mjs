// Phase 9.5d.5: synthetic example plans, legacy engine (production default; 1.3.0 since Running Only) vs. 2.0.0 (server pilot).
// SYNTHETIC ONLY: every profile and activity below is invented; no production account data.
// 2.0.0 plans are computed through the real shared server core (handleScientificAction) with a fixed clock, exactly
// like the Edge Function would (server-side training basis, strict validation, preview → confirm).
// Usage: node --experimental-strip-types tests/tools/pekiScientificExamples.mjs > docs/PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md
import { generatePekiPlan, PEKI_ENGINE_VERSION } from "../../shared/domain/peki/pekiEngine.ts";
import { handleScientificAction } from "../../shared/domain/peki/scientific/server.ts";
import { validateScientificDocument } from "../../shared/domain/peki/scientific/planDocument.ts";
import { deriveObservedTraining } from "../../shared/domain/peki/pekiObservedTraining.ts";
import { pekiAddDays } from "../../shared/domain/peki/pekiRunEligibility.ts";
import { createScientificDb } from "../support/scientificDbFake.mjs";

export const EXAMPLE_NOW = "2027-01-11T07:00:00.000Z"; // Monday, 08:00 Europe/Zurich
export const EXAMPLE_TODAY = "2027-01-11";
const day = (n) => pekiAddDays(EXAMPLE_TODAY, n);

/** Synthetic runs: `perWeek` runs of `minutes` (one long run of `longMinutes`) for `weeks` weeks before today. */
function runs({ weeks = 6, perWeek = 3, minutes = 40, longMinutes = 60, paceSecPerKm = 360, source = "manual", manualCopies = false }) {
  const out = [];
  // Garmin records look like the server sync delivers them (complete summary); manual/screenshot records are user-confirmed.
  const origin = source === "garmin" ? { source: "provider", providerDetails: { dataQuality: "complete" } } : { source };
  for (let w = 0; w < weeks; w++) {
    for (let r = 0; r < perWeek; r++) {
      const duration = r === perWeek - 1 ? longMinutes : minutes;
      const date = day(-(w * 7 + 1 + r * 2)) + "T07:00:00.000Z";
      const distance = Math.round(duration * 60 / paceSecPerKm * 10) / 10;
      out.push({ id: `ex-${w}-${r}`, type: "Running", date, duration, distance, ...origin, validationStatus: "user_confirmed" });
      // The same long run also entered manually (unlinked): the timeline must count it once (no double load).
      if (manualCopies && r === perWeek - 1) out.push({ id: `ex-${w}-${r}-manual`, type: "Running", date, duration, distance, source: "manual", validationStatus: "user_confirmed" });
    }
  }
  return out;
}

export const EXAMPLES = [
  { key: "5k-beginner", title: "5 km, Einsteiger", profile: { eventName: "Synth 5k", eventDate: day(56), distanceKm: 5, currentWeeklyKm: 8, recentLongestKm: 4, experience: "beginner", trainingDays: [1, 3, 6], footballDays: [] },
    activities: runs({ perWeek: 2, minutes: 25, longMinutes: 30, paceSecPerKm: 420 }) },
  { key: "10k-recreational", title: "10 km, Freizeitläufer", profile: { eventName: "Synth 10k", eventDate: day(70), distanceKm: 10, currentWeeklyKm: 22, recentLongestKm: 10, experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [] },
    activities: runs({ perWeek: 3, minutes: 40, longMinutes: 60, paceSecPerKm: 340 }) },
  { key: "hm", title: "Halbmarathon", profile: { eventName: "Synth HM", eventDate: day(84), distanceKm: 21.0975, currentWeeklyKm: 32, recentLongestKm: 15, experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [] },
    activities: runs({ perWeek: 4, minutes: 45, longMinutes: 85, paceSecPerKm: 330 }) },
  { key: "marathon-low-history", title: "Marathon mit wenig Trainingshistorie", profile: { eventName: "Synth M low", eventDate: day(112), distanceKm: 42.195, currentWeeklyKm: 12, recentLongestKm: 7, experience: "beginner", trainingDays: [1, 3, 6], footballDays: [] },
    activities: runs({ weeks: 3, perWeek: 2, minutes: 30, longMinutes: 45, paceSecPerKm: 400 }) },
  { key: "marathon-experienced", title: "Erfahrener Marathonläufer", profile: { eventName: "Synth M exp", eventDate: day(112), distanceKm: 42.195, currentWeeklyKm: 60, recentLongestKm: 28, experience: "pro", trainingDays: [1, 2, 4, 5, 6], footballDays: [] },
    activities: runs({ perWeek: 5, minutes: 55, longMinutes: 140, paceSecPerKm: 300, source: "garmin" }) },
  { key: "marathon-football", title: "Marathon mit historischen Fussballfeldern (Running Only: nicht planungswirksam)", profile: { eventName: "Synth M football", eventDate: day(112), distanceKm: 42.195, currentWeeklyKm: 38, recentLongestKm: 20, experience: "experienced", trainingDays: [1, 3, 6], footballDays: [2, 4], footballMatchDays: [5] },
    activities: runs({ perWeek: 3, minutes: 50, longMinutes: 110, paceSecPerKm: 330 }) },
  { key: "fatigue-complaints", title: "Hohe Müdigkeit / Beschwerden (Halbmarathon)", profile: { eventName: "Synth HM tired", eventDate: day(84), distanceKm: 21.0975, currentWeeklyKm: 32, recentLongestKm: 15, experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [] },
    readiness: { recovery: "very_tired", complaints: "mild" }, activities: runs({ perWeek: 4, minutes: 45, longMinutes: 85, paceSecPerKm: 330 }) },
  { key: "po-marathon-synthetic", title: "Synthetisches PO-Marathonprofil (keine echten Daten)", profile: { eventName: "Synth PO marathon", eventDate: day(140), distanceKm: 42.195, currentWeeklyKm: 35, recentLongestKm: 21, experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [2], performanceResults: [{ distanceKm: 21.0975, timeMinutes: 112, date: day(-60), kind: "race_best", source: "self_reported" }] },
    activities: runs({ perWeek: 4, minutes: 45, longMinutes: 115, paceSecPerKm: 335, source: "garmin", manualCopies: true }) },
];

const minutesOf = (w) => w.scientific ? w.scientific.durationSeconds / 60 : (w.durationMinutes ?? 0);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const legacyPlan = (ex) => generatePekiPlan({ ...ex.profile, otherSportDays: [], performanceResults: ex.profile.performanceResults ?? [],
  observedTraining: deriveObservedTraining(ex.activities, EXAMPLE_TODAY), today: EXAMPLE_TODAY });

export async function scientificExample(ex) {
  const db = createScientificDb({ now: () => EXAMPLE_NOW, activities: ex.activities });
  db.setMode("pilot"); db.setGrant(db.userId, true); db.setOptIn(true);
  const index = EXAMPLES.indexOf(ex) + 1;
  const deps = db.deps({ newPlanId: () => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}` }); // deterministic synthetic UUID
  const preview = await handleScientificAction({ action: "preview", kind: "create", requestId: "example-" + ex.key, clientEngine: "2.0.0",
    profile: ex.profile, ...(ex.readiness ? { readiness: ex.readiness } : {}) }, deps);
  if (preview.body.status !== "preview") return { status: preview.body.status ?? preview.body.error, body: preview.body };
  const confirm = await handleScientificAction({ action: "confirm", requestId: "example-" + ex.key, clientEngine: "2.0.0" }, deps);
  return { status: "saved", state: confirm.body.state, reasons: preview.body.reasons ?? [] };
}

function weekRows(plan, maxWeeks = 6) {
  return plan.weeks.slice(0, maxWeeks).map((week) => {
    const ws = week.workouts;
    const total = ws.reduce((s, w) => s + minutesOf(w), 0);
    const km = ws.reduce((s, w) => s + (w.distanceKm ?? 0), 0);
    const long = ws.filter((w) => w.kind === "long").reduce((m, w) => Math.max(m, minutesOf(w)), 0);
    const longKm = ws.filter((w) => w.kind === "long").reduce((m, w) => Math.max(m, w.distanceKm ?? 0), 0);
    const types = ws.map((w) => w.scientific ? w.scientific.templateId : w.kind).join(", ");
    return { number: week.number, total: Math.round(total), km: Math.round(km * 10) / 10, long: Math.round(long), longKm: Math.round(longKm * 10) / 10, types, count: ws.length };
  });
}

export async function renderExamples() {
  const lines = [];
  lines.push("# PEKI – synthetische Beispielpläne Legacy vs. 2.0.0 (Phase 9.5d.5, Stand Running Only)", "");
  lines.push("> **Nur synthetische Daten.** Alle Profile und Aktivitäten sind erfunden; keine Produktionsdaten. Erzeugt mit",
    "> `node --experimental-strip-types tests/tools/pekiScientificExamples.mjs` (fester Stichtag " + EXAMPLE_TODAY + ", Europe/Zurich).",
    "> 2.0.0 wird über den echten Serverkern (`handleScientificAction`, Vorschau → Bestätigung) berechnet und strukturell geprüft.",
    "> Die Pläne sind **technische Beispiele**, keine fachlich/medizinisch freigegebenen Trainingsempfehlungen.",
    "> Running Only (cp-ro-1): Fussball- und andere Sporttage sind historische Felder und beeinflussen keinen Plan mehr.", "");
  for (const ex of EXAMPLES) {
    lines.push(`## ${ex.title} (\`${ex.key}\`)`, "");
    const p = ex.profile;
    lines.push(`Profil: Ziel ${p.distanceKm} km am ${p.eventDate}, ${p.currentWeeklyKm} km/Woche angegeben, längster Lauf ${p.recentLongestKm} km, Erfahrung \`${p.experience}\`, Lauftage ${JSON.stringify(p.trainingDays)}, Fussball ${JSON.stringify(p.footballDays)}${p.footballMatchDays ? ", Matchtag " + JSON.stringify(p.footballMatchDays) : ""}${ex.readiness ? ", Check-in " + JSON.stringify(ex.readiness) : ""}. Synthetische Aktivitäten: ${ex.activities.length} Einträge${ex.activities.some((a) => a.id.endsWith("-manual")) ? " (davon " + ex.activities.filter((a) => a.id.endsWith("-manual")).length + " manuelle Doppelerfassungen von Garmin-Läufen, die nur einmal zählen dürfen)" : ""} (letzte ${Math.max(...ex.activities.map((a) => Math.ceil((Date.parse(EXAMPLE_NOW) - Date.parse(a.date)) / 864e5)))} Tage).`, "");
    const legacy = legacyPlan(ex);
    const sci = await scientificExample(ex);
    lines.push(`**Legacy (Produktionsstandard):** ${legacy.weeks.length} Wochen, Engine ${PEKI_ENGINE_VERSION}.`, "");
    lines.push("| Woche | Einheiten | km (geplant) | Long Run (km) | Typen |", "|---|---|---|---|---|");
    for (const r of weekRows(legacy)) lines.push(`| ${r.number} | ${r.count} | ${r.km} | ${r.longKm} | ${r.types} |`);
    lines.push("");
    if (sci.status !== "saved") {
      lines.push(`**2.0.0 (Serverpilot):** kein Plan – Status \`${sci.status}\`${sci.body?.reasons ? ", Gründe: " + sci.body.reasons.join(", ") : ""}${sci.body?.missing ? ", fehlt: " + sci.body.missing.join(", ") : ""}${sci.body?.safety ? ", Sicherheitszustand: " + sci.body.safety.state : ""}.`, "");
      continue;
    }
    const plan = sci.state.plan;
    const violation = validateScientificDocument(sci.state, EXAMPLE_TODAY);
    lines.push(`**2.0.0 (Serverpilot):** ${plan.weeks.length} Wochen, Policy \`${plan.scientific.policy}\`, strukturelle Prüfung: ${violation ? "FEHLER " + violation : "bestanden"}. Gründe: ${sci.reasons.join(", ") || "–"}.`, "");
    lines.push("| Woche | Einheiten | Minuten | Long Run (min) | Vorlagen (W-Katalog) |", "|---|---|---|---|---|");
    for (const r of weekRows(plan)) lines.push(`| ${r.number} | ${r.count} | ${r.total} | ${r.long} | ${r.types} |`);
    lines.push("");
    const first = plan.weeks.flatMap((w) => w.workouts).filter((w) => w.date >= EXAMPLE_TODAY).slice(0, 4);
    lines.push("Erste Einheiten (Struktur, CP-RPE, Pace-Band, Begründung):", "");
    for (const w of first) {
      const s = w.scientific;
      const segs = s.segments.map((g) => `${g.part} ${Math.round(g.seconds / 60)}′ RPE ${g.rpe[0]}–${g.rpe[1]}`).join(" · ");
      const band = s.paceBand ? `${mmss(s.paceBand.min)}–${mmss(s.paceBand.max)} min/km (${s.paceBand.source})` : "kein Pace-Band (RPE-gesteuert)";
      lines.push(`- ${w.date} ${s.templateId} ${s.variant}: ${Math.round(s.durationSeconds / 60)} min, Belastung ${s.load}, Qualität ${Math.round(s.qualityWorkSeconds / 60)} min; ${segs}; ${band}; Gründe ${s.reasonCodes.join(", ") || "–"}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) process.stdout.write(await renderExamples() + "\n");
