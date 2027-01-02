/**
 * Geometry-first metric extraction for fitness-app screenshots.
 *
 * Input: Tesseract word boxes (optionally with symbol boxes). Output: metric
 * values bound to the label they visually belong to. The module is pure and
 * browser-independent so it can be unit-tested with synthetic word boxes.
 *
 * Design (independent of any particular app):
 *  1. Numeric words are rebuilt from symbol boxes: icon glyphs that are much
 *     smaller than the digits (e.g. an elevation triangle read as "4") and
 *     hallucinated glyphs that overlap both neighbours are removed; numeric
 *     fragments split by wide glyph spacing ("1" + "3,21") are re-joined only
 *     when they share a baseline and font size.
 *  2. Labels are found with a bilingual (DE/EN) vocabulary on word phrases.
 *     Modifiers such as "max", "best" or "schnellste" turn a label into a
 *     decoy that still consumes its value, so maxima/records are never
 *     promoted to averages or totals.
 *  3. Labels and values are paired by a one-to-one assignment over
 *     geometric costs (same column above/below, or same row to the right).
 *     The dominant card direction (value above vs. below label) is inferred
 *     per screenshot, so no app-specific coordinates are used.
 */

export type OcrBox = { x0: number; y0: number; x1: number; y1: number };
export type OcrSymbol = { text: string; confidence: number; bbox: OcrBox };
export type OcrLayoutWord = { text: string; confidence: number; bbox: OcrBox; symbols?: OcrSymbol[] };

export type LayoutField = "distance" | "duration" | "pace" | "heartRate" | "calories" | "elevation" | "cadence" | "power" | "exertion" | "steps";
export type DurationKind = "training" | "moving" | "elapsed" | "total" | "unknown";
export type CalorieKind = "resting" | "active" | "total" | "unspecified";

type Label = {
  field: LayoutField; variant: string; decoy: boolean; text: string;
  box: OcrBox; height: number; row: number; max?: boolean;
};
type ValueCell = {
  text: string; box: OcrBox; height: number; row: number; confidence: number;
  number?: number; numberText?: string; groupedInteger?: number; unit: string; unitUnknown: boolean;
  clock?: number[]; paceSeconds?: number; paceUnit?: "km" | "mi"; hmsSeconds?: number; trailingWord?: string;
};

export type LayoutValue = {
  field: LayoutField; variant: string; label: string; text: string; confidence: number;
  relation: "above" | "below" | "right";
  /** Parsed value: number for scalar metrics, seconds for pace/duration. */
  value: number; unit?: string; unitUnknown?: boolean; clockParts?: number[];
  exertionWord?: string;
};

export type LayoutReading = {
  values: LayoutValue[];
  /** Fields whose label was found (decoys excluded), whether or not a value was paired. */
  labelledFields: string[];
  rowsText: string;
  /** rowsText without split-table and zone rows: their numbers describe a part of the session, never the session. */
  summaryText: string;
  /** Value of an explicitly labelled maximum heart rate. */
  maxHeartRate?: number;
};

