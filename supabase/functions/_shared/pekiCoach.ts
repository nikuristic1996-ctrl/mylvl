import {
  buildPekiKnowledgeContext,
  type PekiKnowledgeInput,
} from "../../../src/pekiKnowledge.ts";
import { corsHeaders, isOriginAllowed, type CorsSettings } from "./cors.ts";

export type PekiCoachLocale = "de-CH" | "en";
export type PekiCoachActor = { id: string };
export type PekiCoachCitation = { id: string; title: string; year: number; url: string };
export type PekiCoachContext = {
  knowledgeVersion: string;
  responseLanguage: PekiCoachLocale;
  question: string;
  scientificEvidence: Array<{
    claimId: string;
    topic: string;
    grade: string;
    evidenceClass: string;
    statement: string;
    boundary: string;
    sources: PekiCoachCitation[];
  }>;
  individualTrainingData: {
    trusted: Array<{ field: string; value: number | string; unit?: string }>;
    contextOnly: Array<{ field: string; value: number | string; unit?: string; warnings: string[] }>;
    unusable: Array<{ field: string; warnings: string[] }>;
  };
  generalCoachRecommendations: string[];
  safetyRules: string[];
};
export type PekiCoachAnswer = { answer: string; citationIds: string[]; generalCoachRecommendations?: string[] };
export interface PekiCoachProvider {
  generate(input: PekiCoachContext, signal: AbortSignal): Promise<PekiCoachAnswer>;
}
export type PekiCoachHandlerDependencies = {
  authenticate: (token: string) => Promise<PekiCoachActor | null>;
  provider: PekiCoachProvider | null;
  loadTrainingData?: (actor: PekiCoachActor) => Promise<PekiKnowledgeInput>;
  corsSettings?: CorsSettings;
};
const response = (body: unknown, status: number, origin: string | null, settings?: CorsSettings) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin, settings), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
const fieldNames = [
  "weeklyDistanceKm", "longestRunKm", "durationMinutes", "paceMinutesPerKm",
  "heartRate", "cadenceSpm", "caloriesKcal", "recentRaceTimeMinutes",
  "vo2max", "hrv", "sleepHours", "perceivedRecovery",
] as const;
const safeWarnings = (warnings: string[]) => warnings.filter((warning) => /^[a-z0-9-]{1,64}$/.test(warning));

