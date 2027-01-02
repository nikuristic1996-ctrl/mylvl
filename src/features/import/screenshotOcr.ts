import { detectScreenshotApp } from "./screenshotOcrProfiles.ts";
import { extractLayoutMetrics, normalizeLabelText, type LayoutReading, type LayoutValue, type OcrBox, type OcrLayoutWord } from "./screenshotOcrLayout.ts";

export type ScreenshotDraft = {
  type: "Walking" | "Running" | "Strength" | "Bodyweight" | "Yoga" | "Pilates" | "Cycling" | "Swimming" | "Other";
  date: string; time: string; duration: string; distance: string; pace: string;
  heartRate: string; calories: string; elevation: string; steps: string;
  sourceApp: string; notes: string; uncertain: string[];
  cadence?: string; cadenceUnit?: "steps/min" | "strides/min"; movingDurationMinutes?: string;
  durationSeconds?: number; durationKind?: "training" | "moving" | "elapsed" | "total" | "unknown";
  endTime?: string; trainingType?: string; caloriesBasis?: "active" | "total" | "unspecified";
  speedKmh?: string; maxHeartRate?: string;
  restingCalories?: string; activeCalories?: string; totalCalories?: string; powerWatts?: string;
  exertionScore?: string; exertionLabel?: string;
};

export type ScreenshotParseReport = {
  draft: ScreenshotDraft;
  fieldConfidence: Record<string, number | null>;
  fieldSources: Record<string, string>;
  warnings: string[];
  languageEstimate: "German" | "English" | "Mixed German and English" | "Unclear";
};

export type ImageDimensions = { width: number; height: number };
export type ScreenshotOcrDiagnostics = {
  sourceDimensions: ImageDimensions;
  processedDimensions: ImageDimensions;
  preprocessing: string;
  ocrTileDimensions: ImageDimensions[];
};