const MONTHS = /^(?:jan(?:uar|uary)?|feb(?:ruar|ruary)?|m(?:a|ä)r(?:z|ch)?|apr(?:il)?|ma(?:i|y)|jun(?:i|e)?|jul(?:i|y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|o[ck]t(?:ober)?|nov(?:ember)?|de[cz](?:ember)?)\.?,?$/i;

export function normalizeLabelText(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").toLocaleLowerCase()
    .replace(/[øØ⌀∅@]/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}

type VocabEntry = { phrase: string; field: LayoutField; variant: string; decoy?: boolean };
const vocab: VocabEntry[] = [
  ...["distanz", "distance", "strecke", "gesamtstrecke", "total distance", "entfernung"].map((phrase) => ({ phrase, field: "distance" as const, variant: "" })),
  ...["trainingszeit", "exercise time", "workout time", "trainingsdauer"].map((phrase) => ({ phrase, field: "duration" as const, variant: "training" })),
  ...["bewegungszeit", "moving time", "aktive zeit", "active time"].map((phrase) => ({ phrase, field: "duration" as const, variant: "moving" })),
  ...["verstrichene zeit", "elapsed time"].map((phrase) => ({ phrase, field: "duration" as const, variant: "elapsed" })),
  ...["gesamtzeit", "total time"].map((phrase) => ({ phrase, field: "duration" as const, variant: "total" })),
  ...["zeit", "time", "dauer", "duration"].map((phrase) => ({ phrase, field: "duration" as const, variant: "unknown" })),
  ...["pace", "tempo", "durchschn tempo", "durchschnittstempo", "durchschnittliche pace", "durchschnittspace", "avg pace", "average pace", "durchschn pace"].map((phrase) => ({ phrase, field: "pace" as const, variant: "" })),
  ...["herzfrequenz", "heart rate", "hf", "hr", "puls", "durchschn hf", "durchschn herzfrequenz", "durchschnittliche herzfrequenz", "avg heart rate", "average heart rate", "avg hr"].map((phrase) => ({ phrase, field: "heartRate" as const, variant: "" })),
  ...["ruhekalorien", "ruheenergie", "resting calories", "resting energy"].map((phrase) => ({ phrase, field: "calories" as const, variant: "resting" })),
  ...["aktivkalorien", "aktivitatskilokalorien", "aktivitatskalorien", "aktive kalorien", "aktive kilokalorien", "active calories", "active kilocalories", "activity calories", "active energy", "aktive energie", "aktivitatsenergie"].map((phrase) => ({ phrase, field: "calories" as const, variant: "active" })),
  ...["gesamtkilokalorien", "gesamtkalorien", "total calories", "total kilocalories", "gesamtenergie"].map((phrase) => ({ phrase, field: "calories" as const, variant: "total" })),
  ...["kalorien", "calories", "energie", "energy", "kilokalorien", "kilocalories"].map((phrase) => ({ phrase, field: "calories" as const, variant: "unspecified" })),
  ...["hohengewinn", "hohenzunahme", "hohenmeter", "anstieg", "aufstieg", "elevation gain", "elevation", "ascent", "total ascent", "elev gain"].map((phrase) => ({ phrase, field: "elevation" as const, variant: "" })),
  ...["abstieg", "hohenverlust", "descent", "elevation loss", "total descent"].map((phrase) => ({ phrase, field: "elevation" as const, variant: "", decoy: true })),
  ...["schrittfrequenz", "kadenz", "cadence", "avg cadence", "average cadence", "step rate", "laufkadenz", "durchschn kadenz", "durchschn schrittfrequenz"].map((phrase) => ({ phrase, field: "cadence" as const, variant: "steps/min" })),
  ...["trittfrequenz"].map((phrase) => ({ phrase, field: "cadence" as const, variant: "strides/min" })),
  ...["leistung", "power", "avg power", "average power", "durchschnittsleistung", "durchschn leistung"].map((phrase) => ({ phrase, field: "power" as const, variant: "" })),
  ...["anstrengung", "effort", "exertion"].map((phrase) => ({ phrase, field: "exertion" as const, variant: "" })),
  ...["schritte", "steps", "total steps", "gesamtschritte"].map((phrase) => ({ phrase, field: "steps" as const, variant: "" })),
];
const vocabByPhrase = new Map(vocab.map((entry) => [entry.phrase, entry]));
const decoyModifiers = new Set(["max", "maximal", "maximale", "maximum", "hochste", "hochster", "best", "beste", "bestes", "bester", "schnellste", "schnellster", "schnellstes", "fastest", "min", "minimal", "minimum", "niedrigste", "record", "rekord", "bisher", "ziel", "goal", "target"]);

function levenshtein(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, current[j]);
    }
    if (rowMin > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length];
}

function matchVocabulary(phrase: string, wordCount: number): VocabEntry | undefined {
  if (!phrase) return undefined;
  const exact = vocabByPhrase.get(phrase);
  if (exact) return exact;
  // Fuzzy matching applies to one OCR word only, so two adjacent labels can
  // never be fused into one approximate phrase.
  if (wordCount !== 1) return undefined;
  // OCR often drops spaces after abbreviations ("durchschn.hf") or misreads a
  // single letter in long words ("hoehenzunahme"). Fuzzy matching is limited
  // to long entries so short labels ("hf", "zeit") must match exactly.
  const compact = phrase.replace(/ /g, "");
  let best: { entry: VocabEntry; distance: number } | undefined;
  for (const entry of vocab) {
    const target = entry.phrase.replace(/ /g, "");
    if (target === compact) return entry;
    if (target.length < 8) continue;
    const limit = target.length >= 13 ? 2 : 1;
    const distance = levenshtein(compact, target, limit);
    if (distance <= limit && (!best || distance < best.distance)) best = { entry, distance };
  }
  return best?.entry;
}

const boxOf = (boxes: OcrBox[]): OcrBox => ({
  x0: Math.min(...boxes.map((b) => b.x0)), y0: Math.min(...boxes.map((b) => b.y0)),
  x1: Math.max(...boxes.map((b) => b.x1)), y1: Math.max(...boxes.map((b) => b.y1)),
});
const heightOf = (box: OcrBox) => Math.max(1, box.y1 - box.y0);
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};

/**
 * Rebuilds a numeric word from its symbol boxes. Removes (a) leading/trailing
 * icon glyphs whose height is well below the digit height and (b) glyphs that
 * overlap both neighbours with lower confidence (duplicate recognitions).
 * Characters are never inserted or substituted.
 */
