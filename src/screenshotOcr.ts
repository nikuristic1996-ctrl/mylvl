import { detectScreenshotApp } from "./screenshotOcrProfiles.ts";

export type ScreenshotDraft = {
  type: "Walking" | "Running" | "Strength" | "Bodyweight" | "Yoga" | "Pilates" | "Cycling" | "Swimming" | "Other";
  date: string; time: string; duration: string; distance: string; pace: string;
  heartRate: string; calories: string; elevation: string; steps: string;
  sourceApp: string; notes: string; uncertain: string[];
  cadence?: string; cadenceUnit?: "steps/min" | "strides/min"; movingDurationMinutes?: string;
  durationSeconds?: number; durationKind?: "training" | "moving" | "elapsed" | "total" | "unknown";
  endTime?: string; trainingType?: string; caloriesBasis?: "active" | "total" | "unspecified";
  activeCalories?: string; totalCalories?: string; powerWatts?: string;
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
  calories: /\b(?:active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|total\s+calories|gesamtkilokalorien|calories|kcal|kalorien|energie|gesamtkalorien|gesamtenergie)\b/i,
  elevation: /\b(?:elevation\s+gain|elevation|ascent|höhengewinn|höhenzunahme|höhenmeter|anstieg|hm)\b/i,
  steps: /\b(?:steps|schritte)\b/i,
  cadence: /\b(?:average\s+cadence|avg\.?\s*cadence|cadence|kadenz|step\s+rate|steps?\s*\/\s*min|spm|schrittfrequenz|trittfrequenz)\b/i,
  power: /\b(?:average\s+power|avg\.?\s*power|power|durchschnittsleistung|leistung)\b/i,
  exertion: /\b(?:anstrengung|exertion|effort)\b/i,
  date: /\b(?:activity\s+date|workout\s+date|trainingstag|aktivitätsdatum|datum|date)\b/i,
  time: /\b(?:start(?:ed)?(?:\s*time)?|startzeit|began|begin(?:n)?|time\s+of\s+day|uhrzeit)\b/i,
};

