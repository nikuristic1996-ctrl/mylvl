// Phase 9.5d.8b.4a.1 – Abschlusskorrekturen nach unabhängigem Review. Dokumentationsskript, keine Produktivlogik, kein
// Test (Dateiname passt auf kein `node --test`-Muster). Importiert Engine-Module und das Test-Double read-only, schreibt
// nichts ausser auf stdout. Synthetische Daten aus repro-9-5d8b3/profiles.json.
//
// Abschnitte (jeweils als «reproduziert» = echter Codepfad, «Modell» = vorgeschlagene, NICHT implementierte Regel):
//   p1_1  W22 «5» → W06 «20» (5K-2, 12.06.2026) und alle tatsächlich instanziierten Reduktionsersetzungen
//   p1_2  Mutationsproben: was der bisherige Vektor Λ12 nicht erkennt, was die heutige Dokumentvalidierung erkennt
//   steps Rückstufungen innerhalb einer Vorlage und der Langlauf-Familie (für die Übergangstabelle)
//   p1_3  Undo einer Progression unter «hold» (echter Pfad) und Folge der früheren Regel U-1 (Modell)
//   p1_4  Legacy-Upgrade mit geschütztem Zeitfenster (echter Pfad)
//   p1_5  Kalenderereignisse: was der Server kennt (echter Handler mit Test-Double)
//
// Aufruf (Repository-Root): node --experimental-strip-types --no-warnings docs/scientific-training/repro-9-5d8b4a1/review-corrections-check.mjs
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const sci = (n) => import(join(root, "shared/domain/peki/scientific", n));
const { generateScientificPlan, buildWorkout } = await sci("planner.ts");
const { adaptScientificPlan, previewRevisionUndo } = await sci("adapt.ts");
const { H, TEST_ONLY_CONTEXT, SCIENTIFIC_ENGINE_VERSION } = await sci("config.ts");
const { TEMPLATES, template, longVariants } = await sci("library.ts");
const { workoutsOf, validateScientificRevision, previewScientificUpgrade, basisFingerprint } = await sci("revision.ts");
const { validateScientificDocument } = await sci("planDocument.ts");
const { evaluateSafety } = await sci("safety.ts");
const { handleScientificAction } = await sci("server.ts");
const { generatePekiPlan } = await import(join(root, "shared/domain/peki/pekiEngine.ts"));
const { createScientificDb } = await import(join(root, "tests/support/scientificDbFake.mjs"));