const numberToken = "(\\d{1,3}(?:[ .,'’]\\d{3})*(?:[,.]\\d+)?|\\d+(?:[,.]\\d+)?)";
export const parseLocalizedNumber = (raw: string) => {
  if (!raw.trim()) return undefined;
  const compact = raw.replace(/[ '’]/g, "");
  const comma = compact.lastIndexOf(",");
  const dot = compact.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    const decimal = Math.max(comma, dot);
    return Number(compact.slice(0, decimal).replace(/[.,]/g, "") + "." + compact.slice(decimal + 1));
  }
  if (comma >= 0) return Number(compact.replace(/,(?=\d{3}(?:\D|$))/g, "").replace(",", "."));
  if (dot >= 0 && /\.\d{3}(?:\D|$)/.test(compact)) return Number(compact.replace(/\./g, ""));
  return Number(compact);
};

const labels = {
  distance: /\b(?:total\s+distance|distance|distanz|strecke|gesamtstrecke)\b/i,
  duration: /\b(?:trainingszeit|exercise\s+time|workout\s+time|verstrichene\s+zeit|elapsed\s+time|elapsed|total\s+time|moving\s+time|bewegungszeit|active\s+time|duration|dauer|gesamtzeit|zeit)\b/i,
  pace: /\b(?:average\s+pace|avg\.?\s*pace|durchschnitts?pace|durchschnitts?tempo|durchschn\.?\s*tempo|pace|tempo)\b/i,
  heartRate: /\b(?:average\s+heart\s*rate|avg\.?\s*(?:heart\s*rate|hr)|durchschnittliche?\s*(?:herzfrequenz|puls)|durchschn\.?\s*(?:hf|hr|herzfrequenz|puls)|herzfrequenz|heart\s*rate|puls)\b/i,
  calories: /\b(?:active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien|total\s+calories|gesamtkilokalorien|calories|kcal|kalorien|energie|gesamtkalorien|gesamtenergie)\b/i,
  elevation: /\b(?:elevation\s+gain|elevation|ascent|höhengewinn|höhenzunahme|höhenmeter|anstieg|hm)\b/i,
  steps: /\b(?:steps|schritte)\b/i,
  cadence: /\b(?:average\s+cadence|avg\.?\s*cadence|cadence|kadenz|step\s+rate|steps?\s*\/\s*min|spm|schrittfrequenz|trittfrequenz)\b/i,
  power: /\b(?:average\s+power|avg\.?\s*power|power|durchschnittsleistung|leistung)\b/i,
  exertion: /\b(?:anstrengung|exertion|effort)\b/i,
  date: /\b(?:activity\s+date|workout\s+date|trainingstag|aktivitätsdatum|datum|date)\b/i,
  time: /\b(?:start(?:ed)?(?:\s*time)?|startzeit|began|begin(?:n)?|time\s+of\s+day|uhrzeit)\b/i,
};

function normalizeScreenshotOcrLines(text: string) {
  const metricLabels = "(?:activity\\s+date|workout\\s+date|trainingstag|aktivitätsdatum|date|datum|start(?:ed)?(?:\\s*time)?|startzeit|began|begin(?:n)?|time\\s+of\\s+day|uhrzeit|total\\s+distance|distance|distanz|strecke|gesamtstrecke|trainingszeit|exercise\\s+time|workout\\s+time|verstrichene\\s+zeit|elapsed\\s+time|elapsed|total\\s+time|moving\\s+time|bewegungszeit|active\\s+time|duration|dauer|gesamtzeit|average\\s+pace|avg\\.?\\s*pace|durchschnitts?pace|durchschnitts?tempo|durchschn\\.?\\s*tempo|best\\s+pace|fastest\\s+pace|bestes\\s+tempo|pace|tempo|average\\s+heart\\s*rate|avg\\.?\\s*(?:heart\\s*rate|hr)|durchschnittliche?\\s*(?:herzfrequenz|puls)|durchschn\\.?\\s*(?:hf|hr|herzfrequenz|puls)|max(?:imum)?\\.?\\s*(?:heart\\s*rate|hr|herzfrequenz|puls)|höchst(?:e|er)?\\s*(?:herzfrequenz|puls)|herzfrequenz|heart\\s*rate|puls|active\\s+calories|activity\\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien|total\\s+calories|active\\u0001calories|activity\\u0001calories|total\\u0001calories|gesamtkilokalorien|calories|kalorien|energie|gesamtkalorien|gesamtenergie|elevation\\s+gain|elevation|ascent|höhengewinn|höhenzunahme|höhenmeter|anstieg|hm|steps|schritte|average\\s+cadence|avg\\.?\\s*cadence|step\\s+rate|cadence|kadenz|schrittfrequenz|trittfrequenz|average\\s+power|avg\\.?\\s*power|power|durchschnittsleistung|leistung|anstrengung|exertion|effort)";
  const protectedPhrases = /(?:active|activity|total)\s+calories|aktivitäts?(?:kilo)?kalorien|gesamt(?:kilo)?kalorien|(?:average|avg\.?|best|fastest)\s+(?:pace|heart\s*rate|hr)|max(?:imum)?\.?\s+(?:heart\s*rate|hr)|best(?:es|e)?\s+tempo|höchst(?:e|er)?\s+(?:herzfrequenz|puls)|durchschnittliche?\s+(?:pace|herzfrequenz|puls)|verstrichene\s+zeit|elapsed\s+time|moving\s+time|total\s+time|activity\s+date|workout\s+date|elevation\s+gain|start\s+time|time\s+of\s+day|bisher\s+schnellste\s+zeit|personal\s+(?:best|record)\s+time|best\s+time/gi;
  return text.replace(/\r/g, "\n").replace(protectedPhrases, (phrase) => phrase.replace(/\s+/g, "\u0001"))
    .replace(new RegExp("\\s+(?=" + metricLabels + "\\b)", "gi"), "\n").replace(/\u0001/g, " ").split(/\n|[·•|;]/)
    .map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
}

function safeDate(year: number, month: number, day: number) {
  if (year < 2000 || year > new Date().getFullYear() + 1 || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? String(year) + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0") : "";
}

function hasYearlessActivityDate(line: string) {
  // A date that already carries its year ("5. Dez. 2026", "Nov 24, 2026",
  // "2026-11-24", "24.11.2026") must not trigger the current-year warning.
  if (/\b20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\b|\b\d{1,2}[./]\d{1,2}[./]20\d{2}\b/.test(line)
    || /\b\d{1,2}\s*[./-]?\s*[a-zä]{3,9}\.?,?\s+20\d{2}\b|\b[a-zä]{3,9}\.?\s+\d{1,2},?\s+20\d{2}\b/i.test(line)) return false;
  return/\b\d{1,2}\s*[./-]?\s*(?:jan(?:uar|uary)?|feb(?:ruar|ruary)?|märz|mär|mar(?:ch)?|apr(?:il)?|may|mai|jun(?:i|e)?|jul(?:i|y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|okt(?:ober)?|oct(?:ober)?|nov(?:ember)?|dez(?:ember)?|dec(?:ember)?)\.?\b/i.test(line)
    || /\b(?:date|datum)\s*[:·-]?\s*\d{1,2}[./]\d{1,2}\b/i.test(line);
}

/** A screenshot without a year shows a past session: a date still ahead belongs to the previous year. */
function yearlessDate(month: number, day: number) {
  const now = new Date(), date = safeDate(now.getFullYear(), month, day);
  return date && new Date(date + "T00:00").getTime() > now.getTime() ? safeDate(now.getFullYear() - 1, month, day) : date;
}

function dateOnLine(line: string): string {
  const iso = line.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) return safeDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const european = line.match(/\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/);
  if (european) return safeDate(Number(european[3]), Number(european[2]), Number(european[1]));
  const months: Record<string, number> = {
    jan: 1, januar: 1, january: 1, feb: 2, februar: 2, february: 2, mar: 3, mär: 3, märz: 3, march: 3,
    apr: 4, april: 4, may: 5, mai: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7,
    aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, okt: 10, oktober: 10, october: 10,
    nov: 11, november: 11, dec: 12, dez: 12, dezember: 12, december: 12,
  };
  const named = line.match(/\b(\d{1,2})\s*[./-]?\s*([a-zä]{3,9})\.?,?\s+(20\d{2})\b|\b([a-zä]{3,9})\.?\s+(\d{1,2}),?\s+(20\d{2})\b/i);
  if (named) {
    const day = Number(named[1] || named[5]);
    const month = months[(named[2] || named[4]).toLocaleLowerCase()];
    const year = Number(named[3] || named[6]);
    return month ? safeDate(year, month, day) : "";
  }
  const namedWithoutYear = line.match(/\b(\d{1,2})\s*[./-]?\s*([a-zä]{3,9})\.?(?=$|\s|[@,·-])|\b([a-zä]{3,9})\.?\s+(\d{1,2})\b/i);
  if (namedWithoutYear) {
    const day = Number(namedWithoutYear[1] || namedWithoutYear[4]);
    const month = months[(namedWithoutYear[2] || namedWithoutYear[3]).toLocaleLowerCase()];
    if (month) return yearlessDate(month, day);
  }
  const germanNumeric = line.match(/\bdatum\s*[:·-]?\s*(\d{1,2})[./](\d{1,2})(?![./]\d{2,4})\b/i);
  if (germanNumeric) return yearlessDate(Number(germanNumeric[2]), Number(germanNumeric[1]));
  return "";
}

function repairOcrPaceColon(text: string) {
  let repaired = false;
  const value = text.replace(/\b(\d{3,4})\s*(?:min\s*)?\/\s*(km|mi(?:le)?)\b/gi, (token, digits: string, unit: string) => {
    const minutes = Number(digits.slice(0, -2));
    const seconds = Number(digits.slice(-2));
    if (minutes < 1 || minutes > 30 || seconds > 59) return token;
    repaired = true;
    return `${minutes}:${String(seconds).padStart(2, "0")} min/${unit}`;
  });
  return { text: value, repaired };
}

type Candidate<T> = { value: T; source: string; rank: number };
function afterLabelCandidates<T>(
  lines: string[], label: RegExp, valuePattern: RegExp,
  parse: (match: RegExpMatchArray, line: string) => T | undefined,
  rankFor: (line: string) => number = () => 0, exclude?: RegExp,
): Candidate<T>[] {
  const found: Candidate<T>[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const labelMatch = label.exec(line);
    if (!labelMatch) continue;
    const labelIndex = labelMatch.index || 0;
    const from = labelIndex + labelMatch[0].length;
    const labelContext = line.slice(Math.max(0, labelIndex - 40), from);
    if (exclude?.test(labelContext)) continue;
    let tail = line.slice(from);
    let valueSource = line;
    let nextLabel = tail.length;
    for (const nextPattern of Object.values(labels)) {
      const nextMatch = nextPattern.exec(tail);
      if (nextMatch && nextMatch.index !== undefined && nextMatch.index >= 0) nextLabel = Math.min(nextLabel, nextMatch.index);
    }
    tail = tail.slice(0, nextLabel);
    let match = tail.match(valuePattern);
    const nextLine = lines[index + 1] || "";
    const numericMetricLine = nextLine && new RegExp("^\\s*(?:" + numberToken + "|\\d{1,3}:[0-5]\\d(?::[0-5]\\d)?)(?:\\s*(?:kcal|bpm|w(?:atts?)?|spm|steps?\\s*\\/\\s*min|km|mi|m|ft|feet|\\/\\s*(?:km|mi)))?\\s*$", "i").test(nextLine);
    if (!match && nextLine && (!Object.values(labels).some((nextLabel) => nextLabel.test(nextLine)) || numericMetricLine)) {
      tail = nextLine;
      match = tail.match(valuePattern);
      if (match) valueSource = line + " → " + tail;
    }
    if (!match) {
      const prefix = line.slice(0, labelIndex).trim();
      const prefixPattern = new RegExp(valuePattern.source.replace(/^\^\s*/, ""), "gi");
      match = [...prefix.matchAll(prefixPattern)].at(-1) ?? null;
    }
    // Some layouts put a metric value on the preceding row and its label
    // below it. Accept only a leading typed value in a numeric-only row;
    // do not borrow from another labeled metric or a pace row.
    if (!match && index > 0) {
      const previousLine = lines[index - 1];
      const priorContext = lines.slice(Math.max(0, index - 3), index).join(" ");
      const hasPriorMetricLabel = Object.values(labels).some((pattern) => pattern.test(previousLine));
      if (!hasPriorMetricLabel && !exclude?.test(priorContext)) {
        const precedingMatch = previousLine.match(valuePattern);
        if (precedingMatch) {
          const suffix = previousLine.slice(precedingMatch[0].length);
          const numericSuffix = /^(?:\s+(?:\d+(?:[.,]\d+)?|kcal|bpm|w(?:atts?)?|spm|steps?\s*\/\s*min|km|mi|m|ft|feet))*\s*$/i.test(suffix);
          if (numericSuffix) {
            match = precedingMatch;
            valueSource = previousLine + " → " + line;
          }
        }
      }
    }
    if (!match) continue;
    const value = parse(match, line);
    if (value !== undefined) found.push({ value, source: valueSource, rank: rankFor(line) });
  }
  return found;
}

function chooseCandidate<T>(items: Candidate<T>[]) {
  if (!items.length) return { value: undefined as T | undefined, source: "", ambiguous: false, confidence: null as number | null };
  const bestRank = Math.min(...items.map((item) => item.rank));
  const best = items.filter((item) => item.rank === bestRank);
  const unique = new Map(best.map((item) => [JSON.stringify(item.value), item]));
  if (unique.size !== 1) return { value: undefined as T | undefined, source: "", ambiguous: true, confidence: 25 };
  const item = [...unique.values()][0];
  return { value: item.value, source: item.source, ambiguous: false, confidence: 92 };
}

function durationMinutes(raw: string, source: string) {
  const normalized = raw.trim();
  const clock = normalized.match(/^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/);
  if (clock) {
    const first = Number(clock[1]), minute = Number(clock[2]), second = Number(clock[3] || 0);
    const likelyHoursMinutes = clock[3] === undefined && first <= 23
      && /\b(?:duration|dauer|elapsed|verstrichene|total\s+time|gesamtzeit|trainingszeit|exercise\s+time|workout\s+time)\b/i.test(source);
    const total = clock[3] !== undefined ? first * 60 + minute + second / 60
      : likelyHoursMinutes ? first * 60 + minute : first + minute / 60;
    return total > 0 && total <= 1440 ? String(Math.round(total)) : undefined;
  }
  const parts = normalized.match(/^(\d+(?:[,.]\d+)?)\s*(?:min(?:ute)?s?|m)(?:\s+(\d+(?:[,.]\d+)?)\s*(?:s|sec(?:ond)?s?))?$/i);
  if (!parts) return undefined;
  const minutes = parseLocalizedNumber(parts[1]);
  const seconds = parts[2] === undefined ? 0 : parseLocalizedNumber(parts[2]);
  if (minutes === undefined || seconds === undefined || seconds >= 60) return undefined;
  const total = minutes + seconds / 60;
  return total > 0 && total <= 1440 ? String(Math.round(total)) : undefined;
}
function parseTime(raw: string) {
  const match = raw.match(/\b(\d{1,2}):([0-5]\d)\s*(am|pm)?\b/i);
  if (!match) return undefined;
  let hour = Number(match[1]);
  const minute = Number(match[2]), meridiem = match[3]?.toLowerCase();
  if (hour > 23 || (meridiem && (hour > 12 || hour === 0))) return undefined;
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

function languageEstimate(text: string): ScreenshotParseReport["languageEstimate"] {
  const german = (text.match(/\b(?:distanz|strecke|dauer|zeit|verstrichen|bewegungszeit|durchschnitt|herzfrequenz|höhenmeter|kalorien|laufen|radfahren|schwimmen)\b/gi) || []).length;
  const english = (text.match(/\b(?:distance|duration|elapsed|moving|average|pace|heart|rate|elevation|calories|running|cycling|swimming|workout)\b/gi) || []).length;
  if (german && english) return "Mixed German and English";
  if (german) return "German";
  if (english) return "English";
  return "Unclear";
}


/**
 * Recover a metric only when OCR found its explicit label and exactly one
 * explicit-unit value token. This handles layouts where OCR reading order
 * separates a metric card's label and value. Recovered values stay uncertain
 * so the user can review them before saving.
 */
function recoverUniqueLabeledMetrics(report: ScreenshotParseReport, sourceText: string): ScreenshotParseReport {
  const draft = { ...report.draft, uncertain: [...report.draft.uncertain] };
  const confidence = { ...report.fieldConfidence };
  const sources = { ...report.fieldSources };
  const addUncertain = (field: string) => {
    if (!draft.uncertain.includes(field)) draft.uncertain.push(field);
  };
  const setField = (field: string, value: string | number, also?: (draft: ScreenshotDraft) => void) => {
    (draft as Record<string, unknown>)[field] = value;
    also?.(draft);
    confidence[field] = 72;
    sources[field] = "explicit-unit candidate adjacent to matching label; line-only association";
    addUncertain(field);
  };
  const sourceLines = sourceText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const matchesNearLabel = (labelPattern: RegExp, pattern: RegExp) => {
    const found: RegExpMatchArray[] = [];
    const seen = new Set<string>();
    for (let labelIndex = 0; labelIndex < sourceLines.length; labelIndex += 1) {
      if (!labelPattern.test(sourceLines[labelIndex])) continue;
      // Prefer a value on the label's own row, then the following row
      // (common card layout), then the preceding row (some watch summaries).
      // Stop at the nearest row containing field-shaped tokens so adjacent
      // columns cannot contribute a second candidate for the same label.
      for (const lineIndex of [labelIndex, labelIndex + 1, labelIndex - 1]) {
        if (lineIndex < 0 || lineIndex >= sourceLines.length) continue;
        const line = sourceLines[lineIndex];
        const labelText = line.replace(/\b(?:kcal|calories?|kalorien|km|kilometers?|kilometres?|mi|miles?|bpm|beats?\s*\/\s*min|spm|steps?\s*\/\s*min|strides?\s*\/\s*min|meters?|metres?|ft|feet)\b/gi, " ");
        if (lineIndex !== labelIndex
          && Object.values(labels).some((other) => other !== labelPattern && other.test(labelText))) continue;
        const flags = pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g";
        const localPattern = new RegExp(pattern.source, flags.replace("y", ""));
        const rowMatches = [...line.matchAll(localPattern)];
        if (!rowMatches.length) continue;
        for (const match of rowMatches) {
          const key = `${lineIndex}:${match.index}:${match[0].toLocaleLowerCase()}`;
          if (seen.has(key)) continue;
          seen.add(key);
          found.push(match);
        }
        break;
      }
    }
    return found;
  };
  const oneNearLabel = (labelPattern: RegExp, pattern: RegExp) => {
    const found = matchesNearLabel(labelPattern, pattern);
    const unique = new Map(found.map((match) => [match[0].toLocaleLowerCase(), match]));
    return unique.size === 1 ? [...unique.values()][0] : undefined;
  };

  if (!draft.distance && labels.distance.test(sourceText)) {
    const match = oneNearLabel(labels.distance, /\b(\d+(?:[.,]\d+)?)\s*(km|kilometers?|kilometres?|mi|miles?)\b/gi);
    if (match) {
      const raw = parseLocalizedNumber(match[1]);
      const unit = match[2].toLowerCase();
      const km = raw === undefined ? undefined : /^(?:mi|mile)/.test(unit) ? raw * 1.609344 : raw;
      if (km !== undefined && km > 0 && km <= 1000) setField("distance", String(Math.round(km * 1000) / 1000));
    }
  }

  if (!draft.durationSeconds && labels.duration.test(sourceText)) {
    // A single explicit clock-duration token can be separated from its label
    // in flattened OCR reading order. Keep this fallback conservative: the
    // matching label must exist and the complete OCR text must contain only
    // one distinct HH:MM:SS candidate. Spatial pairing runs before this fallback.
    const clockPattern = /\b(\d{1,3}):([0-5]\d):([0-5]\d)\b/g;
    const clockMatches = [...sourceText.matchAll(clockPattern)];
    const uniqueClocks = new Map(clockMatches.map((match) => [match[0], match]));
    const match = uniqueClocks.size === 1 ? [...uniqueClocks.values()][0] : undefined;
    if (match) {
      const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
      if (seconds > 0 && seconds <= 86400) {
        const kindLabels = [
          ["training", /trainingszeit|exercise\s+time|workout\s+time/i],
          ["moving", /moving\s+time|bewegungszeit|active\s+time/i],
          ["elapsed", /elapsed\s+time|verstrichene\s+zeit/i],
          ["total", /total\s+time|gesamtzeit/i],
        ] as const;
        const kinds = kindLabels.filter(([, pattern]) => pattern.test(sourceText));
        const kind = kinds.length === 1 ? kinds[0][0] : "unknown";
        draft.duration = String(Math.round(seconds / 60));
        draft.durationSeconds = seconds;
        draft.durationKind = kind;
        if (kind === "moving") draft.movingDurationMinutes = String(Math.round(seconds / 60));
        confidence.duration = 72;
        sources.duration = "clock-time candidate adjacent to duration label; line-only association";
        addUncertain("duration");
      }
    }
  }

  if (!draft.heartRate && labels.heartRate.test(sourceText)) {
    const match = oneNearLabel(labels.heartRate, /\b(\d{2,3})\s*(?:bpm|beats?\s*\/\s*min)\b/gi);
    const value = match ? Number(match[1]) : NaN;
    if (match && value >= 30 && value <= 240) setField("heartRate", String(value));
  }

  const caloriePattern = /\b(\d{2,5})\s*kcal\b/gi;
  const calories = matchesNearLabel(labels.calories, caloriePattern);
  const activeCaloriesLabel = /\b(?:active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien)\b/i;
  const totalCaloriesLabel = /\b(?:total\s+calories|gesamtkilokalorien|gesamtkalorien)\b/i;
  const activeCaloriesMatch = oneNearLabel(activeCaloriesLabel, caloriePattern);
  const totalCaloriesMatch = oneNearLabel(totalCaloriesLabel, caloriePattern);
  if (activeCaloriesMatch && (!draft.activeCalories || sources.activeCalories?.includes("explicit-unit candidate"))) {
    setField("activeCalories", String(Number(activeCaloriesMatch[1])));
  }
  if (totalCaloriesMatch && (!draft.totalCalories || sources.totalCalories?.includes("explicit-unit candidate"))) {
    setField("totalCalories", String(Number(totalCaloriesMatch[1])));
  }
  const primaryCaloriesMatch = activeCaloriesMatch || totalCaloriesMatch;
    const compactCalorieLabelText = sourceText.replace(/[\s-]+/g, "").toLowerCase();
    const bothCalorieBasisLabelsVisible = /(?:activecalories|activitycalories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien)/i.test(compactCalorieLabelText)
      && /(?:totalcalories|gesamtkilokalorien|gesamtkalorien)/i.test(compactCalorieLabelText);
    const hasAnyCalorieBasisLabelVisible = /(?:activecalories|activitycalories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien|totalcalories|gesamtkilokalorien|gesamtkalorien)/i.test(compactCalorieLabelText);
  if (primaryCaloriesMatch && (!draft.calories || /\b(?:bpm|heart|herzfrequenz|puls)\b/i.test(sources.calories || "")
      || sources.calories?.includes("explicit-unit candidate"))) {
    setField("calories", String(Number(primaryCaloriesMatch[1])));
    draft.caloriesBasis = Boolean(activeCaloriesMatch) !== Boolean(totalCaloriesMatch) && !bothCalorieBasisLabelsVisible
      ? activeCaloriesMatch ? "active" : "total" : undefined;
  } else if (calories.length === 1 && !hasAnyCalorieBasisLabelVisible
      && (!draft.calories || /\b(?:bpm|heart|herzfrequenz|puls)\b/i.test(sources.calories || "")
          || sources.calories?.includes("explicit-unit candidate"))) {
    setField("calories", String(Number(calories[0][1])));
    draft.caloriesBasis = "unspecified";
  }

  if (!draft.elevation && labels.elevation.test(sourceText)) {
    const match = oneNearLabel(labels.elevation, /\b(\d{1,5})\s*(m|meters?|metres?|ft|feet)\b/gi);
    if (match) setField("elevation", String(Math.round(Number(match[1]) * (/^f/i.test(match[2]) ? 0.3048 : 1))));
  }

  if (!draft.cadence && labels.cadence.test(sourceText)) {
    const match = oneNearLabel(labels.cadence, /\b(\d{2,3})\s*(spm|steps?\s*\/\s*min|strides?\s*\/\s*min)\b/gi);
    if (match) {
      const unit = /strides?/i.test(match[2]) ? "strides/min" : "steps/min";
      setField("cadence", String(Number(match[1])), (next) => { next.cadenceUnit = unit; });
    }
  }

  return validateMetricConsistency({ ...report, draft, fieldConfidence: confidence, fieldSources: sources });
}

export function parseActivityScreenshotDetailed(text: string): ScreenshotParseReport {
  const paceRepair = repairOcrPaceColon(text);
  const lines = normalizeScreenshotOcrLines(paceRepair.text), clean = lines.join(" "), lower = clean.toLocaleLowerCase();
  const warnings: string[] = [], fieldConfidence: Record<string, number | null> = {}, fieldSources: Record<string, string> = {};
  const typeMatch = lower.match(/\b(?:trail\s+running|running|run|laufbandtraining|laufbandlauf|lauf(?:en)?|jogging|treadmill(?:\s+running|\s+workout)?|walking|walk|gehen|spaziergang|hiking|wandern|cycling|bike|radfahren|fahrrad|swimming|swim|schwimmen|strength|krafttraining|weight\s+training|yoga|pilates|bodyweight|calisthenics|körpergewicht)\b/i)
    || lower.match(/\b[\p{L}]+lauf\b/iu);
  const typeText = typeMatch?.[0] || "";
  let type: ScreenshotDraft["type"] = /running|trail|^run$|lauf|jogging|treadmill/.test(typeText) ? "Running"
    : /walking|^walk$|gehen|spaziergang|hiking|wandern/.test(typeText) ? "Walking"
      : /cycling|bike|radfahren|fahrrad/.test(typeText) ? "Cycling"
        : /swimming|^swim$|schwimmen/.test(typeText) ? "Swimming"
          : /strength|krafttraining|weight/.test(typeText) ? "Strength"
            : /yoga/.test(typeText) ? "Yoga" : /pilates/.test(typeText) ? "Pilates"
              : /bodyweight|calisthenics|körpergewicht/.test(typeText) ? "Bodyweight" : "Other";
  fieldConfidence.type = type === "Other" ? null : 90;
  fieldSources.type = typeMatch?.[0] || "";
  // Apple Fitness lays its back button over the first letter of long German
  // titles ("Laufen outdoor" is read as "<)aufen outdoor"). A missing or
  // misread first letter is accepted only right before the indoor/outdoor
  // qualifier of the title; pace and cadence decide below whether the
  // recovered type still needs the user's confirmation.
  const truncatedTitle = type === "Other"
    ? lower.match(/(?:^|[^\p{L}])(\p{L}?(aufen|ehen|adfahren))\s+(?:outdoor|indoor|im\s+freien|drinnen)\b/u) : null;
  if (truncatedTitle) {
    type = truncatedTitle[2] === "aufen" ? "Running" : truncatedTitle[2] === "ehen" ? "Walking" : "Cycling";
    fieldConfidence.type = 60;
    fieldSources.type = "partly hidden title: " + truncatedTitle[0].trim();
  }
  const appDetection = detectScreenshotApp(clean);
  const sourceApp = appDetection.sourceApp;
  fieldConfidence.sourceApp = sourceApp === "Unknown" ? null : appDetection.confidence;
  fieldSources.sourceApp = sourceApp === "Unknown" ? "" : sourceApp;

  const distancePattern = new RegExp("^\\s*" + numberToken + "\\s*(km|kilometers?|kilometres?|kilometer|kilometre|mi|miles?|m)\\b", "i");
  const distanceAnywhere = new RegExp(numberToken + "\\s*(km|kilometers?|kilometres?|kilometer|kilometre|mi|miles?|m)\\b", "gi");
  const distanceValue = (match: RegExpMatchArray) => {
    const value = parseLocalizedNumber(match[1]);
    if (value === undefined || value <= 0) return undefined;
    const unit = match[2].toLowerCase(), km = unit === "m" ? value / 1000 : /^(mi|mile)/.test(unit) ? value * 1.609344 : value;
    return km <= 1000 ? String(Math.round(km * 1000) / 1000) : undefined;
  };
  const distanceCandidates = afterLabelCandidates(lines, labels.distance, distancePattern, (match) => {
    return distanceValue(match);
  }, (line) => /\b(?:total\s+distance|gesamtstrecke)\b/i.test(line) ? 0 : 1,
  /\b(?:elevation|höhenmeter|ascent|anstieg|gain|pace|tempo|best|goal|target)\b/i);
  let distancePick = chooseCandidate(distanceCandidates);
  if (!distanceCandidates.length) {
    for (let index = 1; index < lines.length; index += 1) {
      if (!labels.distance.test(lines[index])) continue;
      const previousLine = lines[index - 1];
      const matches = [...previousLine.matchAll(distanceAnywhere)];
      const lastMatch = matches.at(-1);
      if (!lastMatch || /:(?:\s*)$/.test(previousLine.slice(0, lastMatch.index))) continue;
      const value = distanceValue(lastMatch);
      if (value) distanceCandidates.push({ value, source: previousLine + " → " + lines[index], rank: 0 });
    }
    distancePick = chooseCandidate(distanceCandidates);
  }
  if (!distanceCandidates.length) {
    const unlabelled: Candidate<string>[] = [];
    for (const line of lines) {
      if (/\b(?:elevation|höhenmeter|ascent|anstieg|gain|best|goal|target)\b/i.test(line)) continue;
      for (const match of line.matchAll(distanceAnywhere)) {
        if (/:(?:\s*)$/.test(line.slice(0, match.index))) continue;
        const value = parseLocalizedNumber(match[1]);
        if (value === undefined || value <= 0) continue;
        const unit = match[2].toLowerCase(), km = unit === "m" ? value / 1000 : /^(mi|mile)/.test(unit) ? value * 1.609344 : value;
        if (km <= 1000) unlabelled.push({ value: String(Math.round(km * 1000) / 1000), source: line, rank: 0 });
      }
    }
    distancePick = chooseCandidate(unlabelled);
    if (distancePick.value) distancePick.confidence = 58;
  }
  const distance = distancePick.value || "";
  if (distancePick.ambiguous) warnings.push("Multiple equally labelled distances were found; distance was left blank.");
  fieldConfidence.distance = distancePick.confidence; fieldSources.distance = distancePick.source;

  const durationPattern = /^\s*(\d{1,3}:[0-5]\d(?::[0-5]\d)?|\d+(?:[,.]\d+)?\s*(?:min(?:ute)?s?|m)(?:\s+\d+(?:[,.]\d+)?\s*(?:s|sec(?:ond)?s?))?)\b/i;
  const durationCandidates = afterLabelCandidates(lines, labels.duration, durationPattern, (match, source) => durationMinutes(match[1], source),
    (line) => /\b(?:trainingszeit|exercise\s+time|workout\s+time|elapsed\s+time|verstrichene\s+zeit|total\s+time|gesamtzeit|duration|dauer)\b/i.test(line) ? 0
      : /\b(?:moving\s+time|bewegungszeit|active\s+time)\b/i.test(line) ? 1 : 2,
    /\b(?:start(?:ed)?(?:\s*time)?|startzeit|record|rekord|personal\s+(?:best|record)\s+(?:time|zeit)|bisher\s+schnellste\s+zeit|best\s+(?:time|zeit)|fastest\s+(?:time|zeit))\b/i);  // Garmin can put several metric values on one OCR row and move the labels
  // to the following rows. Bind a preceding duration only to its immediate
  // duration label, excluding personal-best context and pace-shaped values.
  let durationRecoveredFromPaceRow = false;
  for (let index = 1; index < lines.length; index += 1) {
    const labelLine = lines[index];
    if (!labels.duration.test(labelLine)) continue;
    const precedingLine = lines[index - 1];
    const priorContext = lines.slice(Math.max(0, index - 3), index).join(" ");
    if (/\b(?:record|rekord|personal\s+(?:best|record)\s+(?:time|zeit)|bisher\s+schnellste\s+zeit|best\s+(?:time|zeit)|fastest\s+(?:time|zeit))\b/i.test(priorContext)) continue;
    if (/\/\s*(?:km|mi)\b/i.test(precedingLine)) continue;

    const directMatch = precedingLine.match(durationPattern);
    const paceRowClock = !directMatch && labels.pace.test(precedingLine)
      ? precedingLine.match(/\b(\d{1,3}:[0-5]\d(?::[0-5]\d)?)\b/)
      : null;
    const valueMatch = directMatch || paceRowClock;
    if (!valueMatch) continue;
    const rawValue = valueMatch[1];
    if (paceRowClock && Number(rawValue.split(":")[0]) < 15) continue;
    const suffix = precedingLine.slice((paceRowClock?.index || 0) + valueMatch[0].length);
    if (!/^(?:\s+(?:\d+(?:[.,]\d+)?|kcal|bpm|w(?:atts?)?|spm|steps?\s*\/\s*min|km|mi|m|ft|feet))*\s*$/i.test(suffix)) continue;
    const value = durationMinutes(rawValue, labelLine);
    if (value === undefined) continue;
    const rank = /\b(?:trainingszeit|exercise\s+time|workout\s+time|elapsed\s+time|verstrichene\s+zeit|total\s+time|gesamtzeit|duration|dauer)\b/i.test(labelLine) ? 0
      : /\b(?:moving\s+time|bewegungszeit|active\s+time)\b/i.test(labelLine) ? 1 : 2;
    durationRecoveredFromPaceRow ||= Boolean(paceRowClock);
    durationCandidates.push({ value, source: precedingLine + " → " + labelLine, rank });
  }
  const durationPick = chooseCandidate(durationCandidates), duration = durationPick.value || "";
  if (durationRecoveredFromPaceRow && duration) {
    durationPick.confidence = 55;
    warnings.push("A duration clock was separated from a pace label by OCR; verify duration manually.");
  }
  const durationSource = durationPick.source || "";
  const exactClock = durationSource.match(/\b(\d{1,3}):([0-5]\d):([0-5]\d)\b/);
  const twoPartClock = durationSource.match(/\b(\d{1,3}):([0-5]\d)\b/);
  const minuteValue = durationSource.match(/\b(\d+(?:[,.]\d+)?)\s*(?:min(?:ute)?s?|m)(?:\s+(\d+(?:[,.]\d+)?)\s*(?:s|sec(?:ond)?s?))?\b/i);
  const twoPartIsHoursMinutes = twoPartClock !== null && Number(twoPartClock[1]) <= 23
    && /\b(?:duration|dauer|elapsed|verstrichene|total\s+time|gesamtzeit|trainingszeit|exercise\s+time|workout\s+time)\b/i.test(durationSource);
  const durationSeconds = exactClock ? Number(exactClock[1]) * 3600 + Number(exactClock[2]) * 60 + Number(exactClock[3])
    : twoPartClock ? Number(twoPartClock[1]) * (twoPartIsHoursMinutes ? 3600 : 60) + Number(twoPartClock[2]) * (twoPartIsHoursMinutes ? 60 : 1)
      : minuteValue ? Math.round((parseLocalizedNumber(minuteValue[1]) || 0) * 60 + (parseLocalizedNumber(minuteValue[2] || "0") || 0)) : undefined;
  const durationKind: NonNullable<ScreenshotDraft["durationKind"]> =
    /trainingszeit|exercise\s+time|workout\s+time/i.test(durationSource) ? "training"
      : /moving\s+time|bewegungszeit|active\s+time/i.test(durationSource) ? "moving"
        : /elapsed|verstrichene/i.test(durationSource) ? "elapsed"
          : /total\s+time|gesamtzeit/i.test(durationSource) ? "total" : "unknown";
  if (durationCandidates.some((item) => /\b(?:moving\s+time|bewegungszeit)\b/i.test(item.source))
    && durationCandidates.some((item) => /\b(?:elapsed|verstrichene|total\s+time)\b/i.test(item.source))) {
    warnings.push("Moving time and elapsed time both appear; elapsed or total time is selected for review.");
  }
  if (durationPick.ambiguous) warnings.push("More than one equally labelled duration was found; duration was left blank.");
  fieldConfidence.duration = durationPick.confidence; fieldSources.duration = durationPick.source;

  const dateCandidates: Candidate<string>[] = [];
  for (const line of lines) {
    const value = dateOnLine(line);
    if (!value) continue;
    if (labels.date.test(line)) dateCandidates.push({ value, source: line, rank: 0 });
    else if (!/\b(?:screenshot|captured|created|downloaded|uploaded|printed|exported)\b/i.test(line)) dateCandidates.push({ value, source: line, rank: 1 });
  }
  const datePick = chooseCandidate(dateCandidates), date = datePick.value || "";
  fieldConfidence.date = datePick.confidence; fieldSources.date = datePick.source;
  if (datePick.ambiguous) warnings.push("Multiple possible activity dates were found; date was left blank.");
  const currentYearApplied = Boolean(date && hasYearlessActivityDate(datePick.source));
  if (currentYearApplied) warnings.push(`The screenshot date had no year; the current year (${date.slice(0, 4)}) was applied. Verify the date.`);

  const timeCandidates = afterLabelCandidates(lines, labels.time, /^\s*(\d{1,2}:[0-5]\d\s*(?:am|pm)?)/i, (match) => parseTime(match[1]));
  const dateAndStartTime = clean.match(/\b\d{1,2}\s*[./]?\s*(?:jan(?:uar|uary)?|feb(?:ruar|uary)?|märz|mär|mar(?:ch)?|apr(?:il)?|may|mai|jun(?:i|e)?|jul(?:i|y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|okt(?:ober)?|oct(?:ober)?|nov(?:ember)?|dez(?:ember)?|dec(?:ember)?)\.?\s*(?:20\d{2}\s*)?(?:[@,·]|um)?\s*(\d{1,2}:[0-5]\d)\b/i);
  if (dateAndStartTime) timeCandidates.push({ value: parseTime(dateAndStartTime[1]) || "", source: dateAndStartTime[0], rank: 0 });
  // English month-first order: "Oct 3, 2026 at 2:55 PM" / "March 12 at 7:41 AM".
  const monthFirstStartTime = clean.match(/\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2},?\s*(?:20\d{2}\s*)?(?:,|at|@|·)?\s*(\d{1,2}:[0-5]\d\s*(?:am|pm)?)/i);
  if (!dateAndStartTime && monthFirstStartTime) timeCandidates.push({ value: parseTime(monthFirstStartTime[1]) || "", source: monthFirstStartTime[0], rank: 0 });
  const numericDateTime = clean.match(/\b\d{1,2}[./]\d{1,2}[./]20\d{2},?\s*(?:um|at|@)?\s*(\d{1,2}:[0-5]\d(?:\s*[ap]m)?)\b(?!:)/i);
  if (numericDateTime) timeCandidates.push({ value: parseTime(numericDateTime[1]) || "", source: numericDateTime[0], rank: 0 });
  // Apple Fitness shows start and end on a line of its own: "13:20–14:15" or "1:20–2:15 PM".
  const rangeLine = lines.flatMap((line) => { const match = /^(\d{1,2}:[0-5]\d)\s*([ap]m)?\s*[–—-]\s*(\d{1,2}:[0-5]\d)\s*([ap]m)?$/i.exec(line); return match ? [match] : []; });
  let rangeEnd = "";
  if (rangeLine.length === 1 && !timeCandidates.length) {
    const [source, from, fromHalf, to, toHalf] = rangeLine[0];
    rangeEnd = parseTime(to + (toHalf ? " " + toHalf : "")) || "";
    let start = parseTime(from + (fromHalf ?? toHalf ? " " + (fromHalf ?? toHalf) : "")) || "";
    if (!fromHalf && toHalf && start > rangeEnd) start = parseTime(from + (/pm/i.test(toHalf) ? " am" : " pm")) || "";
    if (start) timeCandidates.push({ value: start, source, rank: 0 });
  }
  const timePick = chooseCandidate(timeCandidates), time = timePick.value || "";
  fieldConfidence.time = timePick.confidence; fieldSources.time = timePick.source;
  if (timePick.ambiguous) warnings.push("Multiple possible start times were found; start time was left blank.");
  const dateLineForRange = datePick.source || "";
  const timeRange = dateLineForRange.match(/\b(\d{1,2}:[0-5]\d)\s*[–—-]\s*(\d{1,2}:[0-5]\d)\b/);
  const endTime = timeRange ? parseTime(timeRange[2]) || "" : rangeEnd;

  const paceCandidates = afterLabelCandidates(lines, labels.pace, /^\s*(\d{1,2}[:'′][0-5]\d)["″]?\s*(?:min\s*)?(\/\s*(?:km|mi|mile)|per\s+(?:km|mile))?/i,
    (match, line) => {
      if (/\b(?:best(?:es|e)?|fastest|maximum|max\.?)\s*(?:pace|tempo)\b/i.test(line)) return undefined;
      const unit = match[2] ? (match[2].toLowerCase().includes("mi") ? "min/mi" : "min/km") : "";
      const [minute, second] = match[1].split(/[:'′]/).map(Number);
      return minute > 0 && second < 60 ? minute + ":" + String(second).padStart(2, "0") + (unit ? " " + unit : "") : undefined;
    }, (line) => /\b(?:average|avg|durchschnitt)\b/i.test(line) ? 0 : 1,
    /\b(?:best(?:es|e)?|fastest|maximum|max\.?)\s*(?:pace|tempo)\b/i);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const paceContext = lines.slice(Math.max(0, index - 1), index + 1).join(" ");
    if (/\b(?:best(?:es|e)?|fastest|maximum|max\.?)\s*(?:pace|tempo)\b/i.test(paceContext)) continue;
    for (const match of line.matchAll(/\b(\d{1,2})[:'′]([0-5]\d)["″]?\s*(?:min\s*)?(\/\s*(km|mi|mile)|per\s+(km|mi|mile))\b/gi)) {
      const unit = (match[4] || match[5]).toLowerCase().startsWith("mi") ? "min/mi" : "min/km";
      paceCandidates.push({ value: match[1] + ":" + match[2] + " " + unit, source: line, rank: -1 });
    }
  }
  const pacePick = chooseCandidate(paceCandidates), pace = pacePick.value || "";
  if (pace && !/min\/(?:km|mi)$/.test(pace)) pacePick.confidence = 55;
  fieldConfidence.pace = pacePick.confidence; fieldSources.pace = pacePick.source;
  if (pacePick.ambiguous) warnings.push("Average pace is ambiguous; pace was left blank.");
  if (pace && distance && durationSeconds !== undefined) {
    const paceMatch = pace.match(/^(\d{1,2}):([0-5]\d)\s+min\/(km|mi)$/);
    if (paceMatch) {
      const shownSeconds = Number(paceMatch[1]) * 60 + Number(paceMatch[2]);
      const expectedSecondsPerKm = durationSeconds / Number(distance);
      const expectedInShownUnit = paceMatch[3] === "mi" ? expectedSecondsPerKm * 1.609344 : expectedSecondsPerKm;
      if (Math.abs(shownSeconds - expectedInShownUnit) > 15) {
        warnings.push("Displayed pace does not closely match duration and distance; the screenshot value is preserved for review.");
      }
    }
  }
  if (pace && pacePick.confidence === 55) warnings.push("Pace unit is missing; select min/km or min/mi before saving.");
  if (paceRepair.repaired) warnings.push("OCR pace punctuation was repaired from digits; verify the pace and unit manually.");

  const hrCandidates = afterLabelCandidates(lines, labels.heartRate, /^\s*(\d{2,3})\s*(?:bpm|beats?\s*\/\s*min|schl(?:äge)?\s*\/\s*min)?/i,
    (match, line) => {
      if (/\b(?:max(?:imum)?|höchst(?:e|er)?|spitze)\s*(?:heart\s*rate|hr|herzfrequenz|puls)\b/i.test(line)) return undefined;
      const value = Number(match[1]); return value >= 30 && value <= 240 ? String(value) : undefined;
    }, (line) => /\b(?:average|avg|durchschnitt)\b/i.test(line) ? 0 : 1,
    /\b(?:max(?:imum)?|höchst(?:e|er)?|spitze)\s*(?:heart\s*rate|hr|herzfrequenz|puls)\b/i);
  for (let index = 0; index < lines.length; index += 1) {
    if (!labels.heartRate.test(lines[index]) || /\b(?:max(?:imum)?|höchst(?:e|er)?|spitze)\b/i.test(lines[index])) continue;
    for (let previous = index - 1; previous >= Math.max(0, index - 2); previous -= 1) {
      const bpm = lines[previous].match(/\b(\d{2,3})\s*(?:bpm|beats?\s*\/\s*min|schl(?:äge)?\s*\/\s*min)\b/i);
      if (!bpm) continue;
      const value = Number(bpm[1]);
      if (value >= 30 && value <= 240) hrCandidates.push({ value: String(value), source: lines[previous] + " → " + lines[index], rank: 0 });
      break;
    }
  }
  const hrPick = chooseCandidate(hrCandidates), heartRate = hrPick.value || "";
  fieldConfidence.heartRate = hrPick.confidence; fieldSources.heartRate = hrPick.source;

  const caloriesPick = chooseCandidate(afterLabelCandidates(lines, labels.calories, new RegExp("^\\s*" + numberToken, "i"),
    (match, source) => { const at = source.indexOf(match[0]); const after = at < 0 ? "" : source.slice(at + match[0].length, at + match[0].length + 18); if (/^\s*(?:bpm|beats?\s*\/\s*min)\b/i.test(after)) return undefined; const value = parseLocalizedNumber(match[1]); return value !== undefined && value >= 0 && value <= 20000 ? String(Math.round(value)) : undefined; },
    (line) => /active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien/i.test(line) ? 0
      : /total\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(line) ? 2 : 1));
  for (let index = 0; index < lines.length; index += 1) {
    if (!/\b(?:calories|kcal|kalorien|energie|gesamtkalorien|gesamtenergie)\b/i.test(lines[index])) continue;
    if (caloriesPick.value) break;
    // In the Garmin summary layout, OCR may place timer duration and calories
    // on one row, followed by their labels on separate rows. Only recover the
    // trailing count when the intervening label is explicitly total duration
    // and the current label is explicitly total calories.
    const previousLabel = lines[index - 1] || "";
    const combinedMetricRow = lines[index - 2] || "";
    if (labels.duration.test(previousLabel)
      && /\b(?:total\s+calories|gesamtkalorien|gesamtkilokalorien|gesamtenergie)\b/i.test(lines[index])) {
      const trailingCalories = combinedMetricRow.match(/\b\d{1,3}:[0-5]\d(?::[0-5]\d)?\b\s+(\d{2,5})\b/);
      const value = trailingCalories ? Number(trailingCalories[1]) : NaN;
      if (value > 0 && value <= 20000) {
        caloriesPick.value = String(value);
        caloriesPick.source = combinedMetricRow + " → " + previousLabel + " → " + lines[index];
        caloriesPick.confidence = 55;
        break;
      }
    }
    // Only use a value immediately adjacent to the calorie label when its
    // unit is explicit. Never borrow a nearby heart-rate or other metric.
    const previousLine = lines[index - 1] || "";
    if (!caloriesPick.value && !Object.values(labels).some((pattern) => pattern.test(previousLine))) {
      const explicitCalories = previousLine.match(/^\s*(\d{2,5})\s*(?:kcal|calories?)\s*$/i);
      const value = explicitCalories ? Number(explicitCalories[1]) : NaN;
      if (value >= 0 && value <= 20000) {
        caloriesPick.value = String(value);
        caloriesPick.source = previousLine + " → " + lines[index];
        caloriesPick.confidence = 60;
      }
    }
  }
  const calories = caloriesPick.value || "";
  fieldConfidence.calories = caloriesPick.confidence; fieldSources.calories = caloriesPick.source;
  const calorieNumberCandidates = afterLabelCandidates(lines, labels.calories, new RegExp("^\\s*" + numberToken, "i"),
    (match, source) => { const at = source.indexOf(match[0]); const before = at < 0 ? "" : source.slice(Math.max(0, at - 36), at); const after = at < 0 ? "" : source.slice(at + match[0].length, at + match[0].length + 18); if (/^\s*(?:bpm|beats?\s*\/\s*min)\b/i.test(after) || /\b(?:heart\s*rate|herzfrequenz|puls|hr)\b[^0-9]{0,18}$/i.test(before)) return undefined; const value = parseLocalizedNumber(match[1]); return value !== undefined && value >= 0 && value <= 20000 ? String(Math.round(value)) : undefined; },
    (line) => /active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien/i.test(line) ? 0
      : /total\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(line) ? 2 : 1);
  if (caloriesPick.value && caloriesPick.source) {
    // OCR can place the Garmin metric value and label on adjacent rows.
    calorieNumberCandidates.push({
      value: caloriesPick.value,
      source: caloriesPick.source,
      rank: /active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien/i.test(caloriesPick.source) ? 0
        : /total\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(caloriesPick.source) ? 2 : 1,
    });
  }
  const restingValues = new Set(text.split(/\r?\n/).map(line =>
    /^(?:ruhekalorien|ruheenergie|resting calories|resting energy)\s*[:–-]?\s*(\d{1,5})(?:\s*kcal)?$/i.exec(line.trim())?.[1]).filter(Boolean));
  const restingCalories = restingValues.size === 1 ? [...restingValues][0] : undefined;
  const activeCalories = chooseCandidate(calorieNumberCandidates.filter((item) => /active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien/i.test(item.source))).value || "";
  const totalCalories = chooseCandidate(calorieNumberCandidates.filter((item) => /total\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(item.source))).value || "";
  const hasActiveCalories = Boolean(activeCalories), hasTotalCalories = Boolean(totalCalories);
  const compactCalorieLabelText = text.replace(/[\s-]+/g, "").toLowerCase();
  const bothCalorieLabelsVisible = /(?:activecalories|activitycalories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien)/i.test(compactCalorieLabelText)
    && /(?:totalcalories|gesamtkilokalorien|gesamtkalorien)/i.test(compactCalorieLabelText);
  const hasAnyCalorieBasisLabelVisible = /(?:activecalories|activitycalories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien|totalcalories|gesamtkilokalorien|gesamtkalorien)/i.test(compactCalorieLabelText);
  const caloriesBasis = !bothCalorieLabelsVisible && hasActiveCalories !== hasTotalCalories
    ? hasActiveCalories ? "active" as const : "total" as const
    : !hasAnyCalorieBasisLabelVisible && !hasActiveCalories && !hasTotalCalories && calories ? "unspecified" as const : undefined;
  const elevationPick = chooseCandidate(afterLabelCandidates(lines, labels.elevation, new RegExp("^\\s*" + numberToken + "\\s*(m|meters?|ft|feet)\\b", "i"),
    (match) => {
      const value = parseLocalizedNumber(match[1]), unit = match[2]?.toLowerCase();
      const meters = unit === "ft" || unit === "feet" ? (value || 0) * 0.3048 : value;
      return meters !== undefined && meters >= 0 && meters <= 100000 ? String(Math.round(meters)) : undefined;
    }));
  const elevation = elevationPick.value || "";
  fieldConfidence.elevation = elevationPick.confidence; fieldSources.elevation = elevationPick.source;
  const parseStepCount = (raw: string) => {
    const compact = raw.trim().replace(/[ '’]/g, "");
    if (!compact) return undefined;
    // Step totals are whole counts. A three-digit group after a comma or dot is
    // a thousands separator here (1,234 steps), never a decimal fraction.
    const grouped = compact.match(/^\d{1,3}(?:[.,]\d{3})+$/);
    const value = grouped ? Number(compact.replace(/[.,]/g, "")) : parseLocalizedNumber(compact);
    return value !== undefined && Number.isFinite(value) && value >= 0 && value <= 200000
      ? String(Math.round(value)) : undefined;
  };
  const stepValuePattern = new RegExp("^\\s*" + numberToken + "(?=\\s|$)", "i");
  const stepRateContext = /\b(?:steps?|schritte)\s*(?:\/\s*|per\s+|pro\s+)(?:min(?:ute)?s?)\b|\b(?:step\s*rate|schrittfrequenz|cadence|kadenz)\b/i;
  const stepCandidates = afterLabelCandidates(lines, labels.steps, stepValuePattern,
    (match) => parseStepCount(match[1]), () => 0, stepRateContext)
    .filter((candidate) => !stepRateContext.test(candidate.source));
  // Some apps place the value before its label, or OCR puts the label on the
  // next line. Keep this context-bound so cadence and unrelated numbers do not
  // become a step total.
  for (let index = 0; index < lines.length; index += 1) {
    if (!labels.steps.test(lines[index]) || stepRateContext.test(lines[index])
      || stepRateContext.test(lines[index - 1] || "") || stepRateContext.test(lines[index + 1] || "")) continue;
    const existing = stepCandidates.some((candidate) => candidate.source === lines[index]);
    if (existing) continue;
    for (let previous = index; previous >= Math.max(0, index - 1); previous -= 1) {
      const match = lines[previous].match(new RegExp(numberToken + "\\s*(?:steps|schritte)\\b", "i"));
      const priorLineValue = previous < index ? lines[previous].match(new RegExp("^\\s*" + numberToken + "\\s*$", "i")) : null;
      const raw = match?.[1] || priorLineValue?.[1];
      const value = raw ? parseStepCount(raw) : undefined;
      if (value !== undefined) {
        stepCandidates.push({ value, source: lines[previous] + (previous < index ? " → " + lines[index] : ""), rank: 0 });
        break;
      }
    }
  }
  const stepsPick = chooseCandidate(stepCandidates);
  const steps = stepsPick.value || "";
  fieldConfidence.steps = stepsPick.confidence; fieldSources.steps = stepsPick.source;
  const cadenceCandidates = afterLabelCandidates(lines, labels.cadence, /^\s*(\d{2,3}(?:[,.]\d+)?)\s*(steps?\s*\/\s*min|steps?\s*per\s*min|spm|strides?\s*\/\s*min|strides?\s*per\s*min|stride\s*rate|schritte?\s*\/\s*min|schritte?\s*pro\s*min)?\b/i,
    (match, source) => {
      const value = parseLocalizedNumber(match[1]), unitContext = (match[2] || "") + " " + source;
      if (value === undefined || value <= 0 || value > 300) return undefined;
      if (/stride|trittfrequenz/i.test(unitContext)) return { value: String(value), unit: "strides/min" as const };
      if (/steps?|spm|schrittfrequenz|kadenz|cadence/i.test(unitContext)) return { value: String(value), unit: "steps/min" as const };
      return undefined;
    });
  const cadencePick = chooseCandidate(cadenceCandidates);
  const cadence = cadencePick.value?.value || "";
  const cadenceUnit = cadencePick.value?.unit;
  const powerCandidates = afterLabelCandidates(lines, labels.power, new RegExp("^\\\\s*" + numberToken + "\\\\s*w(?:atts?)?\\\\b", "i"),
    (match) => { const value = parseLocalizedNumber(match[1]); return value !== undefined && value >= 0 && value <= 2500 ? String(Math.round(value)) : undefined; });
  const directPowerMatch = clean.match(/(?:average\s+power|avg\.?\s*power|durchschnittsleistung|leistung)[^0-9]{0,12}(\d{1,4}(?:[.,]\d+)?)\s*(?:w|watts)\b/i);
  if (directPowerMatch) {
    const value = parseLocalizedNumber(directPowerMatch[1]);
    if (value !== undefined && value >= 0 && value <= 2500) {
      powerCandidates.push({ value: String(Math.round(value)), source: directPowerMatch[0], rank: 0 });
    }
  }
  const powerPick = chooseCandidate(powerCandidates);
  const powerWatts = powerPick.value || "";
  const exertionCandidates = afterLabelCandidates(lines, labels.exertion, /^\s*[^0-9]{0,12}(\d{1,2})(?:\s*\/\s*10)?(?:\s+([\p{L}]+))?/iu,
    (match) => {
      const value = Number(match[1]);
      return value >= 1 && value <= 10 ? { score: String(value), label: match[2] || "" } : undefined;
    });
  const exertion = chooseCandidate(exertionCandidates).value;
  const exertionScore = exertion?.score || "";
  const exertionLabel = exertion?.label || "";
  const trainingTypeLine = sourceApp === "Runna" ? lines.find((line) => /^\s*(?:tempo|easy|recovery|long\s+run|intervals?|steady|threshold)(?:\s*[▼▾·*]|$)/i.test(line)) : undefined;
  const trainingType = trainingTypeLine?.trim().replace(/[▼▾·*]+/g, "").trim() || "";
  fieldConfidence.durationSeconds = durationSeconds === undefined ? null : durationPick.confidence;
  fieldSources.durationSeconds = durationSource;
  fieldConfidence.durationKind = durationSource ? durationPick.confidence : null;
  fieldSources.durationKind = durationSource;
  fieldConfidence.endTime = endTime ? timePick.confidence : null;
  fieldSources.endTime = endTime ? dateLineForRange : "";
  fieldConfidence.cadence = cadence ? cadencePick.confidence : null;
  fieldSources.cadence = cadencePick.value ? cadencePick.source : "";
  fieldConfidence.powerWatts = powerWatts ? powerPick.confidence : null;
  fieldSources.powerWatts = powerPick.source;
  fieldConfidence.exertion = exertionScore ? chooseCandidate(exertionCandidates).confidence : null;
  fieldSources.exertion = exertionCandidates.length ? chooseCandidate(exertionCandidates).source : "";
  fieldConfidence.activeCalories = activeCalories ? chooseCandidate(calorieNumberCandidates.filter((item) => /active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien/i.test(item.source))).confidence : null;
  fieldSources.activeCalories = activeCalories ? chooseCandidate(calorieNumberCandidates.filter((item) => /active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|aktivkalorien|aktive\s+kalorien/i.test(item.source))).source : "";
  fieldConfidence.totalCalories = totalCalories ? chooseCandidate(calorieNumberCandidates.filter((item) => /total\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(item.source))).confidence : null;
  fieldSources.totalCalories = totalCalories ? chooseCandidate(calorieNumberCandidates.filter((item) => /total\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(item.source))).source : "";
  fieldConfidence.trainingType = trainingType ? 78 : null;
  fieldSources.trainingType = trainingTypeLine || "";
  const movingCandidate = durationCandidates.filter((candidate) => /\b(?:moving\s+time|bewegungszeit|active\s+time)\b/i.test(candidate.source))
    .sort((a, b) => a.rank - b.rank)[0];
  const movingDurationMinutes = movingCandidate?.value || "";

  if (truncatedTitle) {
    // Only metrics typical of the recovered type confirm it; anything else
    // (no pace, contradicting pace or cadence, cycling) keeps it under review.
    const paceMatch = pace.match(/^(\d{1,2}):([0-5]\d)(?:\s+min\/(km|mi))?$/i);
    const paceSeconds = paceMatch ? (Number(paceMatch[1]) * 60 + Number(paceMatch[2])) / (paceMatch[3]?.toLowerCase() === "mi" ? 1.609344 : 1) : undefined;
    const stepsPerMinute = cadence && cadenceUnit === "steps/min" ? Number(cadence) : undefined;
    const backed = type === "Running"
      ? paceSeconds !== undefined && paceSeconds >= 150 && paceSeconds <= 540 && (stepsPerMinute === undefined || stepsPerMinute >= 140)
      : type === "Walking"
        ? paceSeconds !== undefined && paceSeconds >= 540 && paceSeconds <= 1500 && (stepsPerMinute === undefined || stepsPerMinute < 140)
        : false;
    fieldConfidence.type = backed ? 75 : 45;
    if (!backed) warnings.push("Activity type was read from a partly hidden title; check it before saving.");
  }
  const uncertain = [
    ...(type === "Other" || (truncatedTitle && (fieldConfidence.type ?? 0) < 70) ? ["type"] : []), ...(!date || datePick.ambiguous || currentYearApplied ? ["date"] : []),
    ...(!time || timePick.ambiguous ? ["time"] : []), ...(!duration || durationPick.ambiguous || (durationPick.confidence !== null && durationPick.confidence < 60) ? ["duration"] : []),
    ...(!distance || distancePick.ambiguous || (distancePick.confidence !== null && distancePick.confidence < 60) ? ["distance"] : []), ...(paceRepair.repaired || pacePick.ambiguous || (pacePick.confidence !== null && pacePick.confidence < 60) ? ["pace"] : []),
    ...(hrPick.ambiguous || (hrPick.confidence !== null && hrPick.confidence < 60) ? ["heartRate"] : []),
    ...(caloriesPick.confidence !== null && caloriesPick.confidence < 60 ? ["calories"] : []),
    ...(sourceApp === "Unknown" ? ["sourceApp"] : []),
  ];
  if (type === "Other") warnings.push("Activity type was not recognized; choose it manually.");
  if (!date) warnings.push("Activity date was not reliably recognized; enter it manually.");
  if (!time) warnings.push("Start time was not reliably recognized; enter it manually.");
  if (!duration) warnings.push("Duration was not reliably recognized; enter it manually.");
  if (!distance && ["Running", "Cycling", "Swimming"].includes(type)) warnings.push("Distance was not reliably recognized; enter it manually.");
  if (!steps && type === "Running") warnings.push("No measured step total was recognized; a clearly labeled estimate is available when distance and pace are valid.");
  if (distance && durationSeconds !== undefined && pace && ["training", "moving", "total"].includes(durationKind)) {
    const discrepancy = distancePaceError(distance, durationSeconds, pace);
    const allowedDifference = Math.max(90, durationSeconds * 0.025);
    if (Number.isFinite(discrepancy) && discrepancy > allowedDifference) {
      if (!uncertain.includes("distance")) uncertain.push("distance");
      if (!uncertain.includes("pace")) uncertain.push("pace");
      fieldConfidence.distance = Math.min(fieldConfidence.distance ?? 45, 45);
      fieldConfidence.pace = Math.min(fieldConfidence.pace ?? 45, 45);
      warnings.push("Distance, duration and pace disagree beyond rounding tolerance; verify these fields before saving.");
    }
  }
  const contextNotes = [
    durationSeconds !== undefined ? `Duration ${Math.floor(durationSeconds / 3600)}:${String(Math.floor(durationSeconds / 60) % 60).padStart(2, "0")}:${String(durationSeconds % 60).padStart(2, "0")} (${durationKind})` : "",
    endTime ? `End time ${endTime}` : "",
    trainingType ? `Workout category ${trainingType} (not activity type)` : "",
    elevation ? `Elevation gain ${elevation} m` : "",
    cadence ? `Cadence ${cadence} ${cadenceUnit}; cadence is not step count` : "",
    powerWatts ? `Average power ${powerWatts} W` : "",
    activeCalories ? `Active calories ${activeCalories} kcal` : "",
    totalCalories ? `Total calories ${totalCalories} kcal` : "",
    exertionScore ? `App exertion rating ${exertionScore}${exertionLabel ? ` (${exertionLabel})` : ""}; not PEKI feedback` : "",
  ].filter(Boolean).join(" · ");
  const parsed = validateMetricConsistency({
    draft: { type, date, time, duration, distance, pace, heartRate, calories, elevation, steps, sourceApp, notes: contextNotes, uncertain, cadence, cadenceUnit, movingDurationMinutes,
      durationSeconds, durationKind, endTime, trainingType, caloriesBasis, restingCalories, activeCalories, totalCalories, powerWatts, exertionScore, exertionLabel },
    fieldConfidence, fieldSources, warnings, languageEstimate: languageEstimate(clean),
  });
  return recoverUniqueLabeledMetrics(parsed, lines.join("\n"));
}

export function parseActivityScreenshot(text: string): ScreenshotDraft {
  return parseActivityScreenshotDetailed(text).draft;
}
export type ScreenshotDuplicateLike = { type: string; date: string; duration: number; distance?: number };
export function findPossibleScreenshotDuplicate<T extends ScreenshotDuplicateLike>(
  items: T[],
  draft: Pick<ScreenshotDraft, "type" | "distance" | "duration">,
  dateTime: Date,
): T | null {
  const type = draft.type.toLowerCase();
  const distance = parseLocalizedNumber(draft.distance);
  const duration = parseLocalizedNumber(draft.duration);
  if (distance === undefined || duration === undefined) return null;
  const localDay = `${dateTime.getFullYear()}-${dateTime.getMonth()}-${dateTime.getDate()}`;
  return items.find((item) => {
    if (item.type.toLowerCase() !== type || item.distance === undefined) return false;
    const existingDate = new Date(item.date);
    const existingDay = `${existingDate.getFullYear()}-${existingDate.getMonth()}-${existingDate.getDate()}`;
    return existingDay === localDay
      && Math.abs(existingDate.getTime() - dateTime.getTime()) <= 3 * 60_000
      && Math.abs(item.distance - distance) <= 0.05
      && Math.abs(item.duration - duration) <= 2;
  }) ?? null;
}


export function screenshotFileError(file: Pick<File, "type" | "size">): string | null {
  if (!new Set(["image/png", "image/jpeg", "image/webp"]).has(file.type)) return "Choose a PNG, JPG, JPEG or WEBP image.";
  if (file.size > 15 * 1024 * 1024) return "This image is larger than 15 MB. Choose a smaller screenshot.";
  return null;
}

type OcrBlock = { paragraphs: { lines: { words: { text: string; confidence: number; bbox: OcrBox; symbols?: { text: string; confidence: number; bbox: OcrBox }[] }[] }[] }[] };
type OcrResult = { data: { text: string; confidence?: number; blocks?: OcrBlock[] | null } };
type TesseractApi = {
  createWorker: (languages: string[], oem: number, options: Record<string, unknown>) => Promise<TesseractWorker>;
};
type TesseractWorker = {
  recognize: (image: HTMLCanvasElement, options?: Record<string, unknown>, output?: Record<string, boolean>) => Promise<OcrResult>;
  setParameters: (parameters: Record<string, string | number>) => Promise<void>;
  terminate: () => Promise<void>;
};

export function resolveTesseractApi(imported: unknown): TesseractApi {
  const candidates: unknown[] = [imported];
  if (imported && typeof imported === "object") {
    const outerDefault = (imported as { default?: unknown }).default;
    candidates.push(outerDefault);
    if (outerDefault && typeof outerDefault === "object") {
      candidates.push((outerDefault as { default?: unknown }).default);
    }
  }
  for (const candidate of candidates) {
    if (candidate && typeof candidate === "object"
      && typeof (candidate as { createWorker?: unknown }).createWorker === "function") {
      return candidate as TesseractApi;
    }
  }
  const exports = imported && typeof imported === "object" ? Object.keys(imported).join(", ") : typeof imported;
  throw new Error("Tesseract.js 6.0.1 loaded without a usable createWorker export. Module exports: " + exports);
}

function distancePaceError(distance:string,durationSeconds:number|undefined,pace:string):number{
  if(!distance||!durationSeconds||!pace)return Number.POSITIVE_INFINITY;
  const d=Number(distance),m=pace.match(/^(\d{1,2}):([0-5]\d)(?:\s+min\/(km|mi))?$/i);
  if(!Number.isFinite(d)||d<=0||!m)return Number.POSITIVE_INFINITY;
  const observed=Number(m[1])*60+Number(m[2]),calculated=durationSeconds/d*(m[3]?.toLowerCase()==="mi"?1.609344:1);
  return Math.abs(observed-calculated);
}

function validateMetricConsistency(report: ScreenshotParseReport): ScreenshotParseReport {
  const { distance, pace, durationSeconds, durationKind } = report.draft;
  // Pace may describe moving/training time rather than elapsed time. Compare
  // only duration types that represent active exercise or an explicitly
  // selected total timer; elapsed time is intentionally excluded.
  if (!distance || !pace || durationSeconds === undefined
    || !["training", "moving", "total"].includes(durationKind || "unknown")) return report;
  const discrepancy = distancePaceError(distance, durationSeconds, pace);
  const tolerance = Math.max(90, durationSeconds * 0.025);
  if (!Number.isFinite(discrepancy) || discrepancy <= tolerance) return report;
  const uncertain = new Set(report.draft.uncertain);
  uncertain.add("distance");
  uncertain.add("pace");
  report.fieldConfidence.distance = Math.min(report.fieldConfidence.distance ?? 45, 45);
  report.fieldConfidence.pace = Math.min(report.fieldConfidence.pace ?? 45, 45);
  return {
    ...report,
    draft: { ...report.draft, uncertain: [...uncertain] },
    warnings: [...new Set([...report.warnings, "Distance, duration and pace disagree beyond rounding tolerance; verify these fields before saving."])],
  };
}

/* ------------------------------------------------------------------------
 * Multi-read fusion
 *
 * Each OCR read (different preprocessing) is turned into label-bound metric
 * values by the geometry engine in screenshotOcrLayout.ts. Reads are then
 * fused per field: agreement raises confidence, disagreement is resolved
 * only by an independent arithmetic check (distance x pace = duration) and is
 * otherwise flagged for manual review. Header fields (type, date, time, app,
 * workout category) come from the text parser above, which reads them from
 * the row-ordered OCR text.
 * --------------------------------------------------------------------- */

export type OcrRead = { words: OcrLayoutWord[]; confidence: number };

type Candidate2 = { value: LayoutValue; read: number };
const EXP_CRITICAL = new Set(["distance", "duration", "steps", "activeCalories"]);
const HEADER_WARNING = /date|start time|activity type|year/i;
const exertionVocabulary: { words: string[]; canonical: string; range: [number, number] }[] = [
  { words: ["leicht", "easy"], canonical: "", range: [1, 3] },
  { words: ["massig", "moderate"], canonical: "", range: [4, 6] },
  { words: ["schwer", "hard"], canonical: "", range: [7, 8] },
  { words: ["maximal", "all out"], canonical: "", range: [9, 10] },
];
const exertionDisplay: Record<string, string> = { leicht: "Leicht", easy: "Easy", massig: "Mäßig", moderate: "Moderate", schwer: "Schwer", hard: "Hard", maximal: "Maximal", "all out": "All Out" };

function canonicalExertionWord(raw: string | undefined): { label: string; range?: [number, number] } {
  if (!raw) return { label: "" };
  const normalized = normalizeLabelText(raw);
  for (const entry of exertionVocabulary) {
    for (const word of entry.words) {
      const limit = word.length >= 6 ? 2 : word.length >= 4 ? 1 : 0;
      if (normalized === word || (limit && editDistance(normalized, word) <= limit)) return { label: exertionDisplay[word], range: entry.range };
    }
  }
  return { label: "" };
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

const formatPace = (seconds: number, unit: string) => Math.floor(seconds / 60) + ":" + String(Math.round(seconds % 60)).padStart(2, "0") + (unit ? " min/" + unit : "");
const roundKm = (km: number) => String(Math.round(km * 1000) / 1000);
const toKm = (value: LayoutValue) => value.unit === "mi" ? value.value * 1.609344 : value.unit === "m" ? value.value / 1000 : value.value;
/** Two-part clocks are minutes:seconds unless pace and distance prove hours:minutes. */
const durationInterpretations = (value: LayoutValue): number[] => value.clockParts?.length === 2
  ? [value.value, value.clockParts[0] * 3600 + value.clockParts[1] * 60] : [value.value];

/** Pace rounding/truncation tolerance in seconds per unit for a candidate triple. */
function paceConsistent(km: number, seconds: number, pace: LayoutValue, displayedDistance: number): boolean {
  if (!(km > 0) || !(seconds > 0)) return false;
  const perUnit = seconds / km * (pace.unit === "mi" ? 1.609344 : 1);
  // Displayed distance is rounded to its last decimal; pace is rounded or
  // truncated to whole seconds by different apps.
  const decimals = (String(displayedDistance).split(".")[1] || "").length;
  const distanceSlack = perUnit * (0.5 * 10 ** -Math.max(decimals, 1)) / km;
  return Math.abs(perUnit - pace.value) <= 1.05 + distanceSlack;
}

const HEADER_FIELDS = ["date", "time", "endTime", "type", "trainingType", "sourceApp"] as const;
type HeaderField = typeof HEADER_FIELDS[number];
const headerMissing = (field: HeaderField, value: string | undefined) => !value || (field === "type" && value === "Other") || (field === "sourceApp" && value === "Unknown");
/** Fields that change EXP, the daily limit or the duplicate check. */
export { EXP_RELEVANT_REVIEW_FIELDS } from "./importReview.ts";

/**
 * Conservative fusion of the header fields (date, start/end time, activity
 * type, workout category, source app) across independent OCR reads.
 * - Values that agree are taken.
 * - A value seen in only one read is taken, keeping that read's doubts.
 * - Contradicting values are never resolved silently: the primary (colour)
 *   read's value is shown, the field is flagged uncertain and a warning names
 *   the conflict, so the user must review it before saving.
 * - A date whose year was inferred is weaker than one with a visible year:
 *   when the day and month agree, the explicit year wins without a conflict.
 */
export function fuseHeaderReports(reports: ScreenshotParseReport[]): {
  draft: ScreenshotDraft; fieldConfidence: Record<string, number | null>; fieldSources: Record<string, string>;
  warnings: string[]; uncertain: Set<string>;
} {
  const primary = reports[0];
  const draft: ScreenshotDraft = { ...primary.draft, uncertain: [] };
  const fieldConfidence: Record<string, number | null> = {};
  const fieldSources: Record<string, string> = {};
  const uncertain = new Set<string>();
  const warnings: string[] = [];
  const inferredYear = reports.map((report) => report.warnings.some((warning) => /no year/i.test(warning)));
  for (const field of HEADER_FIELDS) {
    const present = reports.map((report, read) => ({ report, read, value: report.draft[field] as string | undefined }))
      .filter((item) => !headerMissing(field, item.value));
    if (!present.length) {
      fieldConfidence[field] = null; fieldSources[field] = "";
      // Nothing readable in any read: the primary draft already holds the blank form.
      if (field === "type" || field === "date" || field === "time" || primary.draft.uncertain.includes(field)) uncertain.add(field);
      continue;
    }
    let pool = present;
    if (field === "date" && present.some((item) => !inferredYear[item.read])) {
      const explicit = present.filter((item) => !inferredYear[item.read]);
      const monthDay = (value: string | undefined) => (value || "").slice(5);
      if (present.every((item) => monthDay(item.value) === monthDay(explicit[0].value))) pool = explicit;
    }
    const values = [...new Set(pool.map((item) => item.value))];
    const chosen = pool.find((item) => item.read === 0) ?? pool[0];
    (draft as Record<string, unknown>)[field] = chosen.value;
    fieldConfidence[field] = values.length > 1 ? Math.min(50, chosen.report.fieldConfidence[field] ?? 50) : chosen.report.fieldConfidence[field] ?? null;
    fieldSources[field] = (pool.length > 1 && values.length === 1 ? "agreed in " + pool.length + " reads: " : "") + (chosen.report.fieldSources[field] || "");
    if (values.length > 1) {
      uncertain.add(field);
      warnings.push(field === "type" ? "OCR reads disagreed on the activity type; choose it before saving."
        : field === "date" ? "OCR reads disagreed on the activity date; verify it before saving."
        : field === "time" || field === "endTime" ? "OCR reads disagreed on the start time; verify it before saving."
        : field === "trainingType" ? "OCR reads disagreed on the workout category; verify it before saving."
        : "OCR reads disagreed on the source app; verify it before saving.");
      continue;
    }
    // A single source keeps that read's own doubts about the field.
    const doubted = pool.every((item) => item.report.draft.uncertain.includes(field));
    if (doubted && (field === "type" || field === "date" || field === "time" || field === "sourceApp")) uncertain.add(field);
    if (field === "date" && pool.every((item) => inferredYear[item.read])) {
      uncertain.add("date");
      const note = pool.map((item) => item.report.warnings.find((warning) => /no year/i.test(warning))).find(Boolean);
      if (note) warnings.push(note);
    }
  }
  for (const report of reports) {
    for (const warning of report.warnings) {
      if (!HEADER_WARNING.test(warning) || /no year/i.test(warning)) continue;
      // A read's header doubt stays visible unless fusion settled that field.
      const field = /date/i.test(warning) ? "date" : /start time/i.test(warning) ? "time" : /activity type/i.test(warning) ? "type" : "";
      if (!field || headerMissing(field as HeaderField, draft[field as HeaderField] as string) || uncertain.has(field)) warnings.push(warning);
    }
  }
  return { draft, fieldConfidence, fieldSources, warnings: [...new Set(warnings)], uncertain };
}

export function buildScreenshotReport(reads: OcrRead[]): { report: ScreenshotParseReport; rowsText: string } {
  const readings: LayoutReading[] = reads.map((read) => extractLayoutMetrics(read.words));
  const rowsText = readings[0]?.rowsText || "";
  const headerReports = readings.map((reading) => parseActivityScreenshotDetailed(reading.summaryText));
  const header = headerReports[0] || parseActivityScreenshotDetailed("");
  const fused = fuseHeaderReports(headerReports.length ? headerReports : [header]);
  const headerDraft = fused.draft;
  const fieldConfidence: Record<string, number | null> = { ...header.fieldConfidence, ...fused.fieldConfidence };
  const fieldSources: Record<string, string> = { ...header.fieldSources, ...fused.fieldSources };
  const warnings = fused.warnings;
  const uncertain = fused.uncertain;

  const candidates = new Map<string, Candidate2[]>();
  readings.forEach((reading, read) => {
    for (const value of reading.values) {
      const key = value.field === "duration" || value.field === "calories" ? value.field + ":" + value.variant : value.field;
      const list = candidates.get(key) || [];
      list.push({ value, read });
      candidates.set(key, list);
    }
  });
  const labelled = new Set(readings.flatMap((reading) => reading.labelledFields));

  type Fused = { value: LayoutValue; agreed: boolean; conflict: boolean; reads: number };
  const fuse = (key: string, equal: (a: LayoutValue, b: LayoutValue) => boolean = (a, b) => a.value === b.value): Fused | undefined => {
    const list = candidates.get(key);
    if (!list?.length) return undefined;
    // Several equally-labelled values inside one read are ambiguous.
    const perRead = new Map<number, LayoutValue[]>();
    for (const item of list) perRead.set(item.read, [...(perRead.get(item.read) || []), item.value]);
    const usable = [...perRead.values()].filter((values) => values.every((value) => equal(value, values[0]))).map((values) => values[0]);
    if (!usable.length) return undefined;
    const distinct: LayoutValue[] = [];
    for (const value of usable) if (!distinct.some((item) => equal(item, value))) distinct.push(value);
    const best = [...usable].sort((a, b) => b.confidence - a.confidence)[0];
    return { value: best, agreed: distinct.length === 1 && usable.length > 1, conflict: distinct.length > 1 || usable.length < perRead.size, reads: usable.length };
  };
  const options = (key: string) => {
    const seen: LayoutValue[] = [];
    for (const item of candidates.get(key) || []) if (!seen.some((value) => value.value === item.value.value && value.unit === item.value.unit)) seen.push(item.value);
    return seen;
  };

  // Duration: prefer training/elapsed/total, then moving, then an unqualified time.
  const durationKey = ["duration:training", "duration:elapsed", "duration:total", "duration:moving", "duration:unknown"].find((key) => candidates.has(key));
  const resolvedNotes: string[] = [];
  let distanceFused = fuse("distance", (a, b) => Math.abs(toKm(a) - toKm(b)) < 1e-9);
  let durationFused = durationKey ? fuse(durationKey) : undefined;
  let paceFused = fuse("pace");
  let distanceResolved = false, durationResolved = false, paceResolved = false;
  let durationSeconds = durationFused?.value.value;

  // Arithmetic arbitration across all read hypotheses: choose the unique
  // distance/duration/pace combination consistent within display rounding.
  const distanceOptions = options("distance"), durationOptions = durationKey ? options(durationKey) : [], paceOptions = options("pace");
  if (distanceOptions.length && durationOptions.length && paceOptions.length
    && (durationKey !== "duration:elapsed")) {
    const consistent: { distance: LayoutValue; duration: LayoutValue; seconds: number; pace: LayoutValue }[] = [];
    for (const distance of distanceOptions) for (const duration of durationOptions) for (const seconds of durationInterpretations(duration)) for (const pace of paceOptions) {
      if (paceConsistent(toKm(distance), seconds, pace, distance.value)) consistent.push({ distance, duration, seconds, pace });
    }
    const uniqueDistances = new Set(consistent.map((item) => toKm(item.distance)));
    const uniqueSeconds = new Set(consistent.map((item) => item.seconds));
    const uniquePaces = new Set(consistent.map((item) => item.pace.value));
    if (consistent.length && uniqueDistances.size === 1 && uniqueSeconds.size === 1 && uniquePaces.size === 1) {
      const chosen = consistent[0];
      distanceFused = { value: chosen.distance, agreed: true, conflict: false, reads: 1 };
      durationFused = { value: chosen.duration, agreed: true, conflict: false, reads: 1 };
      paceFused = { value: chosen.pace, agreed: true, conflict: false, reads: 1 };
      durationSeconds = chosen.seconds;
      distanceResolved = durationResolved = paceResolved = true;
      if (distanceOptions.length > 1 || durationOptions.length > 1 || paceOptions.length > 1) resolvedNotes.push("distance");
    } else if (durationFused?.value.clockParts?.length === 2) {
      durationSeconds = durationFused.value.value;
    }
  }

  const draft: ScreenshotDraft = {
    ...headerDraft,
    duration: "", distance: "", pace: "", heartRate: "", calories: "", elevation: "", steps: "",
    notes: "", uncertain: [], cadence: "", cadenceUnit: undefined, movingDurationMinutes: "",
    durationSeconds: undefined, durationKind: undefined, caloriesBasis: undefined,
    restingCalories: "", activeCalories: "", totalCalories: "", powerWatts: "", exertionScore: "", exertionLabel: "",
  };
  const confidenceFor = (fused: Fused, resolved: boolean) => resolved ? 94 : fused.conflict ? 50 : fused.agreed ? Math.min(97, 85 + Math.round(fused.value.confidence / 10)) : Math.min(80, 50 + Math.round(fused.value.confidence * 0.3));
  const accept = (field: string, fused: Fused | undefined, resolved = false): boolean => {
    if (!fused) {
      fieldConfidence[field] = null; fieldSources[field] = "";
      return false;
    }
    fieldConfidence[field] = confidenceFor(fused, resolved);
    fieldSources[field] = "layout: " + fused.value.label + " → " + fused.value.text + " (" + fused.value.relation + ")";
    const singleRead = !fused.agreed && !resolved && reads.length > 1;
    if ((fused.conflict && !resolved) || (singleRead && (EXP_CRITICAL.has(field) || fused.value.confidence < 70))) uncertain.add(field);
    if (fused.conflict && !resolved) warnings.push("OCR reads of the same label disagreed; the most confident value is shown for review.");
    return true;
  };

  if (accept("distance", distanceFused, distanceResolved) && distanceFused) {
    draft.distance = roundKm(toKm(distanceFused.value));
    if (distanceFused.value.unitUnknown && !distanceResolved) {
      uncertain.add("distance");
      warnings.push("The distance unit was not clearly readable; kilometres were assumed. Verify the distance.");
    }
  }
  if (accept("duration", durationFused, durationResolved) && durationFused && durationSeconds) {
    draft.durationSeconds = durationSeconds;
    draft.duration = String(Math.round(durationSeconds / 60));
    draft.durationKind = (durationKey?.split(":")[1] || "unknown") as NonNullable<ScreenshotDraft["durationKind"]>;
    fieldConfidence.durationSeconds = fieldConfidence.duration; fieldSources.durationSeconds = fieldSources.duration;
    fieldConfidence.durationKind = fieldConfidence.duration; fieldSources.durationKind = fieldSources.duration;
    if (durationFused.value.clockParts?.length === 2 && !durationResolved) uncertain.add("duration");
  }
  const moving = fuse("duration:moving");
  if (moving) draft.movingDurationMinutes = String(Math.round(moving.value.value / 60));
  if (accept("pace", paceFused, paceResolved) && paceFused) {
    draft.pace = formatPace(paceFused.value.value, paceFused.value.unit || "");
    if (!paceFused.value.unit && paceResolved && distanceFused && distanceFused.value.unit !== "mi") {
      // The arithmetic check evaluated the unit-less pace per kilometre and it fits.
      draft.pace = formatPace(paceFused.value.value, "km");
    } else if (!paceFused.value.unit) {
      uncertain.add("pace");
      warnings.push("Pace unit is missing; select min/km or min/mi before saving.");
    }
  }
  const heartRate = fuse("heartRate");
  if (accept("heartRate", heartRate) && heartRate) draft.heartRate = String(heartRate.value.value);
  const resting = fuse("calories:resting");
  if (accept("restingCalories", resting) && resting) draft.restingCalories = String(resting.value.value);
  const active = fuse("calories:active"), total = fuse("calories:total"), generic = fuse("calories:unspecified");
  if (accept("activeCalories", active) && active) draft.activeCalories = String(active.value.value);
  if (accept("totalCalories", total) && total) draft.totalCalories = String(total.value.value);
  if (draft.activeCalories && draft.totalCalories && Number(draft.totalCalories) < Number(draft.activeCalories)) {
    // Total energy includes active energy: one of the two was misread. The total is left blank, the other needs review.
    draft.totalCalories = ""; fieldConfidence.totalCalories = null;
    for (const field of ["activeCalories", "totalCalories", "calories"]) uncertain.add(field);
    warnings.push("A metric label was found but its value could not be read reliably; enter it manually.");
  }
  const primaryCalories = active || total || generic;
  if (accept("calories", primaryCalories) && primaryCalories) {
    draft.calories = String(primaryCalories.value.value);
    // A basis is recorded only when exactly one kind is shown; with both
    // active and total present, the explicit fields carry the distinction.
    // Visible labels matter, not only readable values: with both explicit
    // labels on screen a single read value must not imply a basis, and a
    // generic calorie value is "unspecified" only when no explicit active or
    // total label is visible.
    const activeLabel = labelled.has("calories:active"), totalLabel = labelled.has("calories:total");
    draft.caloriesBasis = (active || activeLabel) && (total || totalLabel) ? undefined
      : active ? "active" : total ? "total" : activeLabel || totalLabel ? undefined : "unspecified";
  }
  const elevation = fuse("elevation");
  if (elevation && !elevation.value.unit) {
    // No readable m/ft unit: the number is not assumed to be metres.
    fieldConfidence.elevation = null; fieldSources.elevation = "layout: elevation unit unreadable (" + elevation.value.text + ")";
    uncertain.add("elevation");
    warnings.push("The elevation unit was not readable; elevation was left blank. Enter it in metres if needed.");
  } else if (accept("elevation", elevation) && elevation) {
    draft.elevation = String(elevation.value.value);
    if (elevation.value.unitUnknown) {
      uncertain.add("elevation");
      warnings.push("The elevation unit was only partly readable; verify the elevation in metres.");
    }
  }
  const cadence = fuse("cadence");
  if (accept("cadence", cadence) && cadence) {
    draft.cadence = String(cadence.value.value);
    draft.cadenceUnit = cadence.value.unit === "strides/min" ? "strides/min" : "steps/min";
  }
  const power = fuse("power");
  if (accept("powerWatts", power) && power) draft.powerWatts = String(power.value.value);
  const exertion = fuse("exertion");
  if (accept("exertion", exertion) && exertion) {
    draft.exertionScore = String(exertion.value.value);
    const word = canonicalExertionWord(exertion.value.exertionWord
      ?? candidates.get("exertion")?.map((item) => item.value.exertionWord).find(Boolean));
    if (word.label && word.range && exertion.value.value >= word.range[0] && exertion.value.value <= word.range[1]) draft.exertionLabel = word.label;
    else if (word.label) uncertain.add("exertion");
  }
  const steps = fuse("steps");
  if (accept("steps", steps) && steps) draft.steps = String(steps.value.value);

  // Text fallback: only for metrics whose label the layout engine never saw
  // (e.g. inline text without card geometry). Such values stay uncertain.
  const text = header.draft;
  const fallback: [keyof ScreenshotDraft, string][] = [["distance", "distance"], ["heartRate", "heartRate"], ["elevation", "elevation"], ["steps", "steps"], ["pace", "pace"]];
  for (const [field, layoutField] of fallback) {
    if (draft[field] || labelled.has(layoutField) || !text[field] || !header.fieldSources[field as string]) continue;
    (draft as Record<string, unknown>)[field] = text[field];
    fieldConfidence[field as string] = Math.min(60, header.fieldConfidence[field as string] ?? 60);
    fieldSources[field as string] = "text fallback: " + header.fieldSources[field as string];
    uncertain.add(field as string);
  }
  if (!draft.durationSeconds && !labelled.has("duration") && text.durationSeconds && header.fieldSources.duration) {
    draft.duration = text.duration; draft.durationSeconds = text.durationSeconds; draft.durationKind = text.durationKind;
    if (text.movingDurationMinutes) draft.movingDurationMinutes = text.movingDurationMinutes;
    fieldConfidence.duration = Math.min(60, header.fieldConfidence.duration ?? 60);
    fieldSources.duration = "text fallback: " + header.fieldSources.duration;
    uncertain.add("duration");
  }
  for (const field of ["distance", "duration", "heartRate", "calories", "elevation", "cadence", "power", "exertion", "steps", "pace"]) {
    if (labelled.has(field) && !(field === "power" ? draft.powerWatts : field === "exertion" ? draft.exertionScore : draft[field as keyof ScreenshotDraft])) {
      warnings.push("A metric label was found but its value could not be read reliably; enter it manually.");
      break;
    }
  }
  if (!draft.date) warnings.push("Activity date was not reliably recognized; enter it manually.");
  if (!draft.time) warnings.push("Start time was not reliably recognized; enter it manually.");
  if (!draft.duration) { warnings.push("Duration was not reliably recognized; enter it manually."); uncertain.add("duration"); }
  if (!draft.distance && ["Running", "Cycling", "Swimming"].includes(draft.type)) { warnings.push("Distance was not reliably recognized; enter it manually."); uncertain.add("distance"); }
  // Strict arithmetic check of the final values (display rounding only). The
  // broader legacy tolerance below cannot detect a single misread digit such
  // as 12.374 km instead of 12.34 km at a whole-second pace.
  if (distanceFused && paceFused && draft.durationSeconds && draft.durationKind !== "elapsed"
    && !paceConsistent(toKm(distanceFused.value), draft.durationSeconds, paceFused.value, distanceFused.value.value)) {
    for (const field of ["distance", "duration", "pace"]) uncertain.add(field);
    warnings.push("Distance, duration and pace disagree beyond rounding tolerance; verify these fields before saving.");
  }
  if (resolvedNotes.length) warnings.push("Different OCR reads were reconciled because only one combination of distance, duration and pace is arithmetically consistent.");

  draft.notes = [
    draft.durationSeconds !== undefined ? `Duration ${Math.floor(draft.durationSeconds / 3600)}:${String(Math.floor(draft.durationSeconds / 60) % 60).padStart(2, "0")}:${String(draft.durationSeconds % 60).padStart(2, "0")} (${draft.durationKind})` : "",
    draft.endTime ? `End time ${draft.endTime}` : "",
    draft.trainingType ? `Workout category ${draft.trainingType} (not activity type)` : "",
    draft.elevation ? `Elevation gain ${draft.elevation} m` : "",
    draft.cadence ? `Cadence ${draft.cadence} ${draft.cadenceUnit}; cadence is not step count` : "",
    draft.powerWatts ? `Average power ${draft.powerWatts} W` : "",
    draft.activeCalories ? `Active calories ${draft.activeCalories} kcal` : "",
    draft.totalCalories ? `Total calories ${draft.totalCalories} kcal` : "",
    draft.exertionScore ? `App exertion rating ${draft.exertionScore}${draft.exertionLabel ? ` (${draft.exertionLabel})` : ""}; not PEKI feedback` : "",
  ].filter(Boolean).join(" · ");
  draft.uncertain = [...uncertain];
  const report = validateMetricConsistency({
    draft, fieldConfidence, fieldSources, warnings: [...new Set(warnings)],
    languageEstimate: header.languageEstimate,
  });
  // Only accept an explicit labelled value with unit. Ignore conflicts.
  for (const [key, pattern] of [
    ["speedKmh", /^(?:average speed|avg\.? speed|durchschnittsgeschwindigkeit|ø geschwindigkeit)\s*:?\s*(\d{1,3}(?:[.,]\d+)?)\s*km\/h$/i],
    ["maxHeartRate", /^(?:max(?:imum)?\.? heart rate|maximalpuls|max(?:imale)?\.? herzfrequenz)\s*:?\s*(\d{2,3})\s*(?:bpm|s\/min)$/i],
  ] as const) {
    const matches = new Set(rowsText.split(/\r?\n/).map(row => pattern.exec(row.trim())?.[1]).filter(Boolean));
    if (matches.size === 1) {
      report.draft[key] = [...matches][0];
      report.draft.uncertain.push(key);
    }
  }
  const maxima = new Set(readings.flatMap((reading) => reading.maxHeartRate ?? []));
  if (!report.draft.maxHeartRate && maxima.size === 1) {
    report.draft.maxHeartRate = String([...maxima][0]);
    report.draft.uncertain.push("maxHeartRate");
  }
  return { report, rowsText };
}

/* ------------------------------------------------------------------------
 * Browser OCR
 * --------------------------------------------------------------------- */

export type OcrPassDimensions = ImageDimensions & { scale: number };
/**
 * Scales a screenshot to a target width. Phone UIs scale text with screen
 * width, so a fixed target width normalizes glyph size across devices and
 * screenshot compressions. Total pixels stay bounded for mobile memory.
 */
export function calculateOcrPassDimensions(width: number, height: number, targetWidth: number): OcrPassDimensions {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error("The screenshot has invalid image dimensions.");
  }
  const maxPixels = 4_000_000;
  let scale = Math.min(2, Math.max(0.25, targetWidth / width));
  if (width * height * scale * scale > maxPixels) scale = Math.sqrt(maxPixels / (width * height));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)), scale };
}

async function decodeScreenshot(image: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      // Explicitly honor EXIF orientation so portrait phone images stay upright.
      return await createImageBitmap(image, { imageOrientation: "from-image" });
    } catch {
      try { return await createImageBitmap(image); } catch { /* use the browser image decoder below */ }
    }
  }
  const url = URL.createObjectURL(image);
  try {
    const element = new Image();
    element.src = url;
    await element.decode();
    return element;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Renders one OCR pass. "ink" maps every pixel to its distance from the
 * background: on dark backgrounds the brightest channel (coloured text stays
 * visible) is inverted; on light backgrounds the darkest channel is used.
 * The result is always dark text on a light background.
 */
function renderPass(source: ImageBitmap | HTMLImageElement, dimensions: OcrPassDimensions, mode: "color" | "ink"): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext("2d", { willReadFrequently: mode === "ink" });
  if (!context) throw new Error("Canvas image processing is unavailable.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (mode === "ink") {
    const image = context.getImageData(0, 0, canvas.width, canvas.height), pixels = image.data;
    let luminance = 0;
    for (let index = 0; index < pixels.length; index += 16) luminance += 0.299 * pixels[index] + 0.587 * pixels[index + 1] + 0.114 * pixels[index + 2];
    const dark = luminance / (pixels.length / 16) < 128;
    for (let index = 0; index < pixels.length; index += 4) {
      const value = dark ? 255 - Math.max(pixels[index], pixels[index + 1], pixels[index + 2]) : Math.min(pixels[index], pixels[index + 1], pixels[index + 2]);
      pixels[index] = pixels[index + 1] = pixels[index + 2] = value;
      pixels[index + 3] = 255;
    }
    context.putImageData(image, 0, 0);
  }
  return canvas;
}

function wordsFromResult(result: OcrResult, scale: number): OcrLayoutWord[] {
  const toSource = (box: OcrBox): OcrBox => ({ x0: box.x0 / scale, y0: box.y0 / scale, x1: box.x1 / scale, y1: box.y1 / scale });
  const words: OcrLayoutWord[] = [];
  for (const block of result.data.blocks || []) for (const paragraph of block.paragraphs) for (const line of paragraph.lines) for (const word of line.words) {
    words.push({
      text: word.text, confidence: word.confidence, bbox: toSource(word.bbox),
      symbols: word.symbols?.map((symbol) => ({ text: symbol.text, confidence: symbol.confidence, bbox: toSource(symbol.bbox) })),
    });
  }
  return words;
}

const OCR_PASSES = [
  { mode: "color" as const, targetWidth: 1000, label: "colour-preserving read" },
  { mode: "ink" as const, targetWidth: 720, label: "background-normalized ink read" },
];

/** Versioned, immutable CDN assets (cached by the browser, the PWA service worker and Tesseract's IndexedDB). */
export const OCR_ASSETS = {
  library: "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js",
  worker: "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js",
  core: "https://cdn.jsdelivr.net/npm/tesseract.js-core@v6.0.0",
};
/** Generous limits: the first download is ~4 MB language data plus ~4 MB engine on a phone connection. */
export const OCR_TIMEOUTS = { library: 45_000, engine: 120_000, parameters: 30_000, pass: 90_000, terminate: 5_000 };
/** Decoded images above this are refused before any canvas is allocated (phone screenshots are < 6 MP). */
export const MAX_DECODED_PIXELS = 40_000_000;

export const OCR_ERRORS = {
  offline: "The OCR engine could not be downloaded. Check your connection and retry, or enter the details manually.",
  timeout: "Loading the OCR engine took too long. Check your connection and retry, or enter the details manually.",
  passTimeout: "Reading the screenshot took too long on this device. Retry, or enter the details manually.",
  cancelled: "OCR was cancelled.",
  tooLarge: "This image has too many pixels for on-device OCR. Choose a normal phone screenshot.",
};

export class OcrCancelledError extends Error {
  constructor() { super(OCR_ERRORS.cancelled); this.name = "OcrCancelledError"; }
}

/** Rejects after `ms` or on abort; `onGiveUp` releases whatever the pending step holds. */
export function withOcrTimeout<T>(promise: Promise<T>, ms: number, message: string, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) { reject(new OcrCancelledError()); return; }
    const timer = setTimeout(() => { cleanup(); reject(new Error(message)); }, ms);
    const onAbort = () => { cleanup(); reject(new OcrCancelledError()); };
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener("abort", onAbort); };
    signal?.addEventListener("abort", onAbort, { once: true });
    promise.then((value) => { cleanup(); resolve(value); }, (error) => { cleanup(); reject(error); });
  });
}

/**
 * Reads the pixel size from the file header (PNG IHDR, JPEG SOFn, WebP VP8/VP8L/VP8X)
 * without decoding the image. Returns null when the header is not recognised;
 * the decoded size is then still checked before any canvas is allocated.
 */
export function readImageHeaderDimensions(bytes: Uint8Array): ImageDimensions | null {
  const u16be = (i: number) => (bytes[i] << 8) | bytes[i + 1];
  const u32be = (i: number) => ((bytes[i] << 24) >>> 0) + (bytes[i + 1] << 16) + (bytes[i + 2] << 8) + bytes[i + 3];
  const u24le = (i: number) => bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16);
  const ascii = (i: number, n: number) => String.fromCharCode(...bytes.subarray(i, i + n));
  if (bytes.length >= 24 && bytes[0] === 0x89 && ascii(1, 3) === "PNG" && ascii(12, 4) === "IHDR") {
    return { width: u32be(16), height: u32be(20) };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i += 1; continue; }
      const marker = bytes[i + 1];
      if (marker === 0xff) { i += 1; continue; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const length = u16be(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { width: u16be(i + 7), height: u16be(i + 5) };
      }
      if (marker === 0xda || length < 2) return null;
      i += 2 + length;
    }
    return null;
  }
  if (bytes.length >= 30 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8X") return { width: u24le(24) + 1, height: u24le(27) + 1 };
    if (chunk === "VP8L") {
      const b = (k: number) => bytes[21 + k];
      return { width: 1 + (((b(1) & 0x3f) << 8) | b(0)), height: 1 + (((b(3) & 0x0f) << 10) | (b(2) << 2) | ((b(1) & 0xc0) >> 6)) };
    }
    if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return { width: (bytes[26] | (bytes[27] << 8)) & 0x3fff, height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
    }
  }
  return null;
}