function normalizeScreenshotOcrLines(text: string) {
  const metricLabels = "(?:activity\\s+date|workout\\s+date|trainingstag|aktivitätsdatum|date|datum|start(?:ed)?(?:\\s*time)?|startzeit|began|begin(?:n)?|time\\s+of\\s+day|uhrzeit|total\\s+distance|distance|distanz|strecke|gesamtstrecke|trainingszeit|exercise\\s+time|workout\\s+time|verstrichene\\s+zeit|elapsed\\s+time|elapsed|total\\s+time|moving\\s+time|bewegungszeit|active\\s+time|duration|dauer|gesamtzeit|average\\s+pace|avg\\.?\\s*pace|durchschnitts?pace|durchschnitts?tempo|durchschn\\.?\\s*tempo|best\\s+pace|fastest\\s+pace|bestes\\s+tempo|pace|tempo|average\\s+heart\\s*rate|avg\\.?\\s*(?:heart\\s*rate|hr)|durchschnittliche?\\s*(?:herzfrequenz|puls)|durchschn\\.?\\s*(?:hf|hr|herzfrequenz|puls)|max(?:imum)?\\.?\\s*(?:heart\\s*rate|hr|herzfrequenz|puls)|höchst(?:e|er)?\\s*(?:herzfrequenz|puls)|herzfrequenz|heart\\s*rate|puls|active\\s+calories|activity\\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien|total\\s+calories|active\\u0001calories|activity\\u0001calories|total\\u0001calories|gesamtkilokalorien|calories|kalorien|energie|gesamtkalorien|gesamtenergie|elevation\\s+gain|elevation|ascent|höhengewinn|höhenzunahme|höhenmeter|anstieg|hm|steps|schritte|average\\s+cadence|avg\\.?\\s*cadence|step\\s+rate|cadence|kadenz|schrittfrequenz|trittfrequenz|average\\s+power|avg\\.?\\s*power|power|durchschnittsleistung|leistung|anstrengung|exertion|effort)";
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
  return /\b\d{1,2}\s*[./-]?\s*(?:jan(?:uar|uary)?|feb(?:ruar|ruary)?|märz|mär|mar(?:ch)?|apr(?:il)?|may|mai|jun(?:i|e)?|jul(?:i|y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|okt(?:ober)?|oct(?:ober)?|nov(?:ember)?|dez(?:ember)?|dec(?:ember)?)\.?\b/i.test(line)
    || /\b(?:date|datum)\s*[:·-]?\s*\d{1,2}[./]\d{1,2}\b/i.test(line);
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
    if (month) return safeDate(new Date().getFullYear(), month, day);
  }
  const germanNumeric = line.match(/\bdatum\s*[:·-]?\s*(\d{1,2})[./](\d{1,2})(?![./]\d{2,4})\b/i);
  if (germanNumeric) return safeDate(new Date().getFullYear(), Number(germanNumeric[2]), Number(germanNumeric[1]));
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
  const activeCaloriesLabel = /\b(?:active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien)\b/i;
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
    const bothCalorieBasisLabelsVisible = /(?:activecalories|activitycalories|aktivitäts?kilokalorien|aktivitäts?kalorien)/i.test(compactCalorieLabelText)
      && /(?:totalcalories|gesamtkilokalorien|gesamtkalorien)/i.test(compactCalorieLabelText);
    const hasAnyCalorieBasisLabelVisible = /(?:activecalories|activitycalories|aktivitäts?kilokalorien|aktivitäts?kalorien|totalcalories|gesamtkilokalorien|gesamtkalorien)/i.test(compactCalorieLabelText);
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
    if (match) setField("elevation", String(Number(match[1])));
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
  const type = /running|trail|^run$|lauf|jogging|treadmill/.test(typeText) ? "Running"
    : /walking|^walk$|gehen|spaziergang|hiking|wandern/.test(typeText) ? "Walking"
      : /cycling|bike|radfahren|fahrrad/.test(typeText) ? "Cycling"
        : /swimming|^swim$|schwimmen/.test(typeText) ? "Swimming"
          : /strength|krafttraining|weight/.test(typeText) ? "Strength"
            : /yoga/.test(typeText) ? "Yoga" : /pilates/.test(typeText) ? "Pilates"
              : /bodyweight|calisthenics|körpergewicht/.test(typeText) ? "Bodyweight" : "Other";
  fieldConfidence.type = type === "Other" ? null : 90;
  fieldSources.type = typeMatch?.[0] || "";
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
  if (currentYearApplied) warnings.push(`The screenshot date had no year; the current year (${new Date().getFullYear()}) was applied. Verify the date.`);

  const timeCandidates = afterLabelCandidates(lines, labels.time, /^\s*(\d{1,2}:[0-5]\d\s*(?:am|pm)?)/i, (match) => parseTime(match[1]));
  const dateAndStartTime = clean.match(/\b\d{1,2}\s*[./]?\s*(?:jan(?:uar|uary)?|feb(?:ruar|uary)?|märz|mär|mar(?:ch)?|apr(?:il)?|may|mai|jun(?:i|e)?|jul(?:i|y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|okt(?:ober)?|oct(?:ober)?|nov(?:ember)?|dez(?:ember)?|dec(?:ember)?)\.?\s*(?:20\d{2}\s*)?(?:[@,·]|um)?\s*(\d{1,2}:[0-5]\d)\b/i);
  if (dateAndStartTime) timeCandidates.push({ value: parseTime(dateAndStartTime[1]) || "", source: dateAndStartTime[0], rank: 0 });
  const timePick = chooseCandidate(timeCandidates), time = timePick.value || "";
  fieldConfidence.time = timePick.confidence; fieldSources.time = timePick.source;
  if (timePick.ambiguous) warnings.push("Multiple possible start times were found; start time was left blank.");
  const dateLineForRange = datePick.source || "";
  const timeRange = dateLineForRange.match(/\b(\d{1,2}:[0-5]\d)\s*[–—-]\s*(\d{1,2}:[0-5]\d)\b/);
  const endTime = timeRange ? parseTime(timeRange[2]) || "" : "";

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
    (line) => /active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien/i.test(line) ? 0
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
    (line) => /active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien/i.test(line) ? 0
      : /total\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(line) ? 2 : 1);
  if (caloriesPick.value && caloriesPick.source) {
    // OCR can place the Garmin metric value and label on adjacent rows.
    calorieNumberCandidates.push({
      value: caloriesPick.value,
      source: caloriesPick.source,
      rank: /active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien/i.test(caloriesPick.source) ? 0
        : /total\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(caloriesPick.source) ? 2 : 1,
    });
  }
  const activeCalories = chooseCandidate(calorieNumberCandidates.filter((item) => /active\s+calories|activity\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien/i.test(item.source))).value || "";
  const totalCalories = chooseCandidate(calorieNumberCandidates.filter((item) => /total\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(item.source))).value || "";
  const hasActiveCalories = Boolean(activeCalories), hasTotalCalories = Boolean(totalCalories);
  const compactCalorieLabelText = text.replace(/[\s-]+/g, "").toLowerCase();
  const bothCalorieLabelsVisible = /(?:activecalories|activitycalories|aktivitäts?kilokalorien|aktivitäts?kalorien)/i.test(compactCalorieLabelText)
    && /(?:totalcalories|gesamtkilokalorien|gesamtkalorien)/i.test(compactCalorieLabelText);
  const hasAnyCalorieBasisLabelVisible = /(?:activecalories|activitycalories|aktivitäts?kilokalorien|aktivitäts?kalorien|totalcalories|gesamtkilokalorien|gesamtkalorien)/i.test(compactCalorieLabelText);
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
  fieldConfidence.activeCalories = activeCalories ? chooseCandidate(calorieNumberCandidates.filter((item) => /active\\\\s+calories|activity\\\\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien/i.test(item.source))).confidence : null;
  fieldSources.activeCalories = activeCalories ? chooseCandidate(calorieNumberCandidates.filter((item) => /active\\\\s+calories|activity\\\\s+calories|aktivitäts?kilokalorien|aktivitäts?kalorien/i.test(item.source))).source : "";
  fieldConfidence.totalCalories = totalCalories ? chooseCandidate(calorieNumberCandidates.filter((item) => /total\\\\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(item.source))).confidence : null;
  fieldSources.totalCalories = totalCalories ? chooseCandidate(calorieNumberCandidates.filter((item) => /total\\\\s+calories|gesamt(?:kilo)?kalorien|gesamtenergie/i.test(item.source))).source : "";
  fieldConfidence.trainingType = trainingType ? 78 : null;
  fieldSources.trainingType = trainingTypeLine || "";
  const movingCandidate = durationCandidates.filter((candidate) => /\b(?:moving\s+time|bewegungszeit|active\s+time)\b/i.test(candidate.source))
    .sort((a, b) => a.rank - b.rank)[0];
  const movingDurationMinutes = movingCandidate?.value || "";

  const uncertain = [
    ...(type === "Other" ? ["type"] : []), ...(!date || datePick.ambiguous || currentYearApplied ? ["date"] : []),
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
      durationSeconds, durationKind, endTime, trainingType, caloriesBasis, activeCalories, totalCalories, powerWatts, exertionScore, exertionLabel },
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

type OcrResult = { data: { text: string; confidence?: number; words?: OcrWordBox[] } };
type TesseractApi = {
  createWorker: (languages: string[], oem: number, options: Record<string, unknown>) => Promise<TesseractWorker>;
};
type TesseractWorker = {
  recognize: (image: File | HTMLCanvasElement) => Promise<OcrResult>;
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

export type OcrWordBox = { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } };

export function labelTargetedMetricText(field:string,anchorText:string,app:string,ocrText:string):string{
  const anchor=anchorText.toLocaleLowerCase();
  const label=field==="distance"?"Distance"
    :field==="duration"?(app==="Apple Fitness / Health"?"Exercise Time":"Duration")
      :field==="heartRate"?"Average Heart Rate"
        :field==="calories"?(/^(?:active|activity|aktivitäts?)/i.test(anchor)?"Active Calories":/^(?:total|gesamt)/i.test(anchor)?"Total Calories":"Calories")
          :field==="elevation"?"Elevation Gain"
            :field==="cadence"?"Cadence"
              :field==="power"?"Average Power"
                :field==="exertion"?"Effort":"";
  return label?label+" "+ocrText:ocrText;
}
export function groupOcrWordsIntoLines(words: OcrWordBox[]): string {
  const valid = words.filter((word) => word.text.trim()
    && [word.bbox.x0, word.bbox.y0, word.bbox.x1, word.bbox.y1].every(Number.isFinite)
    && word.bbox.x1 >= word.bbox.x0 && word.bbox.y1 >= word.bbox.y0);
  if (!valid.length) return "";
  const heights = valid.map((word) => Math.max(1, word.bbox.y1 - word.bbox.y0)).sort((a, b) => a - b);
  const rowTolerance = Math.max(2, heights[Math.floor(heights.length / 2)] * 0.62);
  type WordRow = { centerY: number; words: OcrWordBox[] };
  const rows: WordRow[] = [];
  for (const word of [...valid].sort((a, b) => (a.bbox.y0 + a.bbox.y1) - (b.bbox.y0 + b.bbox.y1) || a.bbox.x0 - b.bbox.x0)) {
    const centerY = (word.bbox.y0 + word.bbox.y1) / 2;
    let row = rows.reduce<{ item: WordRow | null; distance: number }>((best, item) => {
      const distance = Math.abs(item.centerY - centerY);
      return distance < best.distance ? { item, distance } : best;
    }, { item: null, distance: Number.POSITIVE_INFINITY }).item;
    if (!row || Math.abs(row.centerY - centerY) > rowTolerance) {
      row = { centerY, words: [] };
      rows.push(row);
    }
    row.words.push(word);
    row.centerY = row.words.reduce((sum, item) => sum + (item.bbox.y0 + item.bbox.y1) / 2, 0) / row.words.length;
  }
  return rows.sort((a, b) => a.centerY - b.centerY)
    .map((row) => row.words.sort((a, b) => a.bbox.x0 - b.bbox.x0).map((word) => word.text.trim()).join(" "))
    .join("\n");
}

type MetricCell = { text: string; x0: number; x1: number; rawX1?: number; y0: number; y1: number; centerX: number; centerY: number };
const metricValuePatterns: Partial<Record<keyof typeof labels, RegExp>> = {
  distance: /\b\d+(?:[.,]\d+)?\s*(?:km|kilometers?|kilometres?|mi|miles?|m)\b/i,
  duration: /\b\d{1,3}:[0-5]\d(?::[0-5]\d)?\b|\b\d+(?:[.,]\d+)?\s*(?:min|minutes?|m)(?:\s+\d+(?:[.,]\d+)?\s*(?:s|sec))?\b/i,
  pace: /\b\d{1,2}[:'′][0-5]\d[^\n]{0,12}(?:\/\s*(?:km|mi)|per\s+(?:km|mile))/i,
  heartRate: /^\s*\d{2,3}\s*(?:bpm|beats?\s*\/\s*min)?\s*$/i,
  calories: /\b\d{2,5}\s*(?:kcal|calories?|kalorien)\b/i,
  elevation: /\b\d{1,5}\s*(?:m|meters?|metres?|ft|feet)\b/i,
  cadence: /\b\d{2,3}\s*(?:(?:spm|steps?\s*\/\s*min|strides?\s*\/\s*min))?\b/i,
  power: /\b\d{1,4}\s*(?:w|watts)\b/i,
  exertion: /\b[1-9](?:\s*\/\s*10)?(?:\s+[\p{L}]+)?\b/iu,
};
const spatialMetricKeys: (keyof typeof labels)[] = ["distance","duration","pace","heartRate","calories","elevation","cadence","power","exertion"];

/** Builds conservative label/value pairs using both horizontal and vertical
 * relationships. Metric cards commonly put the value above the label; the
 * association therefore uses column overlap and distance, not reading order.
 */
function expandMergedOcrWordBoxes(words: OcrWordBox[]): OcrWordBox[] {
  return words.flatMap((word) => {
    const text = word.text.trim();
    const parts = text.split(/\s+/);
    if (parts.length < 2) return [word];
    const totalCharacters = [...text].length;
    const width = word.bbox.x1 - word.bbox.x0;
    if (totalCharacters <= 0 || width <= 0) return [word];
    let consumed = 0;
    return parts.map((part, index) => {
      const start = consumed / totalCharacters;
      consumed += [...part].length + (index < parts.length - 1 ? 1 : 0);
      const end = consumed / totalCharacters;
      return {
        text: part,
        bbox: {
          x0: word.bbox.x0 + width * start,
          y0: word.bbox.y0,
          x1: word.bbox.x0 + width * end,
          y1: word.bbox.y1,
        },
      };
    });
  });
}

export function groupOcrWordsIntoMetricLines(words: OcrWordBox[]): string {
  const valid = expandMergedOcrWordBoxes(words).filter((word) => word.text.trim()
    && [word.bbox.x0,word.bbox.y0,word.bbox.x1,word.bbox.y1].every(Number.isFinite)
    && word.bbox.x1 >= word.bbox.x0 && word.bbox.y1 >= word.bbox.y0);
  if (!valid.length) return "";
  const heights=valid.map((word)=>Math.max(1,word.bbox.y1-word.bbox.y0)).sort((a,b)=>a-b);
  const typicalHeight=heights[Math.floor(heights.length/2)];
  const tolerance=Math.max(2,typicalHeight*0.65);
  const rows:{words:OcrWordBox[];centerY:number}[]=[];
  for(const word of [...valid].sort((a,b)=>((a.bbox.y0+a.bbox.y1)-(b.bbox.y0+b.bbox.y1))||a.bbox.x0-b.bbox.x0)){
    const centerY=(word.bbox.y0+word.bbox.y1)/2;
    let row=rows.reduce<{row:(typeof rows)[number]|null;delta:number}>((best,item)=>{
      const delta=Math.abs(item.centerY-centerY);return delta<best.delta?{row:item,delta}:{row:best.row,delta:best.delta};
    },{row:null,delta:Number.POSITIVE_INFINITY}).row;
    if(!row||Math.abs(row.centerY-centerY)>tolerance){row={words:[],centerY};rows.push(row);}
    row.words.push(word);
    row.centerY=row.words.reduce((sum,item)=>sum+(item.bbox.y0+item.bbox.y1)/2,0)/row.words.length;
  }
  const cells:MetricCell[]=[];
  for(const row of rows){
    const sorted=[...row.words].sort((a,b)=>a.bbox.x0-b.bbox.x0);
    let current:OcrWordBox[]=[];
    const flush=()=>{
      if(!current.length)return;
      const x0=Math.min(...current.map((w)=>w.bbox.x0)),x1=Math.max(...current.map((w)=>w.bbox.x1));
      const y0=Math.min(...current.map((w)=>w.bbox.y0)),y1=Math.max(...current.map((w)=>w.bbox.y1));
      cells.push({text:current.map((w)=>w.text.trim()).join(" "),x0,x1,y0,y1,centerX:(x0+x1)/2,centerY:(y0+y1)/2});
      current=[];
    };
    for(const word of sorted){
      const previous=current.at(-1),gap=previous?word.bbox.x0-previous.bbox.x1:0;
      if(previous&&gap>Math.max(typicalHeight*1.5,(previous.bbox.y1-previous.bbox.y0)*1.25))flush();
      current.push(word);
    }
    flush();
  }

  // Join a number with a nearby unit only when they share a row and are close.
  const valueCells=[...cells];
  const sortedCells=[...cells].sort((a,b)=>a.centerY-b.centerY||a.x0-b.x0);
  for(let i=0;i<sortedCells.length;i++){
    const left=sortedCells[i];
    for(let j=i+1;j<sortedCells.length;j++){
      const right=sortedCells[j];
      if(Math.abs(right.centerY-left.centerY)>tolerance*1.5){
        if(right.centerY>left.centerY+tolerance*1.5)break;
        continue;
      }
      const gap=right.x0-left.x1;
      if(gap<0||gap>Math.max(typicalHeight*4,18))continue;
      // Do not merge two neighboring cells when each already forms a complete
      // metric value (for example "13.21 km" beside "158 bpm"). Pairing is
      // only useful when at least one side is an incomplete value/unit fragment.
      const leftComplete=spatialMetricKeys.some((key)=>metricValuePatterns[key]?.test(left.text));
      const rightComplete=spatialMetricKeys.some((key)=>metricValuePatterns[key]?.test(right.text));
      if(leftComplete&&rightComplete)continue;
      const x0=left.x0,x1=right.x1,y0=Math.min(left.y0,right.y0),y1=Math.max(left.y1,right.y1);
      valueCells.push({text:left.text+" "+right.text,x0,x1,y0,y1,centerX:(x0+x1)/2,centerY:(y0+y1)/2});
    }
  }

  const intervalGap=(a:MetricCell,b:MetricCell)=>Math.max(0,Math.max(a.x0-b.x1,b.x0-a.x1));
  // Build label boxes from individual OCR words, not broad row cells. Some
  // mobile cards place several labels close together; cell grouping can merge
  // "Distance Heart Rate" and then bind only the first field. Matching the
  // regex span back to its contributing words preserves each label's geometry.
  const discoveredLabels:Array<MetricCell&{field:typeof spatialMetricKeys[number];rowIndex:number}>=[];
  for(let rowIndex=0;rowIndex<rows.length;rowIndex++){
    const ordered=[...rows[rowIndex].words].sort((a,b)=>a.bbox.x0-b.bbox.x0);
    for(let start=0;start<ordered.length;start++){
      const pieces:{word:OcrWordBox;start:number;end:number}[]=[];
      let phrase="";
      for(let end=start;end<Math.min(ordered.length,start+6);end++){
        if(end>start){
          const gap=ordered[end].bbox.x0-ordered[end-1].bbox.x1;
          if(gap>Math.max(typicalHeight*3,20))break;
          phrase+=" ";
        }
        const word=ordered[end];
        const offset=phrase.length;
        const text=word.text.trim();
        phrase+=text;
        pieces.push({word,start:offset,end:phrase.length});
        for(const field of spatialMetricKeys){
          const match=labels[field].exec(phrase);
          if(!match||match.index===undefined)continue;
          const matchStart=match.index,matchEnd=matchStart+match[0].length;
          const contributing=pieces.filter((piece)=>piece.end>matchStart&&piece.start<matchEnd).map((piece)=>piece.word);
          if(!contributing.length)continue;
          const x0=Math.min(...contributing.map((item)=>item.bbox.x0)),rawX1=Math.max(...contributing.map((item)=>item.bbox.x1));
          const y0=Math.min(...contributing.map((item)=>item.bbox.y0)),y1=Math.max(...contributing.map((item)=>item.bbox.y1));
          const labelHeight=Math.max(1,y1-y0);
          const labelText=match[0].trim();
          // Some OCR engines return a phrase's metric label with a box spanning
          // neighboring columns. Bound only clearly over-wide boxes by a
          // text-length estimate anchored at the left edge of the recognized
          // label. This keeps a broad label from appearing equally aligned
          // with unrelated values in adjacent cards.
          const estimatedTextWidth=Math.max(labelHeight*2.5,[...labelText].length*labelHeight*0.72);
          const x1=rawX1-x0>estimatedTextWidth*1.6?Math.min(rawX1,x0+estimatedTextWidth):rawX1;
          discoveredLabels.push({field,rowIndex,text:match[0],x0,x1,rawX1,y0,y1,centerX:(x0+x1)/2,centerY:(y0+y1)/2});
        }
      }
    }
  }
  const labelCells=[...new Map(discoveredLabels.map((item)=>[`${item.field}:${item.rowIndex}:${item.x0}:${item.y0}:${item.x1}:${item.y1}`,item])).values()];
  const pairs:{y:number;x:number;text:string}[]=[];
  for(const labelCell of labelCells){
    const field=labelCell.field;
    const pattern=metricValuePatterns[field];
    if(!pattern)continue;
    const labelHeight=Math.max(1,labelCell.y1-labelCell.y0);
    const choices=valueCells.filter((cell)=>{
      if(cell===labelCell||Object.entries(labels).some(([name,rule])=>name!==field&&rule.test(cell.text)))return false;
      if(!pattern.test(cell.text))return false;
      const vertical=Math.abs(cell.centerY-labelCell.centerY);
      const rawLabelCell=labelCell.rawX1===undefined?labelCell:{...labelCell,x1:labelCell.rawX1,centerX:(labelCell.x0+labelCell.rawX1)/2};
      const horizontal=intervalGap(cell,rawLabelCell);
      const maxVertical=Math.max(typicalHeight*8,labelHeight*6);
      const rawLabelWidth=rawLabelCell.x1-rawLabelCell.x0;
      const maxHorizontal=Math.max(typicalHeight*4,Math.min(rawLabelWidth,cell.x1-cell.x0)*0.35);
      return vertical<=maxVertical&&horizontal<=maxHorizontal;
    });
    const score=(cell:MetricCell)=>{
      const vertical=Math.abs(cell.centerY-labelCell.centerY)/typicalHeight;
      const horizontal=intervalGap(cell,labelCell)/typicalHeight;
      // Compare the candidate center to the label's horizontal span. OCR can
      // return a broad box for a label that visually sits below one metric; a
      // center-to-center comparison then incorrectly penalizes the correct
      // value by half the card width. Values outside that span still receive
      // a horizontal penalty, and near-ties remain rejected below.
      const centerOffset=Math.max(0,labelCell.x0-cell.centerX,cell.centerX-labelCell.x1)/typicalHeight;
      const alignment=Math.abs(cell.centerX-labelCell.centerX)/typicalHeight;
      return vertical*0.8+horizontal*1.2+centerOffset*0.65+alignment*0.45;
    };
    choices.sort((a,b)=>score(a)-score(b));
    if(!choices.length)continue;
    // Keep the original, unbounded OCR geometry as an ambiguity check. A
    // text-length estimate may improve ranking for a clearly over-wide box,
    // but it must never turn two originally near-equal candidates into a
    // confident assignment.
    const rawLabelCell=labelCell.rawX1===undefined?labelCell:{...labelCell,x1:labelCell.rawX1,centerX:(labelCell.x0+labelCell.rawX1)/2};
    const rawScore=(cell:MetricCell)=>{
      const vertical=Math.abs(cell.centerY-rawLabelCell.centerY)/typicalHeight;
      const horizontal=intervalGap(cell,rawLabelCell)/typicalHeight;
      const centerOffset=Math.max(0,rawLabelCell.x0-cell.centerX,cell.centerX-rawLabelCell.x1)/typicalHeight;
      const alignment=Math.abs(cell.centerX-rawLabelCell.centerX)/typicalHeight;
      return vertical*0.8+horizontal*1.2+centerOffset*0.65+alignment*0.45;
    };
    const rawChoices=[...choices].sort((a,b)=>rawScore(a)-rawScore(b));
    if(rawChoices[1]&&rawScore(rawChoices[1])-rawScore(rawChoices[0])<0.55)continue;
    if(choices[1]&&score(choices[1])-score(choices[0])<0.55)continue;
    const chosen=choices[0];
    pairs.push({y:(chosen.centerY+labelCell.centerY)/2,x:labelCell.x0,text:labelCell.text+" "+chosen.text});
  }
  const unique=new Map(pairs.map((pair)=>[pair.text.toLocaleLowerCase(),pair]));
  return [...unique.values()].sort((a,b)=>a.y-b.y||a.x-b.x).map((pair)=>pair.text).join("\n");
}

function findWordAnchor(words: OcrWordBox[], pattern: RegExp): OcrWordBox | undefined {
  return words.find((word)=>pattern.test(word.text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase()));
}

async function recognizeRelativeRegion(worker:TesseractWorker, source:HTMLCanvasElement, bounds:{x0:number;y0:number;x1:number;y1:number}, modes:number[], characterWhitelist?:string):Promise<OcrResult[]>{
  const left=Math.max(0,Math.floor(bounds.x0)),top=Math.max(0,Math.floor(bounds.y0));
  const right=Math.min(source.width,Math.ceil(bounds.x1)),bottom=Math.min(source.height,Math.ceil(bounds.y1));
  const width=right-left,height=bottom-top;
  if(width<20||height<20)return [];
  const scale=Math.min(5,3200/Math.max(width,height),Math.sqrt(3_200_000/(width*height)));
  const canvas=document.createElement("canvas"),binary=document.createElement("canvas");
  canvas.width=binary.width=Math.max(1,Math.round(width*scale));
  canvas.height=binary.height=Math.max(1,Math.round(height*scale));
  try{
    const context=canvas.getContext("2d"),binaryContext=binary.getContext("2d");
    if(!context||!binaryContext)throw new Error("Targeted OCR region processing is unavailable.");
    context.imageSmoothingEnabled=true;context.imageSmoothingQuality="high";
    context.filter="grayscale(1) contrast(1.8) brightness(1.08)";
    context.drawImage(source,left,top,width,height,0,0,canvas.width,canvas.height);
    context.filter="none";
    const image=context.getImageData(0,0,canvas.width,canvas.height),pixels=image.data;
    let mean=0;for(let i=0;i<pixels.length;i+=4)mean+=pixels[i];
    const darkBackground=mean/(pixels.length/4)<127;
    // A thresholded companion pass can recover thin glyphs on dark or tinted
    // cards without inserting or repairing any characters in the OCR output.
    const histogram=new Uint32Array(256);
    for(let i=0;i<pixels.length;i+=4)histogram[pixels[i]]++;
    const total=pixels.length/4;
    let sum=0;for(let value=0;value<256;value++)sum+=value*histogram[value];
    let backgroundWeight=0,backgroundSum=0,bestVariance=-1,otsuThreshold=150;
    for(let value=0;value<256;value++){
      backgroundWeight+=histogram[value];
      if(!backgroundWeight)continue;
      const foregroundWeight=total-backgroundWeight;
      if(!foregroundWeight)break;
      backgroundSum+=value*histogram[value];
      const meanBackground=backgroundSum/backgroundWeight;
      const meanForeground=(sum-backgroundSum)/foregroundWeight;
      const variance=backgroundWeight*foregroundWeight*(meanBackground-meanForeground)**2;
      if(variance>bestVariance){bestVariance=variance;otsuThreshold=value;}
    }
    const threshold=Math.max(80,Math.min(220,otsuThreshold));
    for(let i=0;i<pixels.length;i+=4){
      const ink=darkBackground?pixels[i]>threshold:pixels[i]<=threshold;
      const value=ink?0:255;pixels[i]=pixels[i+1]=pixels[i+2]=value;pixels[i+3]=255;
    }
    binaryContext.putImageData(image,0,0);
    const results:OcrResult[]=[];
    for(const mode of modes){
      await worker.setParameters({tessedit_pageseg_mode:mode,tessedit_char_whitelist:""});
      results.push(await worker.recognize(canvas));
      if(mode===6||mode===7)results.push(await worker.recognize(binary));
    }
    if(characterWhitelist){
      // A numeric-only companion read can recover thin glyphs (such as a
      // dropped leading digit) without inserting or correcting characters.
      await worker.setParameters({tessedit_pageseg_mode:8,tessedit_char_whitelist:characterWhitelist});
      results.push(await worker.recognize(canvas));
      await worker.setParameters({tessedit_char_whitelist:""});
    }
    return results;
  }finally{canvas.width=canvas.height=binary.width=binary.height=0;}
}

type TargetedMetricRead={field:string;anchorText:string;result:OcrResult};
async function recognizeLabelAnchoredMetrics(worker:TesseractWorker,source:HTMLCanvasElement,words:OcrWordBox[],app:string,report:ScreenshotParseReport):Promise<TargetedMetricRead[]>{
  const regions:Promise<TargetedMetricRead[]>[]=[];
  const fields: {key:string; pattern:RegExp}[] = app==="Garmin"
    ? [{key:"distance",pattern:/^(?:distanz|distance|strecke)$/i}]
    : app==="Apple Fitness / Health"
      ? [
          ...(!report.draft.distance ? [{key:"distance",pattern:/^(?:distanz|distance|strecke)$/i}] : []),
          ...(!report.draft.durationSeconds ? [{key:"duration",pattern:/^(?:trainingszeit|exercise|time)$/i}] : []),
          ...(!report.draft.heartRate ? [{key:"heartRate",pattern:/^(?:hf|hr|herzfrequenz|heart|rate|puls)$/i}] : []),
          ...(!report.draft.activeCalories||!report.draft.totalCalories ? [
            {key:"calories",pattern:/^(?:aktivitats?(?:kilokalorien|kalorien)|active|activity|calories|kalorien|kcal)$/i},
            {key:"calories",pattern:/^(?:gesamtkilokalorien|gesamtkalorien|total|calories|kalorien|kcal)$/i},
          ] : []),
          ...(!report.draft.elevation ? [{key:"elevation",pattern:/^(?:hohenmeter|elevation|ascent)$/i}] : []),
          ...(!report.draft.powerWatts ? [{key:"power",pattern:/^(?:leistung|power)$/i}] : []),
          ...(!report.draft.exertionLabel ? [{key:"exertion",pattern:/^(?:anstrengung|effort)$/i}] : []),
        ]
      : [
          ...(!report.draft.distance ? [{key:"distance",pattern:/^(?:distanz|distance|strecke)$/i}] : []),
          ...(!report.draft.durationSeconds ? [{key:"duration",pattern:/^(?:zeit|duration|dauer|bewegungszeit|moving|elapsed)$/i}] : []),
          ...(!report.draft.heartRate ? [{key:"heartRate",pattern:/^(?:hf|hr|herzfrequenz|heart|rate|puls)$/i}] : []),
          ...(!report.draft.calories || /\b(?:bpm|heart|herzfrequenz)\b/i.test(report.fieldSources.calories||"") ? [{key:"calories",pattern:/^(?:kalorien|kcal|calories)$/i}] : []),
          ...(!report.draft.elevation ? [{key:"elevation",pattern:/^(?:hohengewinn|hohenzunahme|hohenmeter|elevation|ascent)$/i}] : []),
          ...(!report.draft.cadence ? [{key:"cadence",pattern:/^(?:schrittfrequenz|kadenz|cadence|spm)$/i}] : []),
        ];
  const seen=new Set<string>();
  for(const field of fields){
    const anchor=findWordAnchor(words,field.pattern);
    if(!anchor)continue;
    const h=Math.max(1,anchor.bbox.y1-anchor.bbox.y0);
    const key=field.key+":"+Math.round(anchor.bbox.x0/h)+":"+Math.round(anchor.bbox.y0/h);
    if(seen.has(key))continue;
    seen.add(key);
    const bounds={
      x0:anchor.bbox.x0-h*(app==="Garmin"&&field.key==="distance"?20:10),y0:anchor.bbox.y0-h*(app==="Garmin"&&field.key==="distance"?20:14),
      x1:anchor.bbox.x1+h*(app==="Garmin"&&field.key==="distance"?30:24),y1:anchor.bbox.y1+h*(app==="Garmin"&&field.key==="distance"?12:9),
    };
    regions.push(recognizeRelativeRegion(worker,source,bounds,app==="Garmin"&&field.key==="distance"?[6,7,11,13]:[6,11,13],app==="Garmin"&&field.key==="distance"?"0123456789.,kmKM":undefined)
      .then((results)=>results.map((result)=>({field:field.key,anchorText:anchor.text,result}))));
    if(regions.length>=8)break;
  }
  if(app==="Apple Fitness / Health"){
    const anchor=findWordAnchor(words,/^(?:trainingsdetails|workout|workout details)$/i);
    if(anchor&&fields.length>0){
      const h=Math.max(1,anchor.bbox.y1-anchor.bbox.y0);
      const effort=findWordAnchor(words,/^(?:anstrengung|effort)$/i);
      const end=effort?effort.bbox.y0-h*0.5:source.height;
      regions.push(recognizeRelativeRegion(worker,source,{
        x0:0,y0:Math.max(0,anchor.bbox.y1-h),
        x1:source.width,y1:Math.max(anchor.bbox.y1+1,end),
      },[6,11]).then((results)=>results.map((result)=>({field:"context",anchorText:anchor.text,result}))));
    }
  }
  return (await Promise.all(regions)).flat();
}

function mergeTargetedMetricParse(primary:ScreenshotParseReport,secondary:ScreenshotParseReport,field:string):ScreenshotParseReport{
  const allowed:Record<string,string[]>={distance:["distance"],duration:["duration","durationSeconds","durationKind","movingDurationMinutes"],heartRate:["heartRate"],calories:["calories","caloriesBasis","activeCalories","totalCalories"],elevation:["elevation"],cadence:["cadence","cadenceUnit"],power:["powerWatts"],exertion:["exertionScore","exertionLabel"]};
  const permitted=new Set(allowed[field]||[]);
  const draft={...secondary.draft};
  for(const name of ["distance","duration","durationSeconds","durationKind","movingDurationMinutes","heartRate","calories","caloriesBasis","activeCalories","totalCalories","elevation","cadence","cadenceUnit","powerWatts","exertionScore","exertionLabel"]){
    if(permitted.has(name))continue;
    (draft as Record<string,unknown>)[name]=typeof draft[name as keyof ScreenshotDraft]==="number"?undefined:"";
  }
  const fieldConfidence={...secondary.fieldConfidence},fieldSources={...secondary.fieldSources};
  for(const name of Object.keys(fieldConfidence))if(!permitted.has(name))fieldConfidence[name]=null;
  for(const name of Object.keys(fieldSources))if(!permitted.has(name))fieldSources[name]="";
  return mergeSpatialParse(primary,{...secondary,draft,fieldConfidence,fieldSources});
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

export function mergeSpatialParse(primary:ScreenshotParseReport,secondary:ScreenshotParseReport):ScreenshotParseReport{
  const draft={...primary.draft},fieldConfidence={...primary.fieldConfidence},fieldSources={...primary.fieldSources};
  const names=["distance","duration","pace","heartRate","calories","elevation","cadence","powerWatts","exertionScore","exertionLabel","activeCalories","totalCalories","movingDurationMinutes","durationSeconds","durationKind","cadenceUnit"] as const;
  const warnings=[...primary.warnings],uncertain=new Set(primary.draft.uncertain);
  for(const name of names){
    const next=secondary.draft[name] as string|number|undefined;
    const current=draft[name] as string|number|undefined;
    if(next===undefined||next==="")continue;
    const mismatch=current!==undefined&&current!==""&&String(current)!==String(next);
    let use=!current||current==="";
    if(mismatch&&name==="distance"){
      const p=distancePaceError(String(current),primary.draft.durationSeconds,primary.draft.pace);
      const s=distancePaceError(String(next),primary.draft.durationSeconds,primary.draft.pace);
      use=s<=20&&p-s>=15;
      if(use){warnings.push("Spatially paired distance conflicted with the full-image read; pace-duration consistency favored the spatial result. Verify before saving.");uncertain.add("distance");}
      else if(p>20&&s>20){draft.distance="";fieldConfidence.distance=null;fieldSources.distance="";uncertain.add("distance");warnings.push("Distance readings conflicted and neither matched the recognized pace and duration; enter distance manually.");}
    }else if(mismatch&&["duration","pace","heartRate","calories","elevation","cadence","powerWatts","activeCalories","totalCalories"].includes(name)){
      // An independently OCR-read value anchored to the matching label is the
      // stronger association when columns or stacked cards were flattened.
      use=(secondary.fieldConfidence[name]||0)>=80;
      if(use){uncertain.add(name);warnings.push("A spatial label/value read differed from the full-image read; verify the selected value.");}
    }
    if(use){
      (draft as Record<string,unknown>)[name]=next;
      fieldConfidence[name]=Math.max(96,secondary.fieldConfidence[name]||0);
      fieldSources[name]="spatial label/value association: "+(secondary.fieldSources[name]||"");
    }
  }
  draft.uncertain=[...uncertain];
  return validateMetricConsistency({...primary,draft,fieldConfidence,fieldSources,warnings:[...new Set(warnings)]});
}

export function calculatePreprocessDimensions(width: number, height: number): ImageDimensions {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error("The screenshot has invalid image dimensions.");
  }
  const maxEdge = Math.max(width, height), pixels = width * height;
  const maxDimension = 3000, maxPixels = 3_600_000;
  let scale = 1;
  if (maxEdge > maxDimension || pixels > maxPixels) {
    scale = Math.min(maxDimension / maxEdge, Math.sqrt(maxPixels / pixels));
  } else if (maxEdge < 1500) {
    scale = Math.min(1.6, 1600 / maxEdge, Math.sqrt(maxPixels / pixels));
  }
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export type OcrTileLayout = { top: number; sourceHeight: number; width: number; height: number };
export function calculateOcrTileLayout(width: number, height: number): OcrTileLayout[] {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error("The screenshot has invalid image dimensions.");
  }
  const tileHeight = 1080, overlap = 120, stride = tileHeight - overlap;
  const tiles: OcrTileLayout[] = [];
  for (let top = 0; top < height; top += stride) {
    const sourceHeight = Math.min(tileHeight, height - top);
    const scale = Math.min(1.5, 2000 / width, Math.sqrt(3_200_000 / (width * sourceHeight)));
    tiles.push({ top, sourceHeight, width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(sourceHeight * scale)) });
    if (top + sourceHeight >= height) break;
  }
  return tiles;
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

async function preprocessScreenshot(image: File): Promise<{
  canvas: HTMLCanvasElement;
  diagnostics: ScreenshotOcrDiagnostics;
}> {
  const decoded = await decodeScreenshot(image);
  try {
    const sourceDimensions = { width: decoded.width, height: decoded.height };
    const processedDimensions = calculatePreprocessDimensions(decoded.width, decoded.height);
    const canvas = document.createElement("canvas");
    canvas.width = processedDimensions.width;
    canvas.height = processedDimensions.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas image processing is unavailable.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(decoded, 0, 0, canvas.width, canvas.height);
    return { canvas, diagnostics: { sourceDimensions, processedDimensions, preprocessing: "EXIF-aware decode; bounded resize; color preserved", ocrTileDimensions: [] } };
  } finally {
    if ("close" in decoded && typeof decoded.close === "function") decoded.close();
  }
}

function createContrastScreenshot(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas contrast processing is unavailable.");
  context.filter = "grayscale(1) contrast(1.45) brightness(1.04)";
  context.drawImage(source, 0, 0);
  context.filter = "none";
  return canvas;
}

function needsContrastPass(result: OcrResult) {
  const text = result.data.text;
  const draft = parseActivityScreenshotDetailed(text).draft;
  const appleMetricsMissing = draft.sourceApp === "Apple Fitness / Health" && (!draft.heartRate || (!draft.activeCalories && !draft.totalCalories));
  return (result.data.confidence ?? 0) < 75 || !draft.distance || appleMetricsMissing
    || (/(?:steps|schritte)/i.test(text) && !draft.steps)
    || (/(?:\bdate\b|\bdatum\b)/i.test(text) && !draft.date);
}

function needsTilePass(result: OcrResult) {
  const text = result.data.text;
  const draft = parseActivityScreenshotDetailed(text).draft;
  const appleMetricsMissing = draft.sourceApp === "Apple Fitness / Health" && (!draft.heartRate || (!draft.activeCalories && !draft.totalCalories));
  return (result.data.confidence ?? 0) < 70 || !draft.distance || appleMetricsMissing
    || (/(?:steps|schritte)/i.test(text) && !draft.steps)
    || (/(?:\bdate\b|\bdatum\b)/i.test(text) && !draft.date);
}

function resultScore(result: OcrResult) {
  const draft = parseActivityScreenshotDetailed(result.data.text).draft;
  const populated = [draft.type !== "Other", draft.date, draft.time, draft.duration, draft.distance, draft.pace,
    draft.heartRate, draft.calories, draft.elevation, draft.cadence, draft.powerWatts].filter(Boolean).length;
  const critical = Number(Boolean(draft.date)) * 25 + Number(Boolean(draft.distance)) * 35
    + Number(Boolean(draft.duration)) * 30 + Number(Boolean(draft.heartRate)) * 10;
  const paceError = draft.distance && draft.durationSeconds && draft.pace
    ? distancePaceError(draft.distance, draft.durationSeconds, draft.pace) : Number.POSITIVE_INFINITY;
  const consistency = paceError <= 20 ? 42 : paceError > 60 ? -42 : 0;
  return (result.data.confidence || 0) * 0.2 + populated * 7 + critical + consistency;
}

async function recognizeVerticalTiles(worker: TesseractWorker, source: HTMLCanvasElement, diagnostics: ScreenshotOcrDiagnostics) {
  const layout = calculateOcrTileLayout(source.width, source.height);
  const texts: string[] = [];
  let confidence = 0;
  for (const tile of layout) {
    const canvas = document.createElement("canvas");
    canvas.width = tile.width;
    canvas.height = tile.height;
    try {
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas region processing is unavailable.");
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(source, 0, tile.top, source.width, tile.sourceHeight, 0, 0, tile.width, tile.height);
      // Fitness screenshots are sparse layouts: try sparse-text segmentation first,
      // then compare the block mode when the first pass missed critical fields.
      await worker.setParameters({ tessedit_pageseg_mode: 11 });
      const sparse = await worker.recognize(canvas);
      let selected = sparse;
      const sparseDraft = parseActivityScreenshotDetailed(sparse.data.text).draft;
      if (!sparseDraft.distance || !sparseDraft.duration || !sparseDraft.heartRate || !sparseDraft.calories
        || (/(?:steps|schritte)/i.test(sparse.data.text) && !sparseDraft.steps)) {
        await worker.setParameters({ tessedit_pageseg_mode: 6 });
        const block = await worker.recognize(canvas);
        if (resultScore(block) > resultScore(sparse)) selected = block;
      }
      texts.push(selected.data.text);
      confidence += selected.data.confidence ?? 0;
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  return {
    result: { data: { text: texts.join("\n"), confidence: confidence / Math.max(1, layout.length) } } as OcrResult,
    diagnostics: {
      ...diagnostics,
      preprocessing: `${diagnostics.preprocessing}; high-resolution vertical OCR tiles compared with sparse-text and block segmentation (${layout.length} regions)`,
      ocrTileDimensions: layout.map(({ width, height }) => ({ width, height })),
    },
  };
}

export async function recognizeScreenshot(image: File, onProgress: (status: string, progress: number, diagnostics?: ScreenshotOcrDiagnostics) => void): Promise<{
  draft: ScreenshotDraft; confidence: number; rawText: string; languages: string; report: ScreenshotParseReport; diagnostics: ScreenshotOcrDiagnostics;
}> {
  onProgress("Preparing screenshot", 0);
  const prepared = await preprocessScreenshot(image);
  onProgress("Loading OCR engine", 0, prepared.diagnostics);
  const importModule = new Function("url", "return import(url)") as (url: string) => Promise<unknown>;
  const imported = await importModule("https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js");
  const tesseract = resolveTesseractApi(imported);
  onProgress("Starting OCR worker", 0, prepared.diagnostics);
  const worker = await tesseract.createWorker(["eng", "deu"], 1, {
    workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js",
    corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@v6.0.0",
    langPath: "https://tessdata.projectnaptha.com/4.0.0",
    logger: (event: { status?: string; progress?: number }) => onProgress(event.status || "Reading text", event.progress || 0),
  });
  let contrastCanvas: HTMLCanvasElement | null = null;
  let finalDiagnostics = prepared.diagnostics;
  try {
    onProgress("Recognizing screenshot", 0, prepared.diagnostics);
    await worker.setParameters({ tessedit_pageseg_mode: 6 });
    const first = await worker.recognize(prepared.canvas);
    let selected = first;
    if (needsContrastPass(first)) {
      finalDiagnostics = {
        ...prepared.diagnostics,
        preprocessing: prepared.diagnostics.preprocessing + "; grayscale/contrast comparison enabled",
      };
      onProgress("Checking contrast-assisted recognition", 0.5, finalDiagnostics);
      try {
        contrastCanvas = createContrastScreenshot(prepared.canvas);
        await worker.setParameters({ tessedit_pageseg_mode: 11 });
        const alternate = await worker.recognize(contrastCanvas);
        if (resultScore(alternate) > resultScore(first)) selected = alternate;
      } catch {
        finalDiagnostics = { ...finalDiagnostics, preprocessing: finalDiagnostics.preprocessing + "; comparison unavailable; color-preserved result retained" };
        onProgress("Using the color-preserved OCR result", 1, finalDiagnostics);
      }
    }
    if (needsTilePass(selected)) {
      const tileStartDiagnostics = {
        ...finalDiagnostics,
        preprocessing: finalDiagnostics.preprocessing + "; high-resolution OCR regions enabled for missing or low-confidence fields",
      };
      onProgress("Reading small text in high-resolution regions", 0.75, tileStartDiagnostics);
      try {
        const tiled = await recognizeVerticalTiles(worker, prepared.canvas, tileStartDiagnostics);
        if (resultScore(tiled.result) > resultScore(selected)) selected = tiled.result;
        finalDiagnostics = tiled.diagnostics;
      } catch {
        finalDiagnostics = {
          ...tileStartDiagnostics,
          preprocessing: tileStartDiagnostics.preprocessing + "; region OCR unavailable; best full-image result retained",
        };
      }
    }
    const lineText = groupOcrWordsIntoLines(selected.data.words || []);
    const lineResult = lineText ? { data: { ...selected.data, text: lineText } } : null;
    const selectedResult = lineResult && resultScore(lineResult) > resultScore(selected) ? lineResult : selected;
    let report = parseActivityScreenshotDetailed(selectedResult.data.text);
    const anchorWords = selectedResult.data.words?.length ? selectedResult.data.words : first.data.words || [];
    const metricText = groupOcrWordsIntoMetricLines(anchorWords);
    if (metricText) {
      const spatialReport = parseActivityScreenshotDetailed(metricText);
      for (const key of Object.keys(spatialReport.fieldSources)) {
        if (spatialReport.fieldSources[key]) spatialReport.fieldConfidence[key] = 98;
      }
      report = mergeSpatialParse(report, spatialReport);
    }
    const targeted = await recognizeLabelAnchoredMetrics(worker, prepared.canvas, anchorWords, report.draft.sourceApp, report);
    if (targeted.length) {
      const targetedReports = targeted.map(({field,anchorText,result})=>{
        const text=field==="context"?result.data.text:labelTargetedMetricText(field,anchorText,report.draft.sourceApp,result.data.text);
        const candidate=parseActivityScreenshotDetailed(text);
        for(const key of Object.keys(candidate.fieldSources))if(candidate.fieldSources[key])candidate.fieldConfidence[key]=99;
        return {field,candidate};
      });
      // Field-bound crops retain their recognized label context and merge only
      // that metric family, preventing wide crops from lending neighbors.
      for(const {field,candidate} of targetedReports)
        report=field==="context"?mergeSpatialParse(report,candidate):mergeTargetedMetricParse(report,candidate,field);
      if (targetedReports.length) {
        finalDiagnostics = {
          ...finalDiagnostics,
          preprocessing: finalDiagnostics.preprocessing + "; label-anchored metric region OCR compared with full-image and spatial reads",
        };
      }
    }
    return { draft: report.draft, confidence: selectedResult.data.confidence || 0, rawText: selectedResult.data.text,
      languages: "English (eng) + German (deu)", report, diagnostics: finalDiagnostics };
  } finally {
    await worker.terminate();
    prepared.canvas.width = 0;
    prepared.canvas.height = 0;
    if (contrastCanvas) { contrastCanvas.width = 0; contrastCanvas.height = 0; }
  }
}

export async function fingerprintScreenshot(file: File, userId: string, canonical: string): Promise<string> {
  void file;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(userId + "|" + canonical));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