export function cleanNumericWord(word: OcrLayoutWord): OcrLayoutWord {
  const symbols = (word.symbols || []).filter((symbol) => symbol.text.trim());
  if (!symbols.length || !/\d/.test(word.text)) {
    const text = word.text.replace(/^[^0-9A-Za-z]+(?=\d)/, "");
    return { ...word, text };
  }
  const digitHeights = symbols.filter((symbol) => /\d/.test(symbol.text)).map((symbol) => heightOf(symbol.bbox));
  const digitHeight = median(digitHeights);
  let kept = symbols.filter((symbol, index) => {
    // An overlapping glyph that covers both neighbours is a duplicate read.
    const previous = symbols[index - 1], next = symbols[index + 1];
    if (previous && next && symbol.bbox.x0 < previous.bbox.x1 - 1 && symbol.bbox.x1 > next.bbox.x0 + 1
      && symbol.confidence < Math.min(previous.confidence, next.confidence) && /\d/.test(symbol.text)) return false;
    return true;
  });
  // Strip leading icon glyphs (triangles, arrows) read as digits/punctuation.
  while (kept.length > 1) {
    const first = kept[0], second = kept[1];
    const small = heightOf(first.bbox) < digitHeight * 0.6;
    const gap = second.bbox.x0 - first.bbox.x1;
    if ((/\d/.test(first.text) && small && gap > digitHeight * 0.12) || /^[^0-9A-Za-z]$/.test(first.text) && first.text !== "-" && !/[.,:]/.test(first.text)) kept = kept.slice(1);
    else if (first.text === "-") kept = kept.slice(1);
    else break;
  }
  if (!kept.length) return { ...word, text: "" };
  return {
    text: kept.map((symbol) => symbol.text).join(""),
    confidence: Math.min(...kept.map((symbol) => symbol.confidence)),
    bbox: boxOf(kept.map((symbol) => symbol.bbox)),
    symbols: kept,
  };
}

/** Box of the digit glyphs only: commas/descenders must not distort size or baseline comparisons. */
function digitBox(word: OcrLayoutWord): OcrBox {
  const digits = (word.symbols || []).filter((symbol) => /\d/.test(symbol.text));
  return digits.length ? boxOf(digits.map((symbol) => symbol.bbox)) : word.bbox;
}

type Row = { words: OcrLayoutWord[]; y0: number; y1: number; center: number };
function buildRows(words: OcrLayoutWord[]): Row[] {
  const rows: Row[] = [];
  for (const word of [...words].sort((a, b) => (a.bbox.y0 + a.bbox.y1) - (b.bbox.y0 + b.bbox.y1))) {
    const center = (word.bbox.y0 + word.bbox.y1) / 2, h = heightOf(word.bbox);
    let best: Row | undefined, bestDelta = Infinity;
    for (const row of rows) {
      const rowHeight = row.y1 - row.y0;
      const delta = Math.abs(row.center - center);
      if (delta <= Math.max(2, 0.45 * Math.min(Math.max(h, rowHeight), 2.2 * Math.min(h, rowHeight))) && delta < bestDelta) { best = row; bestDelta = delta; }
    }
    if (!best) { rows.push({ words: [word], y0: word.bbox.y0, y1: word.bbox.y1, center }); continue; }
    best.words.push(word);
    best.y0 = Math.min(best.y0, word.bbox.y0); best.y1 = Math.max(best.y1, word.bbox.y1);
    best.center = best.words.reduce((sum, item) => sum + (item.bbox.y0 + item.bbox.y1) / 2, 0) / best.words.length;
  }
  rows.sort((a, b) => a.center - b.center);
  for (const row of rows) row.words.sort((a, b) => a.bbox.x0 - b.bbox.x0);
  return rows;
}

