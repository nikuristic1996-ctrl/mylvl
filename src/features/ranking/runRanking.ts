import { requestForScope, type SessionScope } from "../../state/sessionScope.ts";

/** Run ranking (order 83625). Everything is calculated by the database function `run_ranking` (docs/RUN_RANKING.md). */
export type RankingPeriod = "global" | "week" | "month";
export type RankingEntry = { rank: number; name: string; level: number; distanceKm: number; me: boolean; totalExp: number | null };
export type RunRanking = { period: RankingPeriod; from: string | null; to: string | null; participating: boolean; entries: RankingEntry[] };
/** The database part is not installed yet. */
export class RankingUnavailableError extends Error {}

const number = (value: unknown, minimum: number) => typeof value === "number" && Number.isFinite(value) && value >= minimum ? value : null;
const day = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;

/** Checks the answer field by field; an unexpected one is an error, never a half-filled ranking. */
export function parseRunRanking(value: unknown, period: RankingPeriod): RunRanking {
  const source = value as { period?: unknown; from?: unknown; to?: unknown; participating?: unknown; entries?: unknown } | null;
  if (!source || source.period !== period || !Array.isArray(source.entries)) throw new Error("Unexpected ranking answer.");
  const entries = source.entries.map((item: Record<string, unknown>): RankingEntry => {
    const rank = number(item?.rank, 1), level = number(item?.level, 1), distanceKm = number(item?.distanceKm, 0);
    if (rank === null || level === null || distanceKm === null || typeof item.name !== "string") throw new Error("Unexpected ranking entry.");
    return { rank, name: item.name, level, distanceKm, me: item.me === true, totalExp: period === "global" ? number(item.totalExp, 0) : null };
  });
  return { period, from: day(source.from), to: day(source.to), participating: source.participating === true, entries };
}

export async function loadRunRanking(scope: SessionScope, period: RankingPeriod): Promise<RunRanking> {
  const { data, error } = await requestForScope(scope, (client, authorization) =>
    client.rpc("run_ranking", { p_period: period }).setHeader("Authorization", authorization));
  if (error) {
    if (error.code === "PGRST202") throw new RankingUnavailableError();
    throw error;
  }
  return parseRunRanking(data, period);
}

/** The own consent to be listed (off by default). */
export async function saveRankingVisibility(scope: SessionScope, visible: boolean): Promise<void> {
  const { error } = await requestForScope(scope, (client, authorization) =>
    client.from("profiles").update({ ranking_visible: visible }).eq("id", scope.userId!).setHeader("Authorization", authorization));
  if (error) throw error;
}