const fx = JSON.parse(readFileSync(join(here, "../repro-9-5d8b3/profiles.json"), "utf8"));
const C = fx.common;
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const canonical = (v) => JSON.stringify(v, (_k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x);
const clone = (x) => structuredClone(x);
const goalOf = (km) => (km === 5 ? "5k" : km === 10 ? "10k" : km < 30 ? "hm" : "m");
const isDemanding = (w) => w.kind !== "race" && (w.scientific?.load === "demanding" || w.scientific?.load === "high");
const readiness = (now, kind) => ({ reportedAt: new Date(Date.parse(now) - 30 * 60_000).toISOString(),
  ...(kind === "reduced" ? { recovery: "normal", complaints: "mild" } : kind === "hold" ? { recovery: "normal", complaints: "affects_running" } : { recovery: "fresh", complaints: "none" }) });
const plan0 = (f) => generateScientificPlan({ profile: f.profile, activities: f.activities, now: C.now, context: TEST_ONLY_CONTEXT, planId: C.planId, createdAt: C.createdAt }).plan;

// ---- Bisheriger Vektor Λ12 (Spezifikation c3c13f7 §2.3) und Codex-Variante Λ13 (Distanz, fehlend = 0) -------------
const TIER = { none: 0, walk: 0, easy: 1, moderate: 2, strides: 3, threshold: 4, fastAerobic: 4, racePace: 5, race: 5 };
const LOAD = { none: 0, low: 1, moderate: 2, demanding: 3, high: 4 };
const DEM = new Set(["moderate", "threshold", "fastAerobic", "racePace", "strides"]);
const L12 = (ws) => {
  const s = ws.flatMap((w) => w.scientific?.segments ?? []);
  const work = s.filter((x) => x.part === "work" && DEM.has(x.zone));
  return [ws.filter((w) => w.scientific?.templateId !== "W01").length, ...[0, 1, 2, 3, 4, 5].map((k) => s.filter((x) => TIER[x.zone] >= k).reduce((a, x) => a + x.seconds, 0)),
    work.length, Math.max(0, ...work.map((x) => x.seconds)), Math.max(0, ...s.map((x) => x.rpe?.[1])), s.reduce((a, x) => a + x.seconds * x.rpe?.[1], 0),
    Math.max(0, ...ws.map((w) => LOAD[w.scientific?.load] ?? 0))];
};
const L13 = (ws) => [...L12(ws), Math.max(0, ...ws.map((w) => w.scientific?.distanceBandKm?.max ?? 0))];
const leq = (a, b) => a.every((x, i) => x <= b[i]);
// Zonenweiser Diagnosevektor ohne Hierarchie (nur Diagnose; kein Vorschlag für eine Produktivformel).
const ZONES = ["walk", "easy", "moderate", "strides", "threshold", "fastAerobic", "racePace", "race", "none"];
const D = (ws) => {
  const s = ws.flatMap((w) => w.scientific?.segments ?? []);
  const work = s.filter((x) => x.part === "work");
  const recs = s.filter((x) => x.part === "recover");
  const firstW = s.findIndex((x) => x.part === "work"), lastW = s.map((x) => x.part).lastIndexOf("work");
  const span = firstW < 0 ? [] : s.slice(firstW, lastW + 1);
  const density = span.length ? span.filter((x) => x.part === "work").reduce((a, x) => a + x.seconds, 0) / span.reduce((a, x) => a + x.seconds, 0) : 0;
  return [...ZONES.map((z) => s.filter((x) => x.zone === z).reduce((a, x) => a + x.seconds, 0)), work.length, Math.max(0, ...work.map((x) => x.seconds)),
    recs.length ? -Math.min(...recs.map((x) => x.seconds)) : -Infinity, density, Math.max(0, ...s.map((x) => x.rpe?.[1])), s.reduce((a, x) => a + x.seconds * x.rpe?.[1], 0),
    Math.max(0, ...ws.map((w) => LOAD[w.scientific?.load] ?? 0))];
};
/** D ohne den Quotienten «Dichte» (Arbeitsanteil): Grundlage der Rückstufungstabelle K3/K4. */
const D2 = (ws) => { const x = D(ws); x.splice(ZONES.length + 3, 1); return x; };

// ---- Geschützte Tage (Spezifikation §2.1: P-a ∪ P-b ∪ P-c), nur aus dem vorherigen Plan ----------------------------
function protectedDays(plan) {
  const set = new Set();
  const goal = goalOf(plan.profile.distanceKm);
  for (let d = addDays(plan.profile.eventDate, -H.taper.value[goal].days); d <= plan.profile.eventDate; d = addDays(d, 1)) set.add(d);
  for (const p of plan.scientific?.phases ?? []) if (p.phase === "taper" || p.phase === "race") for (let d = p.from; d <= p.to; d = addDays(d, 1)) set.add(d);
  for (const w of plan.weeks) if (w.scientific?.deload || (w.scientific?.reasonCodes ?? []).includes("TAPER_PROTECT")) for (let k = 0; k < 7; k += 1) set.add(addDays(w.startsOn, k));
  return set;
}

// ---- MODELL der vorgeschlagenen Übergangsregel (nicht produktiv) ------------------------------------------------------
const rebuild = (w, plan) => buildWorkout({ id: w.id, date: w.date, week: w.week, templateId: w.scientific.templateId, variant: w.scientific.variant,
  status: w.scientific.status, reasons: w.scientific.reasonCodes, pace: plan.scientific.pace, profile: plan.profile });
const deterministic = (w, plan) => { try { return canonical(rebuild(w, plan)) === canonical(w); } catch { return false; } };
const variantIndex = (w) => template(w.scientific.templateId).variants.findIndex((v) => v.key === w.scientific.variant);
const LONG_IDS = new Set(["W07", "W08", "W09", "W10"]);
const TRIGGER_REASONS = [["RECOVERY_REDUCE"], ["SAME_OR_ADJACENT_HARD_DAY", "MATCH_RECOVERY_UNCONFIRMED"], ["DISTANCE_SPIKE_REVIEW"], ["WEEK_BUDGET_REVIEW"]];
/** K-Übergang p → n (beide aus dem vertrauenswürdigen Vorher-/Nachher-Zustand); ctx = serverseitig berechneter Auslöser. */
function transition(p, n, prevPlan, nextPlan, ctx) {
  if (canonical(p) === canonical(n)) return "K0";
  if (!n.scientific || !deterministic(n, nextPlan)) return null;
  const s = n.scientific;
  const level = prevPlan.scientific.basis.level;
  const repl = level === "E" || level === "X" ? "W06" : "W04";
  if (isDemanding(p) && s.templateId === repl && s.variant === "20" && n.id === "sci" + nextPlan.scientific.revision + "-" + n.date + "-w06" &&
      TRIGGER_REASONS.some((r) => canonical(r) === canonical(s.reasonCodes)) && ctx?.reductionTrigger?.(p, s.reasonCodes)) return "K2";
  if (!p.scientific || p.scientific.templateVersion !== s.templateVersion) return null;
  if (p.scientific.templateId === s.templateId && variantIndex(n) < variantIndex(p) && leq(D2([n]), D2([p]))) return "K3";
  if (LONG_IDS.has(p.scientific.templateId) && LONG_IDS.has(s.templateId) && s.durationSeconds < p.scientific.durationSeconds && leq(D2([n]), D2([p]))) return "K4";
  if (ctx?.reference && canonical({ ...ctx.reference(n.date), id: n.id }) === canonical(n)) return "K5";
  return null;
}
/** Tagesklassifikation: unchanged | reduction | increase | not_comparable (Modell). */
function classifyDay(P, N, prevPlan, nextPlan, ctx) {
  if (canonical(P) === canonical(N)) return { verdict: "unchanged", kinds: [] };
  if (N.length > P.length) return { verdict: leq(L12(N), L12(P)) ? "not_comparable" : "increase", kinds: ["ADD"] };
  const kinds = [];
  const free = [...P];
  for (const n of N) {
    const i = free.findIndex((p) => transition(p, n, prevPlan, nextPlan, ctx));
    if (i < 0) return { verdict: leq(L12(N), L12(P)) ? "not_comparable" : "increase", kinds };
    kinds.push(transition(free[i], n, prevPlan, nextPlan, ctx)); free.splice(i, 1);
  }
  if (free.length) kinds.push(...free.map(() => "K1"));
  return { verdict: kinds.every((k) => k === "K0") ? "unchanged" : "reduction", kinds };
}

const out = { schema: "cp-scientific-b2-review-corrections/v1", engineVersion: SCIENTIFIC_ENGINE_VERSION, now: C.now };

// =====================================================================================================================
// P1-1 (a) Codex-Beispiel 5K-2, 12.06.2026 – echter Pfad adaptScientificPlan (Sicherheitszustand «reduced»)
{
  const f = fx.profiles.find((p) => p.id === "5K-2");
  const plan = plan0(f);
  const state = { schemaVersion: 1, plan, history: [] };
  const r = adaptScientificPlan({ state, activities: f.activities, now: C.now, context: TEST_ONLY_CONTEXT, requestId: "rc-5k2", readiness: readiness(C.now, "reduced") });
  const before = workoutsOf(plan).find((w) => w.date === "2026-06-12");
  const after = workoutsOf(r.preview.next.plan).find((w) => w.date === "2026-06-12");
  const dist = (w) => w.scientific.distanceBandKm ?? null;
  out.p1_1_example = {
    reproduced: true, path: "adaptScientificPlan → reduced → easyReplacement", adaptStatus: r.status, safety: r.safety.state,
    before: { id: before.id, template: before.scientific.templateId + " " + before.scientific.variant, seconds: before.scientific.durationSeconds, distanceBandKm: dist(before), load: before.scientific.load },
    after: { id: after.id, template: after.scientific.templateId + " " + after.scientific.variant, seconds: after.scientific.durationSeconds, distanceBandKm: dist(after), load: after.scientific.load, reasons: after.scientific.reasonCodes },
    lambda12Dominated: leq(L12([after]), L12([before])), lambda13MissingAsZeroDominated: leq(L13([after]), L13([before])),
    deterministicBuild: deterministic(after, r.preview.next.plan),
    modelK2: transition(before, after, plan, r.preview.next.plan, { reductionTrigger: () => r.safety.state === "reduced" }),
  };
}

// P1-1 (b) alle tatsächlich instanziierten Reduktions-/Entfernungsübergänge (12 Profile × Prüftage × 4 Auslöser)
{
  const triggers = ["reduced", "hold", "loadSignal", "calendarEventDirectApi"];
  const rows = [];
  const distCase = (p, n) => (p.scientific?.distanceBandKm ? "present" : "missing") + "→" + (n ? (n.scientific?.distanceBandKm ? "present" : "missing") : "removed");
  for (const f of fx.profiles) {
    const base = plan0(f);
    for (let day = addDays(C.localToday, 1); day < f.profile.eventDate; day = addDays(day, 3)) {
      const now = day + "T08:00:00.000Z";
      for (const trig of triggers) {
        const state = { schemaVersion: 1, plan: clone(base), history: [] };
        let events;
        const ws = workoutsOf(state.plan);
        if (trig === "loadSignal") {
          const last = ws.filter((w) => w.date <= day && w.date >= addDays(day, -7) && w.kind !== "race").pop();
          if (!last) continue;
          last.status = "completed"; last.feedback = { rpe: 5, recovery: "tired", pain: "none", savedAt: last.date + "T18:00:00.000Z" };
        }
        if (trig === "calendarEventDirectApi") {
          const target = ws.find((w) => w.date > day && w.date <= addDays(day, 7) && isDemanding(w) && w.status === "planned");
          if (!target) continue;
          events = [{ date: target.date, label: "match", load: "high" }];
        }
        const r = adaptScientificPlan({ state, activities: f.activities, now, context: TEST_ONLY_CONTEXT, requestId: "rc-" + f.id + "-" + day + "-" + trig,
          readiness: readiness(now, trig === "reduced" ? "reduced" : trig === "hold" ? "hold" : "fresh"), ...(events ? { events } : {}) });
        if (!r.preview) continue;
        const prot = protectedDays(state.plan);
        const nextWs = workoutsOf(r.preview.next.plan);
        for (const pr of r.proposals.filter((x) => x.action === "reduce" || x.action === "drop")) {
          const p = ws.find((w) => w.id === pr.workoutId);
          const n = pr.action === "drop" ? null : nextWs.find((w) => w.date === p.date && w.id.startsWith("sci" + r.preview.next.plan.scientific.revision + "-"));
          const P = ws.filter((w) => w.date === p.date && w.kind !== "race"), N = nextWs.filter((w) => w.date === p.date && w.kind !== "race");
          const ctx = { reductionTrigger: () => true };
          const cls = classifyDay(P, N, state.plan, r.preview.next.plan, ctx);
          rows.push({ profile: f.id, level: base.scientific.basis.level, day, trigger: trig, reason: pr.reason, action: pr.action, protectedDay: prot.has(p.date),
            before: p.scientific.templateId + " " + p.scientific.variant, after: n ? n.scientific.templateId + " " + n.scientific.variant : null, distance: distCase(p, n),
            l12: n ? leq(L12([n]), L12([p])) : true, l13zero: n ? leq(L13([n]), L13([p])) : true, deterministic: n ? deterministic(n, r.preview.next.plan) : null, model: cls.verdict, kinds: cls.kinds });
        }
      }
    }
  }
  const uniq = new Map();
  for (const x of rows) uniq.set([x.level, x.reason, x.action, x.before, x.after, x.distance].join("|"), x);
  const count = (pred) => rows.filter(pred).length;
  out.p1_1_instantiated = {
    reproduced: true, note: "Prüftage alle 3 Tage ab 11.06.2026 bis vor dem Wettkampf; calendarEventDirectApi nutzt input.events direkt (der Serverpfad übergibt keine Events, siehe p1_5).",
    occurrences: rows.length, onProtectedDays: count((x) => x.protectedDay),
    byTrigger: Object.fromEntries(triggers.map((t) => [t, count((x) => x.trigger === t)])),
    byDistanceCase: [...new Set(rows.map((x) => x.distance))].sort().map((k) => ({ case: k, n: count((x) => x.distance === k) })),
    lambda12Blocks: count((x) => !x.l12), lambda13MissingAsZeroBlocks: count((x) => !x.l13zero), lambda13BlocksOnProtectedDays: count((x) => !x.l13zero && x.protectedDay),
    nonDeterministicReplacements: count((x) => x.deterministic === false),
    modelVerdicts: Object.fromEntries([...new Set(rows.map((x) => x.model))].map((v) => [v, count((x) => x.model === v)])),
    distinctTransitions: [...uniq.values()].map(({ level, reason, action, before, after, distance, l12, l13zero, model, kinds }) => ({ level, reason, action, before, after, distance, l12, l13zero, model, kinds }))
      .sort((a, b) => (a.reason + a.before + a.after).localeCompare(b.reason + b.before + b.after)),
  };
}

// =====================================================================================================================
// P1-2 Mutationsproben an echten Einheiten: Λ12-Urteil, heutige Dokumentvalidierung, Modell der Übergangsregel
{
  const f = fx.profiles.find((p) => p.id === "10K-1");
  const plan = plan0(f);
  const today = C.localToday;
  const ws = workoutsOf(plan);
  const easy = ws.find((w) => w.scientific?.templateId === "W05" && w.scientific.paceBand);
  const thr = (() => { const w = clone(ws.find((x) => x.kind === "easy" && x.date > today)); return Object.assign(w, buildWorkout({ id: w.id, date: w.date, week: w.week, templateId: "W13", variant: "3x3", status: "active", reasons: [], pace: plan.scientific.pace, profile: plan.profile })); })();
  const probe = (name, p, mutate, description) => {
    const n = clone(p); mutate(n);
    const next = clone(plan);
    for (const wk of next.weeks) wk.workouts = wk.workouts.map((w) => (w.id === p.id ? n : w));
    const prev = clone(plan);
    for (const wk of prev.weeks) wk.workouts = wk.workouts.map((w) => (w.id === p.id ? p : w));
    const doc = validateScientificDocument({ schemaVersion: 1, plan: next, history: [] }, today);
    const l12 = leq(L12([n]), L12([p])) ? (canonical(L12([n])) === canonical(L12([p])) ? "equal (not detected)" : "dominated (counted as reduction)") : "increase detected";
    const m = classifyDay([p], [n], prev, next, { reductionTrigger: () => false });
    return { name, description, lambda12: l12, documentValidation: doc ?? "passes", model: m.verdict };
  };
  const swapZone = (from, to) => (n) => { n.scientific.segments = n.scientific.segments.map((s) => (s.zone === from ? { ...s, zone: to } : s)); };
  out.p1_2_probes = [
    probe("faster_pace_band", easy, (n) => { n.scientific.paceBand = { ...n.scientific.paceBand, min: n.scientific.paceBand.min - 20, max: n.scientific.paceBand.max - 20 }; }, "gleiche Vorlage/Dauer, Pace-Band 20 s/km schneller"),
    probe("pace_band_removed", easy, (n) => { delete n.scientific.paceBand; }, "Pace-Band entfernt (fehlender Wert)"),
    probe("distance_band_added_to_quality", thr, (n) => { n.scientific.distanceBandKm = { min: 6, max: 7 }; n.distanceKm = 6.5; }, "Distanzband bei Qualitätseinheit ergänzt"),
    probe("threshold_to_fastAerobic", thr, swapZone("threshold", "fastAerobic"), "Wechsel threshold → fastAerobic bei gleichen Segmentdauern"),
    probe("threshold_to_racePace", thr, swapZone("threshold", "racePace"), "Wechsel threshold → racePace"),
    probe("shorter_recovery_longer_cooldown", thr, (n) => { const s = n.scientific.segments; s.forEach((x) => { if (x.part === "recover") x.seconds -= 60; }); s[s.length - 1].seconds += 60 * s.filter((x) => x.part === "recover").length; }, "kürzere Pausen (–60 s), Gesamtdauer gleich"),
    probe("segment_order_swapped", thr, (n) => { const s = n.scientific.segments; [s[0], s[s.length - 1]] = [s[s.length - 1], s[0]]; }, "Segmentreihenfolge verändert"),
    probe("legacy_template_version_zone_swap", thr, (n) => { n.scientific.templateVersion = "s3-legacy"; swapZone("threshold", "fastAerobic")(n); }, "älterer templateVersion-String + Zonenwechsel (Segmentgleichheit wird dann nicht geprüft)"),
    probe("unknown_zone", thr, swapZone("threshold", "vo2max"), "unbekannte Zone"),
    probe("missing_rpe", thr, (n) => { n.scientific.segments[2] = { ...n.scientific.segments[2] }; delete n.scientific.segments[2].rpe; }, "fehlende RPE in einem Segment"),
    probe("next_variant_same_template", thr, (n) => Object.assign(n, buildWorkout({ id: n.id, date: n.date, week: n.week, templateId: "W13", variant: "4x3", status: "active", reasons: [], pace: plan.scientific.pace, profile: plan.profile })), "nächste Variante (progress_quality)"),
  ];
  // zweite Einheit am selben Tag (Mehrfacheinheiten)
  {
    const p = easy, n2 = clone(easy); n2.id = easy.id + "-x";
    const prev = clone(plan), next = clone(plan);
    for (const wk of next.weeks) if (wk.workouts.some((w) => w.id === p.id)) wk.workouts.push(n2);
    out.p1_2_probes.push({ name: "second_workout_same_day", description: "zusätzliche Einheit am selben Tag", lambda12: leq(L12([p, n2]), L12([p])) ? "not detected" : "increase detected",
      documentValidation: validateScientificDocument({ schemaVersion: 1, plan: next, history: [] }, today) ?? "passes", model: classifyDay([p], [p, n2], prev, next, {}).verdict });
  }
  // Vorlagenwechsel: wie viele Λ12-«dominierte» Wechsel hängen allein an der Stufenordnung (zonenweise nicht dominiert)?
  const all = TEMPLATES.filter((t) => t.id !== "W24").flatMap((t) => t.variants.map((v) => ({ t, v, w: { kind: t.id === "W24" ? "race" : "x", scientific: { templateId: t.id, segments: v.segments, load: t.load } } })));
  let pairs = 0, l12dom = 0, zoneDom = 0, hierarchyOnly = 0;
  for (const a of all) for (const b of all) {
    if (a.t.id === b.t.id) continue; pairs += 1;
    const x = leq(L12([b.w]), L12([a.w])), z = leq(D([b.w]), D([a.w]));
    if (x) l12dom += 1; if (z) zoneDom += 1; if (x && !z) hierarchyOnly += 1;
  }
  out.p1_2_templateSwitches = { orderedPairs: pairs, lambda12Dominated: l12dom, zoneWiseDominated: zoneDom, dominatedOnlyThroughTierOrder: hierarchyOnly };
}

// =====================================================================================================================
// Rückstufungen (Grundlage K3/K4): innerhalb einer Vorlage (alle geordneten Paare) und Langlauf-Familie je Niveau
{
  const vw = (t, v) => ({ kind: "x", scientific: { templateId: t.id, segments: v.segments, load: t.load } });
  const within = [];
  for (const t of TEMPLATES.filter((x) => x.id !== "W24")) for (let i = 0; i < t.variants.length; i += 1) for (let j = i + 1; j < t.variants.length; j += 1)
    within.push({ from: t.id + ":" + t.variants[j].key, to: t.id + ":" + t.variants[i].key, zoneWiseDominated: leq(D([vw(t, t.variants[i])]), D([vw(t, t.variants[j])])),
      withoutDensityDominated: leq(D2([vw(t, t.variants[i])]), D2([vw(t, t.variants[j])])) });
  const fam = {};
  for (const level of ["E", "X", "I"]) {
    const list = longVariants(level), res = [];
    for (const a of list) for (const b of list) if (b.seconds < a.seconds) {
      const ta = template(a.id), tb = template(b.id);
      const vb = vw(tb, tb.variants.find((v) => v.key === b.key)), va = vw(ta, ta.variants.find((v) => v.key === a.key));
      res.push({ from: a.id + ":" + a.key, to: b.id + ":" + b.key, zoneWiseDominated: leq(D([vb]), D([va])), withoutDensityDominated: leq(D2([vb]), D2([va])) });
    }
    fam[level] = { pairs: res.length, dominated: res.filter((x) => x.zoneWiseDominated).length, withoutDensityDominated: res.filter((x) => x.withoutDensityDominated).length, notDominated: res.filter((x) => !x.withoutDensityDominated) };
  }
  out.stepDowns = { note: "D enthält den Arbeitsanteil (Dichte); D2 ohne Dichte ist die Grundlage der Tabelle K3/K4.",
    withinTemplate: { pairs: within.length, dominatedWithDensity: within.filter((x) => x.zoneWiseDominated).length, dominatedWithoutDensity: within.filter((x) => x.withoutDensityDominated).length,
      notDominatedWithoutDensity: within.filter((x) => !x.withoutDensityDominated).map((x) => x.from + "→" + x.to),
      onlyDensityBlocks: within.filter((x) => x.withoutDensityDominated && !x.zoneWiseDominated).map((x) => x.from + "→" + x.to) }, longRunFamily: fam };
}

/** Kombinierter Eintrag (mehrere Reduktionen unter «reduced»), danach Undo mit verschiedenen aktuellen Zuständen. */
function combined() {
  for (const f of fx.profiles) {
    const base = plan0(f);
    for (let day = addDays(C.localToday, 1); day < f.profile.eventDate; day = addDays(day, 1)) {
      const now = day + "T08:00:00.000Z";
      const state = { schemaVersion: 1, plan: clone(base), history: [] };
      const r = adaptScientificPlan({ state, activities: f.activities, now, context: TEST_ONLY_CONTEXT, requestId: "rc-comb-" + f.id + day, readiness: readiness(now, "reduced") });
      const reds = (r.proposals ?? []).filter((p) => p.action === "reduce");
      if (!r.preview || reds.length < 2) continue;
      const st = r.preview.next, adj = st.plan.adjustments.at(-1).id, later = new Date(Date.parse(now) + 3600_000).toISOString();
      const prot = protectedDays(base);
      const u = (rd) => previewRevisionUndo({ state: st, adjustmentId: adj, activities: f.activities, now: later, context: TEST_ONLY_CONTEXT, requestId: "rc-comb-u", readiness: rd });
      const tired = { reportedAt: new Date(Date.parse(later) - 1800_000).toISOString(), recovery: "tired", complaints: "none" };
      const normal = u(readiness(later, "fresh"));
      const re = normal.ok ? adaptScientificPlan({ state: normal.next, activities: f.activities, now: later, context: TEST_ONLY_CONTEXT, requestId: "rc-comb-re", readiness: tired }) : null;
      const sTired = evaluateSafetyFor(f, tired, later);
      return { profile: f.id, day, units: reds.map((p) => ({ date: p.date, before: p.before, after: p.after, protectedDay: prot.has(p.date) })),
        undo: { hold: u(readiness(later, "hold")).ok ? "allowed" : "rejected", reduced: u(readiness(later, "reduced")).ok ? "allowed" : "rejected", normal: normal.ok ? "allowed" : normal.reason,
          normalWithFatigueCaution: u(tired).ok ? "allowed" : "rejected" },
        fatigueCautionState: sTired, recheckAfterUndoWithFatigueCaution: re ? { status: re.status, growthBlocked: true, reductions: re.proposals.filter((p) => p.action === "reduce").length } : null };
    }
  }
  return null;
}
function evaluateSafetyFor(f, rd, now) { return { state: evaluateSafety({ ...f.profile, readiness: rd }, f.activities, now.slice(0, 10), now).state, fatigueCaution: evaluateSafety({ ...f.profile, readiness: rd }, f.activities, now.slice(0, 10), now).fatigueCaution }; }

// =====================================================================================================================
// P1-3 Undo einer bestätigten Progression (echter Pfad), danach Plan-Check unter «hold» (echter Pfad)
{
  const f = fx.profiles.find((p) => p.id === "10K-1");
  const paces = f.activities.map((a) => a.duration / a.distance).sort((a, b) => a - b);
  const pace = paces[Math.floor(paces.length / 2)];
  let state = { schemaVersion: 1, plan: plan0(f), history: [] };
  let activities = [...f.activities];
  let found = null;
  for (let day = "2026-06-15"; day < f.profile.eventDate && !found; day = addDays(day, 7)) {
    const next = clone(state.plan);
    for (const w of workoutsOf(next)) {
      if (w.kind === "race" || w.date >= day || w.status === "completed") continue;
      w.status = "completed";
      w.feedback = { rpe: (w.scientific?.qualityWorkSeconds ?? 0) > 0 ? 6 : 3, recovery: "normal", pain: "none", savedAt: w.date + "T18:00:00.000Z" };
      const m = Math.round((w.scientific?.durationSeconds ?? 0) / 60);
      activities.push({ id: `rc-${w.id}`, type: "running", date: w.date + "T05:00:00.000Z", duration: m, distance: Math.round(m / pace * 10) / 10, source: "screenshot", validationStatus: "user_confirmed" });
    }
    state = { ...state, plan: next };
    const now = day + "T08:00:00.000Z";
    const a = adaptScientificPlan({ state, activities, now, context: TEST_ONLY_CONTEXT, requestId: "rc-u-" + day, readiness: readiness(now, "fresh") });
    if (a.status === "proposals" && a.preview?.ok) {
      const pq = a.proposals.find((p) => p.action === "progress_quality" && p.after.startsWith("W13"));
      state = a.preview.next;
      if (pq) found = { day, now, proposal: pq };
    }
  }
  const later = new Date(Date.parse(found.now) + 60 * 60_000).toISOString();
  const adjId = state.plan.adjustments[state.plan.adjustments.length - 1].id;
  const undo = (kind) => previewRevisionUndo({ state, adjustmentId: adjId, activities, now: later, context: TEST_ONLY_CONTEXT, requestId: "rc-undo-" + kind, readiness: readiness(later, kind) });
  const uHold = undo("hold"), uReduced = undo("reduced"), uNormal = undo("fresh");
  const restored = workoutsOf(uNormal.next.plan).find((w) => w.id.endsWith("-undo"));
  const current = workoutsOf(state.plan).find((w) => w.date === restored.date);
  // Modell der früheren Regel U-1 («Undo einer Progression immer erlaubt»): der wiederhergestellte Zustand unter hold
  const recheck = adaptScientificPlan({ state: uNormal.next, activities, now: later, context: TEST_ONLY_CONTEXT, requestId: "rc-recheck", readiness: readiness(later, "hold") });
  out.p1_3_undo = {
    reproduced: true, profile: "10K-1", progressionConfirmedOn: found.day, progression: found.proposal.before + " → " + found.proposal.after,
    restoredUnit: restored.scientific.templateId + " " + restored.scientific.variant, restoredDemanding: isDemanding(restored),
    lambda12RestoredLeqCurrent: leq(L12([restored]), L12([current])),
    currentCode: { hold: uHold.ok ? "allowed" : uHold.reason, reduced: uReduced.ok ? "allowed" : uReduced.reason, normal: uNormal.ok ? "allowed" : uNormal.reason },
    formerRuleU1_wouldAllowUnderHold: true,
    recheckOfRestoredStateUnderHold: recheck.proposals.filter((p) => p.workoutId === restored.id).map((p) => p.action + ":" + p.reason),
    combined: combined(),
    codexVariantPair: { from: "W13 3x3", to: "W13 2x3", toDemanding: isDemanding({ kind: "quality", scientific: { load: template("W13").load } }), note: "alle W13-Varianten haben load=high; derselbe Mechanismus" },
  };
}

// =====================================================================================================================
// P1-4 Legacy-Upgrade mit geschütztem Zeitfenster (echter Pfad previewScientificUpgrade + validateScientificRevision)
{
  const f = fx.profiles.find((p) => p.id === "HM-1");
  const event = addDays(C.localToday, 9); // Wettkampf in 9 Tagen: Taperfenster HM (10 Tage) umfasst alle offenen Tage
  const legacyPlan = generatePekiPlan({ eventName: "Legacy HM", eventDate: event, distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced",
    trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: addDays(C.localToday, -60) });
  legacyPlan.planId = C.planId; legacyPlan.createdAt = "2026-04-11T08:00:00.000Z";
  for (const w of workoutsOf(legacyPlan)) if (w.date <= C.localToday) w.status = "completed";
  const legacy = { schemaVersion: 1, plan: legacyPlan, history: [] };
  const res = {};
  for (const kind of ["fresh", "reduced", "hold"]) {
    const r = previewScientificUpgrade({ state: legacy, activities: f.activities, now: C.now, context: TEST_ONLY_CONTEXT, requestId: "rc-up-" + kind, readiness: readiness(C.now, kind) });
    if (!r.ok) { res[kind] = { ok: false, reason: r.reason }; continue; }
    const np = r.next.plan;
    const prot = protectedDays(np);
    const open = workoutsOf(np).filter((w) => w.date > C.localToday && w.kind !== "race");
    const reasons = [...new Set(open.flatMap((w) => w.scientific?.reasonCodes ?? []))].sort();
    res[kind] = { ok: true, validateScientificRevision: validateScientificRevision(legacy, r.next, C.localToday) ?? "passes", legacyHasScientific: Boolean(legacyPlan.scientific),
      newPhases: np.scientific.phases.map((p) => p.phase + ":" + p.from + ".." + p.to), openUnits: open.length, openOnProtectedDays: open.filter((w) => prot.has(w.date)).length,
      demandingWithinHorizon: open.filter((w) => w.date <= addDays(C.localToday, H.reviewHorizonDays.value) && isDemanding(w)).map((w) => w.date + " " + w.scientific.templateId + " " + w.scientific.variant),
      adaptGrowthReasonCodesPresent: reasons.filter((x) => ["QUALITY_PROGRESSION_CANDIDATE", "LONG_RUN_STEP_CANDIDATE"].includes(x)),
      naiveMetadataRuleWouldReject: canonical(legacyPlan.scientific ?? null) !== canonical(np.scientific) };
  }
  // Ein 2.x-Plan kann nicht erneut «upgegradet» werden (Umgehung über Upgrade ausgeschlossen)
  const sciState = { schemaVersion: 1, plan: plan0(f), history: [] };
  const again = previewScientificUpgrade({ state: sciState, activities: f.activities, now: C.now, context: TEST_ONLY_CONTEXT, requestId: "rc-up-again", readiness: readiness(C.now, "fresh") });
  out.p1_4_upgrade = { reproduced: true, eventDate: event, legacyEngine: legacyPlan.engineVersion, results: res, upgradeOfScientificPlan: again.ok ? "allowed" : again.reason };
}

// =====================================================================================================================
// P1-5 Kalender: echter Handler mit Test-Double; direkte API mit Events; aufgezeichnete Fremdsportaktivität
{
  const f = fx.profiles.find((p) => p.id === "5K-2");
  const plan = plan0(f);
  const USER = "00000000-0000-4000-8000-0000000000a1";
  const db = createScientificDb({ userId: USER, now: () => C.now, state: { schemaVersion: 1, plan, history: [] }, activities: f.activities });
  db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
  const call = (body) => handleScientificAction(body, db.deps({ newPlanId: () => C.planId }));
  const withEvents = await call({ action: "preview", kind: "revision", requestId: "rc-cal-000001", clientEngine: SCIENTIFIC_ENGINE_VERSION, events: [{ date: "2026-06-12", label: "match", load: "high" }] });
  const state = { schemaVersion: 1, plan, history: [] };
  const direct = adaptScientificPlan({ state, activities: f.activities, now: "2026-06-11T08:00:00.000Z", context: TEST_ONLY_CONTEXT, requestId: "rc-cal-d", readiness: readiness("2026-06-11T08:00:00.000Z", "fresh"), events: [{ date: "2026-06-12", label: "match", load: "high" }] });
  const football = { id: "rc-football", type: "football", date: "2026-06-11T06:00:00.000Z", duration: 90, source: "manual", validationStatus: "user_confirmed" };
  const recorded = adaptScientificPlan({ state, activities: [...f.activities, football], now: "2026-06-11T08:00:00.000Z", context: TEST_ONLY_CONTEXT, requestId: "rc-cal-r", readiness: readiness("2026-06-11T08:00:00.000Z", "fresh") });
  out.p1_5_calendar = {
    reproduced: true,
    serverRequestWithEvents: { status: withEvents.status, code: withEvents.body?.code ?? withEvents.body?.error ?? null },
    directApiWithEvent: direct.proposals.filter((p) => p.action === "reduce").map((p) => p.date + " " + p.reason),
    recordedFootballTodayDemandingTomorrow: recorded.proposals.filter((p) => p.action === "reduce").map((p) => p.date + " " + p.reason),
    fingerprintChangesWithRecordedFootball: basisFingerprint(f.activities, plan, "2026-06-11") !== basisFingerprint([...f.activities, football], plan, "2026-06-11"),
    profileCalendarFields: { footballDays: plan.profile.footballDays ?? null, footballMatchDays: plan.profile.footballMatchDays ?? null, otherSportDays: plan.profile.otherSportDays ?? null },
  };
}

// =====================================================================================================================
// Deterministischer Aufbau: jede Planer-Einheit der 12 Profile (ohne Rennen) gegen buildWorkout mit der Plan-Pace
{
  let total = 0; const mismatches = [];
  for (const f of fx.profiles) {
    const plan = plan0(f);
    for (const w of workoutsOf(plan).filter((x) => x.kind !== "race" && x.scientific)) { total += 1; if (!deterministic(w, plan)) mismatches.push(f.id + " " + w.id); }
  }
  out.determinism = { plannerUnits: total, nonDeterministic: mismatches.length, examples: mismatches.slice(0, 10) };
}

process.stdout.write(JSON.stringify(out, null, 1) + "\n");