const UNIT_WORD = /^(?:\/?\s*(?:km|mi|m|ft|feet|meters?|metres?|kcal|cal|bpm|spm|w|watts?|min\/km|min\/mi)|\/(?:km|mi)|km|mi)$/i;
function normalizeUnit(raw: string): { unit: string; unknown: boolean } {
  const trimmed = raw.trim().replace(/[.,;:!]+$/, "");
  const text = trimmed.toLocaleLowerCase().replace(/[^a-z/]/g, "");
  if (!text) return { unit: "", unknown: false };
  // Stray glyphs inside a unit ("«m", "w m") mean part of it was misread:
  // keep the best guess but never treat it as certain (12,34 «m is not metres).
  if (/[^A-Za-z/'"”″]/.test(trimmed)) {
    const guess = normalizeUnit(text);
    return { unit: guess.unit, unknown: true };
  }
  if (/^\/?k+m$|^\/km$|^km$/.test(text) || /\/k.?m$/.test(text)) return { unit: text.includes("/") ? "/km" : "km", unknown: false };
  if (/^\/?mi(?:les?)?$/.test(text)) return { unit: text.includes("/") ? "/mi" : "mi", unknown: false };
  if (/^m+$|^(?:meters?|metres?|hm)$/.test(text)) return { unit: "m", unknown: false };
  if (/^(?:ft|feet|foot)$/.test(text)) return { unit: "ft", unknown: false };
  if (/^k?cal$/.test(text)) return { unit: "kcal", unknown: false };
  if (/^bpm$/.test(text)) return { unit: "bpm", unknown: false };
  if (/^spm$/.test(text)) return { unit: "spm", unknown: false };
  if (/^w(?:atts?)?$/.test(text)) return { unit: "w", unknown: false };
  return { unit: text, unknown: true };
}

function parseNumberText(raw: string): number | undefined {
  const text = raw.replace(/[’']/g, "");
  if (!/^\d[\d.,]*$/.test(text)) return undefined;
  const groups = text.match(/^\d{1,3}(?:[.,]\d{3})+$/);
  if (groups && !/^\d{1,3}[.,]\d{3}$/.test(text)) return Number(text.replace(/[.,]/g, ""));
  const separators = text.match(/[.,]/g) || [];
  if (separators.length > 1) return undefined;
  return Number(text.replace(",", "."));
}

function isTimestampRow(row: Row): boolean {
  const texts = row.words.map((word) => word.text.trim());
  return texts.some((text, index) => MONTHS.test(text.replace(/[^\p{L}.]/gu, "")) && (/\d/.test(texts[index - 1] || "") || /\d/.test(texts[index + 1] || "")))
    || texts.some((text) => /^20\d{2}[,.]?$/.test(text) || /^\d{1,2}[./]\d{1,2}[./]\d{2,4}$/.test(text) || /^\d{1,2}:\d{2}\s*[–—-]\s*\d{1,2}:\d{2}$/.test(text));
}

function buildValueCells(rows: Row[]): ValueCell[] {
  const cells: ValueCell[] = [];
  rows.forEach((row, rowIndex) => {
    if (isTimestampRow(row)) return;
    const words = row.words.map((word) => (/\d/.test(word.text) ? cleanNumericWord(word) : word)).filter((word) => word.text.trim());
    const used = new Set<number>();
    for (let index = 0; index < words.length; index += 1) {
      if (used.has(index) || !/\d/.test(words[index].text)) continue;
      const parts = [words[index]];
      used.add(index);
      // Re-join numeric fragments on one baseline split by wide glyph spacing.
      let cursor = index + 1;
      while (cursor < words.length) {
        const previous = parts[parts.length - 1], next = words[cursor];
        const a = digitBox(previous), b = digitBox(next);
        const h = Math.max(heightOf(a), heightOf(b));
        const sameSize = Math.abs(heightOf(a) - heightOf(b)) <= 0.18 * h && Math.abs(a.y1 - b.y1) <= 0.2 * h;
        const gap = next.bbox.x0 - previous.bbox.x1;
        if (/^\d+$/.test(previous.text) && /^\d[\d.,:]*$/.test(next.text) && sameSize && gap >= -2 && gap < 0.5 * h) {
          parts.push(next); used.add(cursor); cursor += 1;
        } else break;
      }
      const numberBox = boxOf(parts.map((part) => part.bbox));
      const h = heightOf(numberBox);
      let text = parts.map((part) => part.text).join("");
      let unitText = "";
      const unitParts: OcrLayoutWord[] = [];
      // Glued unit, e.g. "79m", "12,34km", "6'06\"/km".
      const glued = text.match(/^([\d.,:'’′"”″]+)\s*([A-Za-z/]{1,6})$/);
      if (glued) { text = glued[1]; unitText = glued[2]; }
      // Following unit/time words on the same row.
      while (cursor < words.length) {
        const next = words[cursor];
        const gap = next.bbox.x0 - Math.max(numberBox.x1, ...unitParts.map((part) => part.bbox.x1));
        if (gap > Math.max(1.2 * h, 12)) break;
        const candidate = next.text.trim();
        if (!unitText && (UNIT_WORD.test(candidate) || (/^[^\d\s]{1,4}$/.test(candidate) && /[a-z]/i.test(candidate) && heightOf(next.bbox) <= h * 1.15))) {
          unitText = candidate; unitParts.push(next); used.add(cursor); cursor += 1; continue;
        }
        if (/^\d+\s*(?:h|m|min|s|sec)$/i.test(candidate) && /\d\s*(?:h|m|min)$/i.test(text + unitText)) {
          text += unitText + " " + candidate; unitText = ""; unitParts.push(next); used.add(cursor); cursor += 1; continue;
        }
        break;
      }
      // An exertion-style trailing word ("6 Mäßig").
      let trailingWord: string | undefined;
      const next = words[cursor];
      if (next && /^\p{L}{3,}$/u.test(next.text) && next.bbox.x0 - numberBox.x1 < 4 * h) trailingWord = next.text;
      const box = boxOf([numberBox, ...unitParts.map((part) => part.bbox)]);
      const symbolConfidences = parts.flatMap((part) => (part.symbols || []).map((symbol) => symbol.confidence));
      const confidence = symbolConfidences.length ? Math.min(...symbolConfidences) : Math.min(...parts.map((part) => part.confidence));
      const cell: ValueCell = { text: (text + " " + unitText).trim(), box, height: h, row: rowIndex, confidence, unit: "", unitUnknown: false, trailingWord };
      const unit = normalizeUnit(unitText);
      cell.unit = unit.unit; cell.unitUnknown = unit.unknown;
      const pace = text.match(/^(\d{1,2})[:'’′](\d{2})["”″]?$/);
      if (pace && (/['’′]/.test(text) || cell.unit === "/km" || cell.unit === "/mi") && Number(pace[2]) < 60) {
        cell.paceSeconds = Number(pace[1]) * 60 + Number(pace[2]);
        cell.paceUnit = cell.unit === "/mi" || cell.unit === "mi" ? "mi" : cell.unit === "/km" || cell.unit === "km" ? "km" : undefined;
      }
      const clock = text.match(/^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/);
      if (clock) cell.clock = clock.slice(1).filter((part) => part !== undefined).map(Number);
      const hms = text.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*(?:m|min))?\s*(?:(\d+)\s*(?:s|sec))?$/i);
      if (hms && (hms[1] || hms[2]) && /[hm]/i.test(text)) cell.hmsSeconds = Number(hms[1] || 0) * 3600 + Number(hms[2] || 0) * 60 + Number(hms[3] || 0);
      const minutesOnly = (text + " " + unitText).match(/^(\d+)\s*min$/i);
      if (minutesOnly) cell.hmsSeconds = Number(minutesOnly[1]) * 60;
      const exertion = text.match(/^(\d{1,2})\/10$/);
      const numeric = parseNumberText(exertion ? exertion[1] : text);
      if (numeric !== undefined) { cell.number = numeric; cell.numberText = text; }
      // "1.105" / "9,412" is a thousands group for whole-number metrics
      // (calories, steps) but a decimal for distance; keep both readings.
      if (/^\d{1,3}(?:[.,]\d{3})+$/.test(text)) cell.groupedInteger = Number(text.replace(/[.,]/g, ""));
      cells.push(cell);
    }
  });
  return cells;
}

function findLabels(rows: Row[]): Label[] {
  const labels: Label[] = [];
  rows.forEach((row, rowIndex) => {
    const words = row.words;
    const consumed = new Set<number>();
    for (let start = 0; start < words.length; start += 1) {
      if (consumed.has(start)) continue;
      let found: { entry: VocabEntry; end: number } | undefined;
      let phrase = "";
      let meaningful = 0;
      for (let end = start; end < Math.min(words.length, start + 4); end += 1) {
        if (end > start) {
          const gap = words[end].bbox.x0 - words[end - 1].bbox.x1;
          if (gap > 1.6 * Math.max(heightOf(words[end].bbox), heightOf(words[end - 1].bbox))) break;
        }
        if (/\d/.test(words[end].text)) break;
        const normalizedWord = normalizeLabelText(words[end].text);
        if (normalizedWord) meaningful += 1;
        phrase = (phrase + " " + normalizedWord).trim();
        const entry = matchVocabulary(phrase, meaningful);
        if (entry) found = { entry, end };
      }
      if (!found) continue;
      for (let index = start; index <= found.end; index += 1) consumed.add(index);
      // A preceding modifier ("Max.", "Bestes", "schnellste") makes it a decoy.
      const previous = words[start - 1];
      const previousNormalized = previous ? normalizeLabelText(previous.text) : "";
      const ownWords = normalizeLabelText(words.slice(start, found.end + 1).map((word) => word.text).join(" ")).split(" ");
      const decoy = Boolean(found.entry.decoy) || ownWords.some((word) => decoyModifiers.has(word))
        || (previous !== undefined && decoyModifiers.has(previousNormalized.split(" ").at(-1) || "")
          && previous.bbox.x1 > words[start].bbox.x0 - 2.5 * heightOf(words[start].bbox));
      const box = boxOf(words.slice(start, found.end + 1).map((word) => word.bbox));
      const max = decoy && /\b(?:max|maximal|maximale|maximum|hochste|hochster)\b/.test(previousNormalized + " " + ownWords.join(" "));
      labels.push({ max, field: found.entry.field, variant: found.entry.variant, decoy, text: words.slice(start, found.end + 1).map((word) => word.text).join(" "), box, height: heightOf(box), row: rowIndex });
      start = found.end;
    }
  });
  return labels;
}

function compatible(label: Label, cell: ValueCell): LayoutValue | undefined {
  const base = { field: label.field, variant: label.variant, label: label.text, text: cell.text, confidence: cell.confidence };
  const wholeNumberField = label.field === "calories" || label.field === "steps";
  const n = wholeNumberField && cell.groupedInteger !== undefined ? cell.groupedInteger : cell.number;
  switch (label.field) {
    case "distance": {
      if (n === undefined || cell.clock || cell.paceSeconds !== undefined) return undefined;
      if (["bpm", "spm", "kcal", "w", "ft", "/km", "/mi"].includes(cell.unit)) return undefined;
      // Metres are displayed as whole numbers; a fractional "m" distance or
      // an unclear unit is a kilometre hypothesis that arithmetic must confirm.
      const fractional = !Number.isInteger(n);
      const unit = cell.unitUnknown || (cell.unit === "m" && fractional) ? "km" : cell.unit === "mi" ? "mi" : cell.unit === "m" ? "m" : "km";
      const km = unit === "mi" ? n * 1.609344 : unit === "m" ? n / 1000 : n;
      if (!(km > 0 && km <= 1000)) return undefined;
      return { ...base, value: n, unit, unitUnknown: cell.unitUnknown || !cell.unit || (cell.unit === "m" && fractional), relation: "below" };
    }
    case "duration": {
      if (cell.paceSeconds !== undefined && cell.unit) return undefined;
      if (cell.clock) {
        const parts = cell.clock;
        const seconds = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
        return seconds > 0 && seconds <= 86400 * 2 ? { ...base, value: seconds, clockParts: parts, relation: "below" } : undefined;
      }
      if (cell.hmsSeconds) return { ...base, value: cell.hmsSeconds, relation: "below" };
      return undefined;
    }
    case "pace": {
      // Under a pace label a m:ss value followed by "km"/"mi" is a pace even
      // when OCR dropped the slash; an unreadable unit stays blank for review.
      const distanceUnit = ["km", "/km"].includes(cell.unit) ? "km" : ["mi", "/mi"].includes(cell.unit) ? "mi" : "";
      const seconds = cell.paceSeconds ?? (cell.clock?.length === 2 && (!cell.unit || distanceUnit || cell.unitUnknown) ? cell.clock[0] * 60 + cell.clock[1] : undefined);
      if (seconds === undefined || seconds < 60 || seconds > 40 * 60) return undefined;
      return { ...base, value: seconds, unit: cell.paceUnit ?? distanceUnit, relation: "below" };
    }
    case "heartRate":
      // A small "BPM" glued to the number is often read as "8pm"; "pm" is no unit, so only the lost B is dropped.
      if (n !== undefined && cell.unit === "pm" && /^\d{2,3}8$/.test(cell.numberText ?? "")) {
        const value = Math.floor(n / 10);
        return value >= 25 && value <= 250 ? { ...base, value, unit: "bpm", confidence: Math.min(cell.confidence, 60), relation: "below" } : undefined;
      }
      if (n === undefined || cell.clock || !Number.isInteger(n) || n < 25 || n > 250 || (cell.unit && cell.unit !== "bpm")) return undefined;
      return { ...base, value: n, unit: "bpm", relation: "below" };
    case "calories":
      if (n === undefined || cell.clock || !Number.isInteger(n) || n < 1 || n > 20000 || (cell.unit && cell.unit !== "kcal")) return undefined;
      return { ...base, value: n, unit: "kcal", relation: "below" };
    case "elevation":
      // Metres are never assumed: a value without a readable m/ft unit is kept
      // only as an unconfirmed reading (unitUnknown) and fusion leaves it blank;
      // a unit with stray glyphs keeps its m/ft guess but stays uncertain.
      if (n === undefined || cell.clock || n < 0 || n > 30000 || (cell.unit && !["m", "ft"].includes(cell.unit) && !cell.unitUnknown)) return undefined;
      if (!["m", "ft"].includes(cell.unit)) return { ...base, value: Math.round(n), unit: "", unitUnknown: true, relation: "below" };
      return { ...base, value: cell.unit === "ft" ? Math.round(n * 0.3048) : Math.round(n), unit: "m", unitUnknown: cell.unitUnknown, relation: "below" };
    case "cadence":
      if (n === undefined || cell.clock || n < 30 || n > 260 || (cell.unit && cell.unit !== "spm")) return undefined;
      return { ...base, value: Math.round(n), unit: label.variant, relation: "below" };
    case "power":
      if (n === undefined || cell.clock || n < 1 || n > 2500 || (cell.unit && cell.unit !== "w")) return undefined;
      return { ...base, value: Math.round(n), unit: "w", relation: "below" };
    case "exertion":
      if (n === undefined || cell.clock || !Number.isInteger(n) || n < 1 || n > 10 || (cell.unit && !cell.unitUnknown)) return undefined;
      return { ...base, value: n, exertionWord: cell.trailingWord, relation: "below" };
    case "steps":
      if (n === undefined || cell.clock || !Number.isInteger(n) || n < 1 || n > 200000 || cell.unit) return undefined;
      return { ...base, value: n, relation: "below" };
  }
  return undefined;
}

type Pair = { label: Label; cell: ValueCell; value: LayoutValue; relation: "above" | "below" | "right"; cost: number };
function geometry(label: Label, cell: ValueCell): { relation: "above" | "below" | "right"; cost: number } | undefined {
  const h = label.height;
  const overlap = Math.min(label.box.x1, cell.box.x1) - Math.max(label.box.x0, cell.box.x0);
  const centerDelta = Math.abs((label.box.x0 + label.box.x1) / 2 - (cell.box.x0 + cell.box.x1) / 2);
  const leftDelta = Math.abs(label.box.x0 - cell.box.x0);
  const rightDelta = Math.abs(label.box.x1 - cell.box.x1);
  const horizontalGap = Math.max(0, label.box.x0 - cell.box.x1, cell.box.x0 - label.box.x1);
  const aligned = overlap > 0.25 * Math.min(label.box.x1 - label.box.x0, cell.box.x1 - cell.box.x0) || leftDelta < 1.5 * h || centerDelta < 1.5 * h || rightDelta < 1.5 * h
    || horizontalGap <= h;
  const misalignment = Math.min(leftDelta, centerDelta, rightDelta) / h + horizontalGap / h;
  if (aligned) {
    const below = cell.box.y0 - label.box.y1;
    if (below >= -0.3 * h && below <= 4.5 * Math.max(h, cell.height * 0.6)) return { relation: "below", cost: Math.max(0, below) / h + 0.3 * misalignment };
    const above = label.box.y0 - cell.box.y1;
    if (above >= -0.3 * h && above <= 4.5 * Math.max(h, cell.height * 0.6)) return { relation: "above", cost: Math.max(0, above) / h + 0.3 * misalignment };
  }
  const labelCenter = (label.box.y0 + label.box.y1) / 2, cellCenter = (cell.box.y0 + cell.box.y1) / 2;
  const gap = cell.box.x0 - label.box.x1;
  if (Math.abs(labelCenter - cellCenter) <= 0.6 * Math.max(h, cell.height) && gap >= -2) {
    // List rows: label left, value right-aligned at any distance on the same
    // row (intervening labels/values are excluded by the caller).
    return { relation: "right", cost: 0.8 + Math.min(gap / h, 40) * 0.05 };
  }
  return undefined;
}

/** Splits a multi-word box (some OCR engines group phrases) proportionally by characters. */
function splitPhraseBoxes(words: OcrLayoutWord[]): OcrLayoutWord[] {
  return words.flatMap((word) => {
    const text = word.text.trim();
    const parts = text.split(/\s+/);
    if (parts.length < 2 || word.symbols?.length) return [word];
    const width = word.bbox.x1 - word.bbox.x0, total = [...text].length;
    let consumed = 0;
    return parts.map((part, index) => {
      const start = consumed / total;
      consumed += [...part].length + (index < parts.length - 1 ? 1 : 0);
      const end = (consumed - (index < parts.length - 1 ? 1 : 0)) / total;
      return { text: part, confidence: word.confidence, bbox: { x0: word.bbox.x0 + width * start, y0: word.bbox.y0, x1: word.bbox.x0 + width * end, y1: word.bbox.y1 } };
    });
  });
}

const zoneRow = /^(?:(?:hf|hr)[- ]?)?z(?:one)?\s*[1-5]\b(?=.*(?:\d:[0-5]\d|\d\s*%))/i;
/**
 * Rows of a split or lap table: they start with consecutive numbers and carry a clock or pace.
 * A row with a misread number between two matching rows still belongs to the table.
 */
export function splitTableRows(lines: string[]): Set<number> {
  const starts = lines.flatMap((line, row) => {
    const match = /^(\d{1,2})\s+(?=.*\d[:'’′][0-5]\d)/.exec(line.trim());
    return match ? [{ row, n: Number(match[1]) }] : [];
  });
  const rows = new Set<number>();
  for (const a of starts) for (const b of starts) {
    if (b.row > a.row && b.n - a.n === b.row - a.row) for (let row = a.row; row <= b.row; row += 1) rows.add(row);
  }
  return rows;
}

/** Printed axis numbers of a chart: three or more bare numbers straight above each other, with nothing in between. */
function axisTicks(cells: ValueCell[], words: OcrLayoutWord[]): Set<ValueCell> {
  const bare = cells.filter((cell) => cell.number !== undefined && !cell.unit && !cell.clock && cell.paceSeconds === undefined)
    .sort((a, b) => a.box.y0 - b.box.y0);
  const ticks = new Set<ValueCell>();
  for (const first of bare) {
    const run = [first];
    for (const cell of bare) {
      const last = run[run.length - 1];
      if (cell.box.y0 <= last.box.y1 || Math.min(Math.abs(cell.box.x0 - last.box.x0), Math.abs(cell.box.x1 - last.box.x1)) > last.height
        || Math.abs(cell.height - last.height) > 0.4 * last.height) continue;
      if (words.some((word) => word.bbox.y0 >= last.box.y1 && word.bbox.y1 <= cell.box.y0 && /[\p{L}\d]{2}/u.test(word.text)
        && word.bbox.x0 < cell.box.x1 && word.bbox.x1 > cell.box.x0)) continue;
      run.push(cell);
    }
    const falling = run.every((cell, index) => !index || cell.number! < run[index - 1].number!);
    if (run.length >= 3 && falling) run.forEach((cell) => ticks.add(cell));
  }
  return ticks;
}

const averageMark = /[øØ⌀∅@]|\b(?:avg|average|durchschn\w*|mittel\w*)\b/i;

export function extractLayoutMetrics(words: OcrLayoutWord[]): LayoutReading {
  const valid = splitPhraseBoxes(words).filter((word) => word.text.trim() && [word.bbox.x0, word.bbox.y0, word.bbox.x1, word.bbox.y1].every(Number.isFinite)
    && word.bbox.x1 > word.bbox.x0 && word.bbox.y1 > word.bbox.y0);
  const rows = buildRows(valid);
  const lines = rows.map((row) => row.words.map((word) => word.text.trim()).join(" "));
  const detail = splitTableRows(lines);
  // The column titles directly above a table are no labels of session values either.
  for (const row of [...detail]) if (!detail.has(row - 1) && row > 0 && !/\d/.test(lines[row - 1])) detail.add(row - 1);
  lines.forEach((line, row) => { if (zoneRow.test(line)) detail.add(row); });
  const labels = findLabels(rows).filter((label) => !detail.has(label.row));
  const allCells = buildValueCells(rows).filter((cell) => !detail.has(cell.row));
  const ticks = axisTicks(allCells, valid), cells = allCells.filter((cell) => !ticks.has(cell));
  const pairs: Pair[] = [];
  for (const label of labels) {
    for (const cell of cells) {
      const value = compatible(label, cell);
      if (!value) continue;
      const relation = geometry(label, cell);
      if (!relation) continue;
      // A "right" pair must not skip over another label on the same row.
      if (relation.relation === "right" && (labels.some((other) => other !== label && other.row === label.row
        && other.box.x0 >= label.box.x1 - 1 && other.box.x1 <= cell.box.x0 + 1)
        || cells.some((other) => other !== cell && other.row === cell.row && other.box.x0 >= label.box.x1 - 1 && other.box.x1 <= cell.box.x0 + 1))) continue;
      pairs.push({ label, cell, value: { ...value, relation: relation.relation }, relation: relation.relation, cost: relation.cost });
    }
  }
  // Dominant card direction: compare each label's best vertical candidate.
  let above = 0, below = 0;
  for (const label of labels) {
    const best = pairs.filter((pair) => pair.label === label && pair.relation !== "right").sort((a, b) => a.cost - b.cost)[0];
    if (best?.relation === "above") above += 1;
    if (best?.relation === "below") below += 1;
  }
  const dominant = above > below ? "above" : below > above ? "below" : undefined;
  for (const pair of pairs) if (dominant && pair.relation !== "right" && pair.relation !== dominant) pair.cost += 3;
  // One-to-one assignment, cheapest pairs first. Ties are left unassigned.
  pairs.sort((a, b) => a.cost - b.cost);
  const labelDone = new Set<Label>(), cellDone = new Set<ValueCell>();
  let values: LayoutValue[] = [];
  let maxHeartRate: number | undefined;
  for (const pair of pairs) {
    if (labelDone.has(pair.label) || cellDone.has(pair.cell)) continue;
    const rival = pairs.find((other) => other !== pair && other.label === pair.label && !cellDone.has(other.cell)
      && other.cell !== pair.cell && Math.abs(other.cost - pair.cost) < 0.15 && other.value.value !== pair.value.value);
    labelDone.add(pair.label); cellDone.add(pair.cell);
    if (!rival && pair.label.max && pair.label.field === "heartRate") maxHeartRate = pair.value.value;
    if (rival || pair.label.decoy) continue;
    values.push(pair.value);
  }
  // A section title ("Heart Rate") and the labelled average can both find a number: the explicit average counts.
  for (const field of ["heartRate", "pace", "cadence", "power"] as const) {
    if (values.some((value) => value.field === field && averageMark.test(value.label))) {
      values = values.filter((value) => value.field !== field || averageMark.test(value.label));
    }
  }
  // Apple Fitness prints the average next to its chart as "152 BPM AVG".
  const marked = lines.flatMap((line) => /^(\d{2,3})\s*bpm\s*(?:avg\.?|average|durchschnitt|[øØ⌀∅@])$/i.exec(line.trim())?.[1] ?? []).map(Number);
  if (marked.length === 1 && marked[0] >= 25 && marked[0] <= 250 && labels.some((label) => label.field === "heartRate")
    && !values.some((value) => value.field === "heartRate" && averageMark.test(value.label))) {
    values = values.filter((value) => value.field !== "heartRate");
    values.push({ field: "heartRate", variant: "", label: "AVG", text: marked[0] + " bpm", confidence: 85, value: marked[0], unit: "bpm", relation: "right" });
  }
  const rowsText = lines.join("\n");
  const summaryText = lines.filter((_, row) => !detail.has(row)).join("\n");
  // Variant-specific keys ("calories:active") let the fusion know which
  // explicit labels were visible even when their values were unreadable.
  const labelledFields = labels.filter((label) => !label.decoy)
    .flatMap((label) => label.variant ? [label.field, label.field + ":" + label.variant] : [label.field]);
  return { values, labelledFields: [...new Set(labelledFields)], rowsText, summaryText, maxHeartRate };
}