async function headerDimensions(image: Blob): Promise<ImageDimensions | null> {
  try {
    const head = image.slice(0, 256 * 1024);
    const buffer = typeof head.arrayBuffer === "function" ? await head.arrayBuffer() : await new Response(head).arrayBuffer();
    return readImageHeaderDimensions(new Uint8Array(buffer));
  } catch {
    return null;
  }
}

type ModuleImporter = (url: string) => Promise<unknown>;
let tesseractModule: Promise<TesseractApi> | null = null;
let libraryAttempt = 0;
/**
 * Loads the OCR library once per page. A failed or timed-out load is not
 * remembered: the next attempt retries with a fresh URL, because some
 * browsers cache a failed module import for the original URL.
 */
export function loadTesseractApi(importer: ModuleImporter, signal?: AbortSignal, timeoutMs = OCR_TIMEOUTS.library): Promise<TesseractApi> {
  if (!tesseractModule) {
    const url = libraryAttempt === 0 ? OCR_ASSETS.library : OCR_ASSETS.library + "?retry=" + libraryAttempt;
    libraryAttempt += 1;
    tesseractModule = importer(url).then(resolveTesseractApi);
    tesseractModule.catch(() => { tesseractModule = null; });
  }
  const pending = tesseractModule;
  return withOcrTimeout(pending, timeoutMs, OCR_ERRORS.timeout, signal).catch((error: unknown) => {
    if (!(error instanceof OcrCancelledError) && tesseractModule === pending) tesseractModule = null;
    if (error instanceof OcrCancelledError || (error instanceof Error && error.message === OCR_ERRORS.timeout)) throw error;
    throw new Error(OCR_ERRORS.offline);
  });
}
/** Test hook: forget the cached library promise. */
export function resetTesseractApiForTests(): void { tesseractModule = null; libraryAttempt = 0; }

