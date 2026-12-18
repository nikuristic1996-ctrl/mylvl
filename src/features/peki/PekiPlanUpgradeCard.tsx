import { useState } from "react";
import { CpButton, CpCard } from "../../components/cp/ui";
import { PEKI_ENGINE_VERSION } from "../../../shared/domain/peki/pekiEngine.ts";
import { pekiPlanUpgradeAvailable, previewPekiPlanUpgrade, type PekiUpgradePreview } from "../../../shared/domain/peki/pekiPlanUpgrade.ts";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { t, tFormat, tSafe } from "../../i18n/i18n";
import { formatKm } from "./pekiDisplay";

const blockedText: Record<string, string> = {
  current_version: "This plan already uses the current PEKI version.",
  event_passed: "The event date has passed; the plan is kept as it is.",
  no_open_future_workouts: "There are no open future workouts that could be updated.",
  calendar_mismatch: "The plan calendar cannot be matched safely. Create a new plan instead.",
  generation_failed: "The update could not be calculated from the saved profile. Create a new plan instead.",
};

type Props = {
  state: SavedPekiState;
  today: string;
  saving: boolean;
  /** Saves the confirmed document through the compare-and-swap save path (validated there again). */
  onConfirm: (next: SavedPekiState) => Promise<void>;
};

/**
 * Phase 9.5d.2: controlled plan update. Nothing changes until the user has seen the preview and confirmed it;
 * past, completed, missed, linked and adapted workouts, feedback and history stay untouched.
 */
export function PekiPlanUpgradeCard({ state, today, saving, onConfirm }: Props) {
  const [preview, setPreview] = useState<PekiUpgradePreview | null>(null);
  const [done, setDone] = useState(false);
  if (!pekiPlanUpgradeAvailable(state.plan) && !done) return null;
  if (done) return <CpCard className="peki-upgrade-card"><p role="status">{t("Your plan was updated. Past and completed workouts were kept.")}</p></CpCard>;
  const open = () => setPreview(previewPekiPlanUpgrade(state, today, new Date().toISOString()));
  return <CpCard aria-labelledby="peki-upgrade-title" className="peki-upgrade-card" data-testid="peki-plan-upgrade">
    <h3 id="peki-upgrade-title">{t("Plan update available")}</h3>
    <p>{tFormat("Your plan was created with PEKI {from}. Version {to} adds structured sessions, safer spacing of hard days and clearer long-run limits.", { from: state.plan.engineVersion, to: PEKI_ENGINE_VERSION })}</p>
    <p className="cp-muted">{t("Nothing changes until you confirm. Past, completed, missed and linked workouts, your feedback and your history are kept.")}</p>
    {!preview && <CpButton onClick={open}>{t("Preview update")}</CpButton>}
    {preview && !preview.ok && <p role="status">{tSafe(blockedText[preview.reason])}</p>}
    {preview?.ok && <div data-testid="peki-plan-upgrade-preview">
      <ul>
        <li>{tFormat("{count} workouts kept unchanged ({completed} completed, {linked} linked, {adapted} adapted)", { count: preview.kept.total, completed: preview.kept.completed, linked: preview.kept.linked, adapted: preview.kept.adapted })}</li>
        <li>{tFormat("{replaced} open future workouts replaced by {added} new ones", { replaced: preview.replaced, added: preview.added })}</li>
        {preview.undoBecomesUnavailable && <li>{t("Earlier automatic adjustments can no longer be undone after the update.")}</li>}
      </ul>
      <details><summary>{t("Weekly volume before and after")}</summary>
        <ul>{preview.weeks.map((week) => <li key={week.number}>{tFormat("Plan week {number}", { number: week.number })}: {formatKm(week.beforeKm)} → {formatKm(week.afterKm)}</li>)}</ul>
      </details>
      <div className="peki-form-actions">
        <CpButton disabled={saving} onClick={() => void onConfirm(preview.next).then(() => { setPreview(null); setDone(true); }).catch(() => { setPreview(null); })}>{t("Confirm update")}</CpButton>
        <CpButton variant="secondary" disabled={saving} onClick={() => setPreview(null)}>{t("Cancel")}</CpButton>
      </div>
    </div>}
  </CpCard>;
}
