// Phase 9.5d.8b.2a: tool for the deterministic running-core comparison matrix (tests/support/runningCoreMatrix.mjs).
//
//   Regenerate the golden record from an unmodified checkout of the comparison base (never from the working tree under
//   test); the tool refuses a checkout whose HEAD is not the base commit or that has local changes:
//     git worktree add --detach /tmp/peki-base 9e7d2df46844b1a09a067b622f70ff4a8becead3   # Running Only base (before: 4355491)
//     node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --write /tmp/peki-base
//   Compare this repository case by case with another checkout and print the first differing path per case:
//     node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --diff /tmp/peki-base
//   Attribute deviations to ONE documented fix by counter-check: <fix checkout> is the base commit plus only that fix
//   (local diff in the given files). A differing case is recorded under <reason id> only if this repository's output is
//   byte-identical to the fix checkout's output; any other difference is reported as unexplained and nothing is written.
//     node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --record-deviations /tmp/peki-base "<reason id>" /tmp/peki-base-fix
//   Running Only (cp-ro-1): classify every difference against the unmodified base (version masks, S-1, S-2, input
//   cleanup; S-3 via legacy adaptation cases), write the deviation record and the report. Fails on anything unexplained:
//     node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --running-only /tmp/peki-base
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { buildRunningCoreMatrix, caseSummary, firstDifference, matrixRecord, MATRIX_BASE_COMMIT, sha256 } from "../support/runningCoreMatrix.mjs";
import { compareRunningOnly, legacyAdaptationS3, MASKS } from "../support/runningOnlyCompare.mjs";

const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trimEnd();
/** Proves that `dir` is the base commit; returns the list of locally changed files (empty = unmodified). */
function checkoutAtBase(dir) {
  const head = git(dir, "rev-parse", "HEAD");
  if (head !== MATRIX_BASE_COMMIT) { console.error(`${dir}: HEAD ${head} is not the base ${MATRIX_BASE_COMMIT}`); process.exit(2); }
  return git(dir, "status", "--porcelain", "--untracked-files=all").split("\n").filter(Boolean);
}

export const GOLDEN = new URL("../fixtures/peki-running-core-matrix.golden.json", import.meta.url);
export const DEVIATIONS = new URL("../fixtures/peki-running-core-matrix.deviations.json", import.meta.url);
const [mode, root, reasonId, fixRoot] = process.argv.slice(2);
if (!root || !["--write", "--diff", "--record-deviations", "--running-only"].includes(mode) || (mode === "--record-deviations" && !(reasonId && fixRoot))) {
  console.error("usage: --write <base checkout> | --diff <other checkout> | --record-deviations <base checkout> <reason id> <base+fix checkout> | --running-only <base checkout>"); process.exit(2);
}
export const RUNNING_ONLY_REASONS = {
  version: "Version metadata only (E-RO3): legacy engine 1.1.0 → 1.3.0, the audit marker scope \"cp-ro-1\" in revision/undo/upgrade change entries, the removed \"N hard-sport day(s)\" part of the legacy load explanation and the digests derived from that content. Identical after these masks; no training content changed.",
  "S-1": "Scientific calendar without sport days (E-RO1): football training, matches, other sport days and adaptation events no longer block or shorten days. The output is identical (after the version masks) to the unmodified base computed WITHOUT the case's sport fields and events.",
  "S-2": "Legacy plan without sport days (E-RO1): no progression deduction (distinct footballDays ∪ otherSportDays × 5 %, at most 18 %; footballMatchDays alone never counted) and no run-day exclusion or reordering next to sport days. Identical (after the version masks) to the unmodified base computed WITHOUT the sport fields; alsoS1 marks cases whose upgrade preview changed as well.",
  "input-cleanup": "Legacy input cleanup (L-3): the base refused the input (\"Keep at least two training days clear of football or other hard sport.\"); Running Only accepts it and produces exactly the base result for the same input without sport fields.",
};