const defaultImporter: ModuleImporter = new Function("url", "return import(url)") as ModuleImporter;

export async function recognizeScreenshot(image: File, onProgress: (status: string, progress: number, diagnostics?: ScreenshotOcrDiagnostics) => void, options: { signal?: AbortSignal; importer?: ModuleImporter } = {}): Promise<{
  draft: ScreenshotDraft; confidence: number; rawText: string; languages: string; report: ScreenshotParseReport; diagnostics: ScreenshotOcrDiagnostics;
}> {
  const { signal } = options;
  const checkCancelled = () => { if (signal?.aborted) throw new OcrCancelledError(); };
  onProgress("Preparing screenshot", 0);
  // Refuse oversized images from the file header, before the browser decodes them.
  const declared = await headerDimensions(image);
  if (declared && declared.width * declared.height > MAX_DECODED_PIXELS) throw new Error(OCR_ERRORS.tooLarge);
  checkCancelled();
  let decoded: ImageBitmap | HTMLImageElement | null = await decodeScreenshot(image);
  const releaseDecoded = () => {
    if (decoded && "close" in decoded && typeof decoded.close === "function") decoded.close();
    decoded = null;
  };
  let canvas: HTMLCanvasElement | null = null;
  const releaseCanvas = () => { if (canvas) { canvas.width = 0; canvas.height = 0; canvas = null; } };
  let worker: TesseractWorker | null = null;
  let workerAbandoned = false;
  try {
    checkCancelled();
    const sourceDimensions = { width: decoded.width, height: decoded.height };
    if (sourceDimensions.width * sourceDimensions.height > MAX_DECODED_PIXELS) throw new Error(OCR_ERRORS.tooLarge);
    const passes = OCR_PASSES.map((pass) => ({ ...pass, dimensions: calculateOcrPassDimensions(sourceDimensions.width, sourceDimensions.height, pass.targetWidth) }));
    const diagnostics: ScreenshotOcrDiagnostics = {
      sourceDimensions,
      processedDimensions: { width: passes[0].dimensions.width, height: passes[0].dimensions.height },
      preprocessing: "EXIF-aware decode; " + passes.map((pass) => `${pass.label} at ${pass.dimensions.width}px width`).join(" + ")
        + " (rendered one at a time); sparse-text segmentation with word and glyph boxes; geometric label/value pairing; cross-read arithmetic check",
      ocrTileDimensions: passes.map((pass) => ({ width: pass.dimensions.width, height: pass.dimensions.height })),
    };
    onProgress("Loading OCR engine", 0, diagnostics);
    const tesseract = await loadTesseractApi(options.importer ?? defaultImporter, signal);
    checkCancelled();
    onProgress("Starting OCR worker", 0, diagnostics);
    let passIndex = 0;
    // LSTM-only (OEM 1) uses the compact best_int models (eng ~2.9 MB, deu
    // ~1.3 MB, cached by the browser) served from the same CDN as the library.
    const workerPromise = tesseract.createWorker(["eng", "deu"], 1, {
      workerPath: OCR_ASSETS.worker,
      corePath: OCR_ASSETS.core,
      logger: (event: { status?: string; progress?: number }) => {
        const recognizing = /recogniz/i.test(event.status || "");
        onProgress(recognizing ? `Recognizing screenshot (${passIndex + 1}/${passes.length})` : event.status || "Reading text",
          recognizing ? (passIndex + (event.progress || 0)) / passes.length : event.progress || 0);
      },
    });
    // A worker that finishes loading after a timeout or cancel is terminated.
    workerPromise.then((late) => { if (workerAbandoned) void late.terminate().catch(() => undefined); }, () => undefined);
    worker = await withOcrTimeout(workerPromise, OCR_TIMEOUTS.engine, OCR_ERRORS.timeout, signal).catch((error: unknown) => {
      workerAbandoned = true;
      if (error instanceof OcrCancelledError || (error instanceof Error && error.message === OCR_ERRORS.timeout)) throw error;
      throw new Error(OCR_ERRORS.offline);
    });
    await withOcrTimeout(worker.setParameters({ tessedit_pageseg_mode: 11 }), OCR_TIMEOUTS.parameters, OCR_ERRORS.passTimeout, signal);
    const reads: OcrRead[] = [];
    let confidence = 0;
    // Passes run strictly one after another and only one canvas exists at a
    // time: peak memory is the decoded image plus a single pass buffer.
    for (passIndex = 0; passIndex < passes.length; passIndex += 1) {
      checkCancelled();
      canvas = renderPass(decoded, passes[passIndex].dimensions, passes[passIndex].mode);
      if (passIndex === passes.length - 1) releaseDecoded();
      const result = await withOcrTimeout(worker.recognize(canvas, {}, { text: true, blocks: true }), OCR_TIMEOUTS.pass, OCR_ERRORS.passTimeout, signal);
      releaseCanvas();
      reads.push({ words: wordsFromResult(result, passes[passIndex].dimensions.scale), confidence: result.data.confidence || 0 });
      confidence += (result.data.confidence || 0) / passes.length;
    }
    onProgress("Matching labels and values", 1, diagnostics);
    const { report, rowsText } = buildScreenshotReport(reads);
    return { draft: report.draft, confidence, rawText: rowsText, languages: "English (eng) + German (deu)", report, diagnostics };
  } finally {
    workerAbandoned = true;
    // tesseract.js terminates the Web Worker directly; the limit only guards a
    // misbehaving engine so the UI is never held by cleanup.
    if (worker) await withOcrTimeout(worker.terminate(), OCR_TIMEOUTS.terminate, "terminate timeout").catch(() => undefined);
    releaseCanvas();
    releaseDecoded();
  }
}

export async function fingerprintScreenshot(file: File, _userId?: string, _canonical?: string): Promise<string> {
  // File identity only. The independent verifier must recompute this digest.
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

