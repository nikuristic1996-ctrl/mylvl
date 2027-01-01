import type { AdaptationAction } from "../../../shared/domain/peki/pekiAdaptation.ts";
import type { PekiPlan } from "../../../shared/domain/peki/pekiEngine.ts";
import { REVISION_PREFIX, UPGRADE_PREFIX } from "../../../shared/domain/peki/scientific/revision.ts";
import { formatShortDuration, t, tFormat, tSafe } from "../../i18n/i18n";
import { displayPlannedKm, formatKm } from "./pekiDisplay";
import { revisionUnits, snapshotUnit, type ChangedUnit } from "./planChangeDetails";
import { reasonLabels } from "./scientificDisplay";

/** One row of the user's automatic adjustment history (peki_adaptation_events), as the adaptive view loads it. */
export type AdaptationEventRow = {
  id: string; action: AdaptationAction; reason_key: string; applied_at: string;
  before_snapshot: Record<string, unknown>; after_snapshot: Record<string, unknown>;
  data_basis_keys: string[]; heuristic_keys: string[]; evidence_claim_ids: string[]; reverted_at: string | null;
};
export const actionLabels: Record<AdaptationAction, string> = {
  hold_for_pain: "Hold intensity due to pain",
  rest_for_pain: "Suggest rest due to pain",
  reduce_effort: "Reduce next hard session",
  account_for_sport: "Account for recent football",
  redistribute_remaining: "Move a remaining easy session",
  progress_long_run: "Offer a small long-run progression",
  refresh_pace: "Refresh estimated pace guidance",
};
/**
 * Planned distances use the shared 0.5 km display rounding. When a suggestion changes the exact distance by
 * less than the display step, both sides show the exact value so the change stays visible.
 */
export function snapshotText(value: Record<string, unknown>, other?: Record<string, unknown>) {
  const distance = Number(value.distanceKm);
  const duration = Number(value.durationMinutes);
  if (Number.isFinite(distance) && distance > 0) {
    const otherDistance = Number(other?.distanceKm);
    const hidden = Number.isFinite(otherDistance) && otherDistance !== distance && displayPlannedKm(otherDistance) === displayPlannedKm(distance);
    return formatKm(hidden || value.kind === "race" ? distance : displayPlannedKm(distance));
  }
  if (Number.isFinite(duration) && duration > 0) return formatShortDuration(duration);
  return t("Rest");
}

type Adjustment = PekiPlan["adjustments"][number];
function parsedChange(entry: Adjustment): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(entry.change);
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}
/**
 * Phase 9.5f: plan changes stored as structured records (automatic adjustments, confirmed plan checks, their undo and
 * the plan update) – as opposed to Coach Peki's notes after feedback or a missed session, which are plain text.
 */
export const isPlanChangeRecord = (entry: Adjustment) =>
  entry.id.startsWith(REVISION_PREFIX) || entry.id.startsWith(UPGRADE_PREFIX) || parsedChange(entry) !== null;

/** Phase 9.5f (C5): the newest real plan change, shown compactly in the overview and the adaptive view. */
export type PlanChange = {
  id: string;
  at: string;
  title: string;
  reason: string | null;
  change: string | null;
  reverted: boolean;
  /** Where the existing undo of this change lives; null when the existing rules offer none. */
  undo: "adaptive" | "plan" | null;
  eventId?: string;
  /** The sessions concerned with their stored values before and after; empty when the change stores none. */
  units: ChangedUnit[];
};
const countText = (count: number) => tFormat(count === 1 ? "{count} session changed" : "{count} sessions changed", { count });

/**
 * Picks the newest plan change from data the views already hold: the automatic adjustment history (loaded once by the
 * adaptive view) and the structured entries of the saved plan. Nothing is computed anew. An undo is offered only where
 * the existing views already offer it: an automatic adjustment that is not reverted on a plan the previous engine
 * adapts (undo button in the history), and the newest undoable plan check while the plan check is available.
 */
export function latestPlanChange(input: { plan: PekiPlan | null | undefined; events: AdaptationEventRow[]; legacyAdaptable: boolean; undoablePlanCheck: string | null }): PlanChange | null {
  const candidates: PlanChange[] = input.events.map((event) => ({
    id: event.id, at: event.applied_at, title: tSafe(actionLabels[event.action] ?? event.action), reason: event.reason_key ? tSafe(event.reason_key) : null,
    change: snapshotText(event.before_snapshot, event.after_snapshot) + " → " + snapshotText(event.after_snapshot, event.before_snapshot),
    reverted: Boolean(event.reverted_at), undo: input.legacyAdaptable && !event.reverted_at ? "adaptive" : null, eventId: event.id, units: [snapshotUnit(event.before_snapshot, event.after_snapshot, input.plan)],
  }));
  for (const entry of input.plan?.adjustments ?? []) {
    const change = parsedChange(entry);
    if (entry.id.startsWith(UPGRADE_PREFIX)) {
      candidates.push({ id: entry.id, at: entry.createdAt, title: t("Plan update"), reason: null, change: null, reverted: false, undo: null, units: [] });
    } else if (entry.id.startsWith(REVISION_PREFIX)) {
      const after = Array.isArray(change?.after) ? change.after.length : 0;
      const before = Array.isArray(change?.before) ? change.before.length : 0;
      const codes = /\(([^)]*)\)/.exec(entry.reason)?.[1]?.split(",").map((code) => code.trim()) ?? [];
      const undoneHere = typeof change?.undo === "string";
      candidates.push({ id: entry.id, at: entry.createdAt, title: t(undoneHere ? "Plan check undone" : "Plan check confirmed"),
        reason: undoneHere ? null : reasonLabels(codes).join(" · ") || null, change: Math.max(before, after) ? countText(Math.max(before, after)) : null,
        reverted: false, undo: !undoneHere && input.undoablePlanCheck === entry.id ? "plan" : null, units: revisionUnits(change?.before, change?.after) });
    } else if (change && input.events.length === 0 && change.before && change.after && typeof change.before === "object" && typeof change.after === "object") {
      // An automatic adjustment whose history row is not available (history not loaded): shown without undo.
      const before = change.before as Record<string, unknown>;
      const after = change.after as Record<string, unknown>;
      candidates.push({ id: entry.id, at: entry.createdAt, title: t("Automatic adjustment"), reason: entry.reason ? tSafe(entry.reason) : null,
        change: snapshotText(before, after) + " → " + snapshotText(after, before), reverted: false, undo: null, units: [snapshotUnit(before, after, input.plan, change.workoutId)] });
    }
  }
  return candidates.sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}