if (mode === "--write") {
  const changed = checkoutAtBase(root);
  if (changed.length) { console.error(`${root} has local changes, refusing to write the golden record:\n${changed.join("\n")}`); process.exit(2); }
  const record = matrixRecord(await buildRunningCoreMatrix(root));
  record.generatedFrom = { commit: MATRIX_BASE_COMMIT, unmodified: true, engineModulesFrom: "base checkout", matrixDefinition: "tests/support/runningCoreMatrix.mjs (this repository)" };
  writeFileSync(GOLDEN, JSON.stringify(record, null, 1) + "\n");
  console.log("golden written from unmodified base checkout", record.counts);
} else if (mode === "--record-deviations") {
  if (checkoutAtBase(root).length) { console.error(`${root} must be the unmodified base`); process.exit(2); }
  const fixChanges = checkoutAtBase(fixRoot);
  if (!fixChanges.length) { console.error(`${fixRoot} has no local fix`); process.exit(2); }
  const [mine, base, fix] = [await buildRunningCoreMatrix(), await buildRunningCoreMatrix(root), await buildRunningCoreMatrix(fixRoot)];
  const baseById = new Map(base.map((c) => [c.id, c]));
  const fixById = new Map(fix.map((c) => [c.id, c]));
  const file = existsSync(DEVIATIONS) ? JSON.parse(readFileSync(DEVIATIONS, "utf8")) : { reasons: {}, cases: {} };
  if (!file.reasons[reasonId]) { console.error(`add a description for "${reasonId}" to reasons in ${DEVIATIONS.pathname} first`); process.exit(2); }
  const explained = [], unexplained = [];
  for (const c of mine) {
    const o = baseById.get(c.id);
    const d = o && firstDifference(c.output, o.output);
    if (!d) continue;
    const viaFix = fixById.get(c.id);
    if (!viaFix || firstDifference(c.output, viaFix.output)) { unexplained.push(c.id); continue; }
    explained.push({ c, o, d });
  }
  if (unexplained.length) { console.error(`${unexplained.length} differences are not reproduced by ${fixRoot} (${fixChanges.join(", ")}):\n${unexplained.join("\n")}`); process.exit(1); }
  for (const { c, o, d } of explained) {
    if (file.cases[c.id] && file.cases[c.id].reason !== reasonId) continue; // keep earlier, differently explained deviations
    file.cases[c.id] = { reason: reasonId, baseSha256: sha256(JSON.stringify(o.output)), sha256: sha256(JSON.stringify(c.output)),
      firstDifference: d.path, base: caseSummary(o), now: caseSummary(c) };
  }
  file.attribution = { ...(file.attribution ?? {}), [reasonId]: { counterCheck: `base ${MATRIX_BASE_COMMIT} + only: ${fixChanges.map((l) => l.slice(3)).join(", ")}`, reproduced: explained.length } };
  writeFileSync(DEVIATIONS, JSON.stringify(file, null, 1) + "\n");
  console.log(`${explained.length} deviations recorded for ${reasonId}, all reproduced by the counter-check checkout`);
} else if (mode === "--running-only") {
  if (checkoutAtBase(root).length) { console.error(`${root} must be the unmodified base`); process.exit(2); }
  const result = await compareRunningOnly(root);
  const s3 = await legacyAdaptationS3(root);
  const unexplained = Object.entries(result.cases).filter(([, c]) => c.reason === "unexplained");
  if (unexplained.length) { console.error(`${unexplained.length} unexplained differences:\n${unexplained.map(([id, c]) => id + " " + c.firstDifference).join("\n")}`); process.exit(1); }
  if (!s3.every((r) => r.baseAction === "account_for_sport" && r.headEqualsBaseWithoutSport)) { console.error("S-3 not reproduced", s3); process.exit(1); }
  const file = { base: MATRIX_BASE_COMMIT, reasons: RUNNING_ONLY_REASONS, masks: MASKS, counts: result.counts,
    history: "The 91 RC-08 deviations of Phase 9.5d.8b.2a (base 435549157ad870156b0f7c3f198b4849ffbbbdc7) are part of the new base 9e7d2df and therefore no longer deviations.",
    s3, cases: result.cases };
  writeFileSync(DEVIATIONS, JSON.stringify(file, null, 1) + "\n");
  writeFileSync(new URL("../../docs/scientific-training/CP_SCIENTIFIC_RUNNING_ONLY_GOLDEN.md", import.meta.url), runningOnlyReport(file));
  console.log("running-only deviations recorded", result.counts);
} else {
  const [mine, other] = [await buildRunningCoreMatrix(), await buildRunningCoreMatrix(root)];
  const byId = new Map(other.map((c) => [c.id, c]));
  let differences = 0;
  for (const c of mine) {
    const o = byId.get(c.id);
    if (!o) { differences += 1; console.log("only here:", c.id); continue; }
    byId.delete(c.id);
    const d = firstDifference(c.output, o.output);
    if (d) { differences += 1; console.log(c.id, d.path, JSON.stringify(d.a)?.slice(0, 120), "≠", JSON.stringify(d.b)?.slice(0, 120)); }
  }
  for (const id of byId.keys()) { differences += 1; console.log("only there:", id); }
  console.log(`${mine.length} cases, ${differences} differences`);
  process.exit(differences ? 1 : 0);
}

