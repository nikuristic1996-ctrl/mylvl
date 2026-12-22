// Phase 9.5d.8b.4a.1 – Dokumentationsskript (keine Produktivlogik, kein Test). Prüft den in der B-2-Spezifikation
// vorgeschlagenen Belastungsvektor Λ (§2.3) gegen die ECHTE Vorlagenbibliothek (library.ts, read-only):
//   1. Jede heutige Sicherheits-/Lastsignal-/Kalenderersetzung (W06 «20» bei E/X, W04 «20» bei I, adapt.ts) wird von
//      jeder fordernden Vorlagen-Variante dominiert → B-2 blockiert keine heutige Reduktion.
//   2. Jede nächsthöhere Variante derselben Vorlage (progress_quality / progress_long) wird als Erhöhung erkannt,
//      auch bei gleicher Dauer (z. B. W22 «5» → «7»).
//   3. Zählung aller geordneten Vorlagenwechsel-Paare: wie viele wären als Erhöhung erkannt.
// Keine Schwellenwerte, keine Toleranz: komponentenweiser Vergleich (≤).
// Aufruf (Repository-Root): node --experimental-strip-types --no-warnings docs/scientific-training/repro-9-5d8b4a1/load-vector-check.mjs
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const { TEMPLATES } = await import(join(root, "shared/domain/peki/scientific/library.ts"));
const { SCIENTIFIC_ENGINE_VERSION, SCIENTIFIC_TEMPLATES_VERSION } = await import(join(root, "shared/domain/peki/scientific/config.ts"));

// Intensitätsstufen: reine Ordnung der vorhandenen Zonen, kein Trainingsparameter.
const TIER = { none: 0, walk: 0, easy: 1, moderate: 2, strides: 3, threshold: 4, fastAerobic: 4, racePace: 5, race: 5 };
const LOAD = { none: 0, low: 1, moderate: 2, demanding: 3, high: 4 };
const DEMANDING = new Set(["moderate", "threshold", "fastAerobic", "racePace", "strides"]);
const NAMES = ["count", "sec>=T0", "sec>=T1", "sec>=T2", "sec>=T3", "sec>=T4", "sec>=T5", "workReps", "maxWorkSegmentSec", "maxRpe", "rpeSeconds", "loadRank"];
const vec = (t, v) => {
  const s = v.segments;
  const cum = [0, 1, 2, 3, 4, 5].map((k) => s.filter((x) => TIER[x.zone] >= k).reduce((a, x) => a + x.seconds, 0));
  return [t.id === "W01" ? 0 : 1, ...cum, s.filter((x) => x.part === "work" && DEMANDING.has(x.zone)).length,
    Math.max(0, ...s.filter((x) => x.part === "work" && DEMANDING.has(x.zone)).map((x) => x.seconds)),
    Math.max(0, ...s.map((x) => x.rpe[1])), s.reduce((a, x) => a + x.seconds * x.rpe[1], 0), LOAD[t.load]];
};
const dominated = (a, b) => a.every((x, i) => x <= b[i]); // a ≤ b komponentenweise
const increased = (a, b) => NAMES.filter((_, i) => a[i] > b[i]);
const all = TEMPLATES.filter((t) => t.id !== "W24").flatMap((t) => t.variants.map((v) => ({ id: t.id + ":" + v.key, t, v, x: vec(t, v) })));
const pick = (id) => all.find((e) => e.id === id);

const replacements = ["W06:20", "W04:20"].map(pick);
const demanding = all.filter((e) => e.t.load === "demanding" || e.t.load === "high");
const safety = { pairs: 0, notDominated: [] };
for (const r of replacements) for (const d of demanding) { safety.pairs += 1; if (!dominated(r.x, d.x)) safety.notDominated.push({ replacement: r.id, replaced: d.id, increased: increased(r.x, d.x) }); }

const steps = [];
for (const t of TEMPLATES.filter((x) => x.id !== "W24")) for (let i = 0; i + 1 < t.variants.length; i += 1) {
  const a = vec(t, t.variants[i]), b = vec(t, t.variants[i + 1]);
  steps.push({ from: t.id + ":" + t.variants[i].key, to: t.id + ":" + t.variants[i + 1].key, detectedAsIncrease: !dominated(b, a), increased: increased(b, a), sameDuration: a[1] === b[1] });
}
let switchPairs = 0, switchIncrease = 0;
for (const a of all) for (const b of all) { if (a.t.id === b.t.id) continue; switchPairs += 1; if (!dominated(b.x, a.x)) switchIncrease += 1; }

const out = { schema: "cp-scientific-load-vector-check/v1", engineVersion: SCIENTIFIC_ENGINE_VERSION, templatesVersion: SCIENTIFIC_TEMPLATES_VERSION,
  components: NAMES, safetyReplacements: safety,
  variantSteps: { total: steps.length, detected: steps.filter((s) => s.detectedAsIncrease).length, sameDurationDetected: steps.filter((s) => s.sameDuration && s.detectedAsIncrease).map((s) => s.from + "→" + s.to), undetected: steps.filter((s) => !s.detectedAsIncrease) },
  templateSwitches: { orderedPairs: switchPairs, detectedAsIncreaseOrIncomparable: switchIncrease, dominatedAllowed: switchPairs - switchIncrease } };
process.stdout.write(JSON.stringify(out, null, 1) + "\n");