export function preparePekiCoachContext(
  question: string,
  locale: PekiCoachLocale,
  trainingData: PekiKnowledgeInput = {},
  asOf = new Date().toISOString(),
): PekiCoachContext {
  const built = buildPekiKnowledgeContext(trainingData, question, 5, asOf);
  const trusted: PekiCoachContext["individualTrainingData"]["trusted"] = [];
  const contextOnly: PekiCoachContext["individualTrainingData"]["contextOnly"] = [];
  const unusable: PekiCoachContext["individualTrainingData"]["unusable"] = [];
  for (const field of fieldNames) {
    const datum = trainingData[field] as (PekiKnowledgeInput[keyof PekiKnowledgeInput] & { value?: unknown; unit?: unknown }) | undefined;
    const assessment = built.dataQuality[field];
    const value = datum?.value;
    if (assessment?.recommendationUse === "trusted" && (typeof value === "number" || typeof value === "string")) {
      trusted.push({ field, value, ...(typeof datum?.unit === "string" ? { unit: datum.unit } : {}) });
    } else if (
      assessment?.recommendationUse === "context_only" &&
      (typeof value === "number" || typeof value === "string") &&
      !assessment.warnings.some((warning) => [
        "source-unknown", "invalid-or-unknown-source", "invalid-quality",
        "missing-quality-has-value", "nonmissing-quality-has-no-value",
        "undefined-value", "conflicting-values", "invalid-conflict-flag",
        "value-outside-supported-range", "unsupported-recovery-value",
      ].includes(warning))
    ) {
      contextOnly.push({ field, value, ...(typeof datum?.unit === "string" ? { unit: datum.unit } : {}), warnings: safeWarnings(assessment.warnings) });
    } else {
      unusable.push({ field, warnings: safeWarnings(assessment?.warnings ?? ["datum-missing-or-invalid"]) });
    }
  }
  return {
    knowledgeVersion: built.knowledgeVersion,
    responseLanguage: locale,
    question,
    scientificEvidence: built.evidence.map(({ claim, sources }) => ({
      claimId: claim.id,
      topic: claim.topic,
      grade: claim.grade,
      evidenceClass: claim.evidenceClass,
      statement: claim.statement,
      boundary: claim.boundary,
      sources: sources.map(({ id, title, year, url }) => ({ id, title, year, url })),
    })),
    individualTrainingData: { trusted, contextOnly, unusable },
    generalCoachRecommendations: [],
    safetyRules: [
      "Do not invent missing measurements, diagnoses, VO2max, HRV, sleep data, zones, or pace prescriptions.",
      "Keep evidence claims separate from individual data and general coaching recommendations.",
      "Cite only source IDs supplied in scientificEvidence; explain uncertainty and evidence boundaries.",
      "Do not change a saved plan, award EXP, or trigger provider synchronization.",
      "For persistent pain, concerning symptoms, or medical questions, recommend qualified professional care.",
    ],
  };
}
function citationsFor(context: PekiCoachContext): Set<string> {
  return new Set(context.scientificEvidence.flatMap((claim) => claim.sources.map((source) => source.id)));
}
export async function handlePekiCoachRequest(request: Request, dependencies: PekiCoachHandlerDependencies): Promise<Response> {
  const origin = request.headers.get("origin");
  const settings = dependencies.corsSettings;
  if (!isOriginAllowed(origin, settings)) return response({ enabled: false, code: "origin_not_allowed" }, 403, null, settings);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin, settings) });
  if (request.method !== "POST") return response({ enabled: false, code: "method_not_allowed" }, 405, origin, settings);
  const authorization = request.headers.get("authorization") ?? "";
  const bearer = authorization.match(/^Bearer ([^\s]+)$/i);
  if (!bearer) return response({ enabled: false, code: "authentication_required" }, 401, origin, settings);
  let actor: PekiCoachActor | null;
  try { actor = await dependencies.authenticate(bearer[1]); }
  catch { return response({ enabled: false, code: "authentication_unavailable" }, 503, origin, settings); }
  if (!actor?.id) return response({ enabled: false, code: "authentication_required" }, 401, origin, settings);
  let body: unknown;
  try { body = await request.json(); }
  catch { return response({ enabled: false, code: "invalid_request" }, 400, origin, settings); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return response({ enabled: false, code: "invalid_request" }, 400, origin, settings);
  const record = body as Record<string, unknown>;
  if (Object.keys(record).some((key) => !["question", "locale"].includes(key))) {
    return response({ enabled: false, code: "unsupported_request_field" }, 400, origin, settings);
  }
  const question = typeof record.question === "string" ? record.question.trim() : "";
  const locale = record.locale;
  if (question.length < 3 || question.length > 1200 || (locale !== "de-CH" && locale !== "en")) {
    return response({ enabled: false, code: "invalid_request" }, 400, origin, settings);
  }
  if (!dependencies.provider) {
    return response({ enabled: false, code: "peki_ai_not_configured" }, 503, origin, settings);
  }
  if (!dependencies.loadTrainingData) {
    return response({ enabled: false, code: "personal_context_not_configured" }, 503, origin, settings);
  }
  try {
    const trainingData = await dependencies.loadTrainingData(actor);
    const context = preparePekiCoachContext(question, locale, trainingData);
    const answer = await dependencies.provider.generate(context, AbortSignal.timeout(20_000));
    if (!answer || typeof answer.answer !== "string" || !answer.answer.trim() || answer.answer.length > 6000 || !Array.isArray(answer.citationIds)) {
      return response({ enabled: true, code: "invalid_provider_response" }, 502, origin, settings);
    }
    const allowed = citationsFor(context);
    if (answer.citationIds.some((id) => typeof id !== "string" || !allowed.has(id))) {
      return response({ enabled: true, code: "unsupported_citation" }, 502, origin, settings);
    }
    return response({
      enabled: true,
      answer: answer.answer.trim(),
      citations: answer.citationIds.map((id) => context.scientificEvidence.flatMap((claim) => claim.sources).find((source) => source.id === id)).filter(Boolean),
      scientificEvidenceUsed: context.scientificEvidence.filter((claim) => claim.sources.some((source) => answer.citationIds.includes(source.id))).map(({ claimId, grade, evidenceClass }) => ({ claimId, grade, evidenceClass })),
      generalCoachRecommendations: Array.isArray(answer.generalCoachRecommendations) ? answer.generalCoachRecommendations.slice(0, 5) : [],
      knowledgeVersion: context.knowledgeVersion,
      changesPlan: false,
      awardsExp: false,
      triggersSync: false,
    }, 200, origin, settings);
  } catch {
    return response({ enabled: false, code: "coach_temporarily_unavailable" }, 502, origin, settings);
  }
}