/** Markdown report of the Running Only comparison (generated, do not edit by hand). */
function runningOnlyReport(file) {
  const rows = Object.entries(file.cases);
  const kinds = ["plan", "adapt", "upgrade"];
  const groupBy = (f) => { const m = {}; for (const [id, c] of rows) { const k = f(id, c); m[k] = (m[k] ?? 0) + 1; } return m; };
  const byReasonKind = groupBy((id, c) => c.reason + " · " + id.split("|")[0]);
  const byVariant = groupBy((id, c) => c.reason + " · " + (id.startsWith("adapt|") ? id.split("|")[3] : id.split("|")[2]));
  const sci = rows.map(([, c]) => c.comparison.scientificLoad).filter(Boolean);
  const range = (key) => { const v = sci.map((d) => d[key]); return v.length ? `${Math.min(...v)} … ${Math.max(...v)}` : "–"; };
  const legacy = rows.filter(([, c]) => c.comparison.legacy?.base && c.comparison.legacy?.head && c.reason === "S-2");
  const lrange = (key) => { const v = legacy.map(([, c]) => Math.round((c.comparison.legacy.head[key] - c.comparison.legacy.base[key]) * 10) / 10); return v.length ? `${Math.min(...v)} … ${Math.max(...v)}` : "–"; };
  const proposals = groupBy((id, c) => c.comparison.proposals ? `${c.comparison.proposals.base || "–"} → ${c.comparison.proposals.head || "–"}` : "n/a");
  const versionLoad = rows.filter(([, c]) => c.reason === "version").every(([, c]) => !c.comparison.scientificLoad || Object.entries(c.comparison.scientificLoad).every(([k, v]) => typeof v === "boolean" ? v : v === 0));
  const table = (obj) => Object.entries(obj).sort().map(([k, v]) => `| ${k} | ${v} |`).join("\n");
  return `# Coach Peki – Running Only: Golden-Vergleich gegen die unveränderte Basis

> Generiert mit \`node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --running-only <Basis-Checkout>\`.
> Nicht von Hand bearbeiten. Nur synthetische Daten. Basis: \`${file.base}\` (main vor der Umsetzung, unverändert).

## Methode

- Matrix: 4 Distanzen × 7 Varianten × 3 Trainingsbasen × 3 Check-in-Zustände = 252 Profile; je Profil Plan, Anpassung
  und Legacy-Upgrade (756 Fälle). Das Golden wurde aus einem unveränderten Checkout der Basis erzeugt.
- Jede Abweichung wird gegen eine **Gegenprobe** geprüft: dieselbe Basis, aber **ohne** die Sportfelder und Ereignisse des
  Falls. Erklärt ist eine Abweichung nur, wenn der neue Stand exakt dieser Gegenprobe entspricht (nach den Masken unten)
  oder sich nur in Versionsmetadaten unterscheidet. Alles andere bricht ab («unexplained»): **0 Fälle**.
- Masken (auf beide Seiten, sonst keine Normalisierung):
${file.masks.map((m) => "  - " + m).join("\n")}

## Ergebnis

| Klasse | Fälle |
|---|---|
${table(file.counts)}

Klassen: S-1 = Scientific-Kalender ohne Sporttage/Ereignisse, S-2 = Legacy-Plan ohne Abschlag und ohne
Sporttag-Ausschluss, input-cleanup = früher abgelehnte Legacy-Eingabe (L-3), version = nur Versionsmetadaten.
Entfernte Anzeigeinformationen (Hinweise, Erklärungen) sind UI-Text und nicht Teil der Engine-Ausgabe; sie sind in den
UI-Tests belegt. «Sonstiges»: keine.

### Nach Klasse und Pfad

| Klasse · Pfad | Fälle |
|---|---|
${table(byReasonKind)}

### Nach Klasse und Variante

| Klasse · Variante | Fälle |
|---|---|
${table(byVariant)}

Profile **ohne** Multisport (Variante \`none\`): Pläne unverändert; Anpassungen nur mit Versionsmarker oder im Szenario mit
früherem Ereignis \`other_sport\` (S-1); Upgrades nur Version.

## Last- und Sicherheitsvergleich (Basis → neu, nur abweichende Fälle)

Scientific (Plan, Anpassungsvorschau, Upgrade-Vorschau), Spannweite der Differenzen:

| Grösse | Spannweite |
|---|---|
| Gesamtdauer (s) | ${range("totalSeconds")} |
| Spitzenwoche (s) | ${range("peakWeekSeconds")} |
| längster Long Run (s) | ${range("longestLongRunSeconds")} |
| Qualitätseinheiten | ${range("qualitySessions")} |
| Qualitätsarbeit (s) | ${range("qualityWorkSeconds")} |
| max. RPE | ${range("maxRpe")} |
| fordernde/hohe Einheiten | ${range("demandingSessions")} |
| Pace-Basis gleich | ${sci.every((d) => d.paceBasisEqual) ? "in allen Fällen" : "NEIN"} |
| Sicherheitszustand gleich | ${sci.every((d) => d.safetyEqual) ? "in allen Fällen" : "NEIN"} |

Legacy-Pläne (S-2), Differenzen neu − Basis:

| Grösse | Spannweite |
|---|---|
| Summe Wochen-km | ${lrange("totalKm")} |
| Spitzenwoche km | ${lrange("peakKm")} |
| längster Long Run km | ${lrange("longestKm")} |
| Qualitätseinheiten | ${lrange("quality")} |
| berechnete Spitze km | ${lrange("calculatedPeakKm")} |

Versionsfälle ohne jede Laständerung: ${versionLoad ? "ja" : "NEIN"}.

Höhere Werte sind die erwartete Folge des Wegfalls der sportartspezifischen Schutzmechanismen S-1/S-2 (PO-Entscheid
E-RO1, Restrisiko akzeptiert). Deload, Taper, Renntagschutz, Abstand harter Läufe, Sicherheitszustände und Check-in-Regeln
sind in der Gegenprobe enthalten: der neue Stand entspricht exakt der unveränderten Basis ohne Sportfelder.

### Anpassungsvorschläge (Basis → neu)

| Vorschläge | Fälle |
|---|---|
${table(proposals)}

## S-3 (Legacy-Anpassung, Regelversion 6.10.9.2 → 6.11.0)

| Distanz | Aktivität | Basis | neu | neu = Basis ohne Aktivität |
|---|---|---|---|---|
${file.s3.map((r) => `| ${r.goal} | ${r.type} | ${r.baseAction} | ${r.headAction} | ${r.headEqualsBaseWithoutSport ? "ja" : "NEIN"} |`).join("\n")}

Masken für S-3: Regelversion, Eingabe-Fingerabdruck und daraus abgeleiteter Idempotenzschlüssel (enthalten die Aktivität).

## Historie

${file.history}
`;
}
