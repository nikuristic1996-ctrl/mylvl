export type ScreenshotApp = "Garmin" | "Strava" | "Runna" | "Apple Fitness / Health" | "Unknown";

type ScreenshotAppCandidate = { app: ScreenshotApp; score: number };
const normalizeSignatureText = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Score app-specific labels and layout cues; brand text is only one signal.
 * Weak or conflicting evidence stays Unknown for manual confirmation.
 */
export function detectScreenshotApp(text: string): { sourceApp: ScreenshotApp; confidence: number } {
  const raw = text.toLocaleLowerCase();
  const normalized = normalizeSignatureText(text);
  const candidates: ScreenshotAppCandidate[] = [
    { app: "Garmin", score: 0 },
    { app: "Strava", score: 0 },
    { app: "Runna", score: 0 },
    { app: "Apple Fitness / Health", score: 0 },
  ];
  const add = (app: ScreenshotApp, points: number) => {
    const candidate = candidates.find((item) => item.app === app);
    if (candidate) candidate.score += points;
  };

  if (/\bgarmin(?:\s+connect)?\b/i.test(raw)) add("Garmin", 12);
  if (/\brunna\b/i.test(raw)) add("Runna", 12);
  if (/\bapple\s+(?:fitness|health)\b/i.test(raw)) add("Apple Fitness / Health", 12);
  // Strava's name also appears as an external-link action in Runna.
  if (/^\s*strava\s*(?:(?:[·•|]\s*)?(?:run|running|laufen|activity|distanz)\b)?/im.test(text) && !normalized.includes("auf strava anzeigen")) add("Strava", 12);

  const hasAll = (terms: string[]) => terms.every((term) => normalized.includes(term));
  if (hasAll(["ubersicht", "statistiken", "runden", "diagramme"])) add("Garmin", 5);
  if (hasAll(["overview", "stats", "laps", "charts"])) add("Garmin", 5);
  if (hasAll(["gesamtzeit", "herzfrequenz", "pace"])) add("Garmin", 2);
  if (hasAll(["deine bisher schnellste zeit", "10 km"])) add("Strava", 6);
  if (normalized.includes("du warst mit jemandem aktiv")) add("Strava", 5);
  if (hasAll(["bewegungszeit", "hohenzunahme", "durchschn herzfrequenz"])) add("Strava", 3);
  if (normalized.includes("auf strava anzeigen")) add("Runna", 8);
  if (hasAll(["strecke", "durchschn tempo", "schrittfrequenz"]) && normalized.includes("auf strava anzeigen")) add("Runna", 3);
  if (normalized.includes("trainingsdetails")) add("Apple Fitness / Health", 3);
  if (hasAll(["workout details", "workout time"])) add("Apple Fitness / Health", 5);
  if (hasAll(["quelle", "apple watch"]) || hasAll(["source", "apple watch"])) add("Apple Fitness / Health", 5);
  if (normalized.includes("aktivitatskilokalorien") && normalized.includes("gesamtkilokalorien")) add("Apple Fitness / Health", 5);
  if (normalized.includes("kadenz") && normalized.includes("leistung")) add("Apple Fitness / Health", 2);
  if (normalized.includes("anstrengung")) add("Apple Fitness / Health", 1);

  candidates.sort((a, b) => b.score - a.score);
  const [best, second] = candidates;
  if (!best || best.score < 3 || (second && best.score - second.score < 2)) {
    return { sourceApp: "Unknown", confidence: 30 };
  }
  return { sourceApp: best.app, confidence: Math.min(97, best.score >= 12 ? 96 : 68 + best.score * 3) };
}
