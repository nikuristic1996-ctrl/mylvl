import { History } from "lucide-react";
import { formatLocaleDate, t } from "../../i18n/i18n";
import { tt } from "../../i18n/pekiTrainingCopy";
import { PekiChangeDetails } from "./PekiChangeDetails";
import type { PlanChange } from "./planChanges";

/**
 * Phase 9.5f (C5): the newest real plan change in one compact block (time, kind, change and short reason). The undo
 * link only leads to the existing undo of that change (adjustment history or plan check); it is shown only when the
 * existing rules offer an undo, and it never undoes anything by itself.
 */
export function PekiPlanChange({ change, onUndo, testId = "peki-plan-change" }: { change: PlanChange; onUndo?: () => void; testId?: string }) {
  return <div className={"peki-plan-change" + (change.reverted ? " is-reverted" : "")} data-testid={testId}>
    <History size={18} aria-hidden="true" />
    <div className="peki-plan-change-main">
      <small className="peki-plan-change-when">{t("Latest adjustment")} · {formatLocaleDate(change.at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small>
      <p><b>{change.title}</b>{change.change ? <span className="peki-plan-change-delta"> · {change.change}</span> : null}</p>
      {change.reason && change.reason !== change.title ? <small className="cp-muted">{tt("why")}: {change.reason}</small> : null}
      <PekiChangeDetails units={change.units} />
      {change.reverted ? <span className="peki-step-chip">{t("Reverted")}</span>
        : change.undo && onUndo ? <button type="button" className="text-link peki-plan-change-undo" onClick={onUndo} data-testid={testId + "-undo"}>{t("Undo…")}</button> : null}
    </div>
  </div>;
}
