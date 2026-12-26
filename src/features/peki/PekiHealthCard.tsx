import { useState } from "react";
import { CpButton, CpCard } from "../../components/cp/ui";
import type { HealthKind, HealthStatus } from "../../../shared/domain/peki/scientific/health.ts";
import type { SafetyCause } from "../../../shared/domain/peki/scientific/safety.ts";
import type { SafetyState } from "../../../shared/domain/peki/scientific/types.ts";
import type { SessionScope } from "../../state/sessionScope.ts";
import { formatLocaleDate, t, tFormat, type TranslationKey } from "../../i18n/i18n";
import { confirmHealth } from "./pekiHealth";
import type { HealthGate } from "./healthGate";
import type { PendingStopView } from "./pendingStop";

/** Safety texts (E10–E12, S5 §3). Drafts without a medical review: clinicalSafetyCopy stays UNAPPROVED. */
export function safetyText(state: SafetyState, cause?: SafetyCause): string {
  if (state === "stopEmergency") return t("Safety text emergency");
  if (state === "stopMedical") return t(cause === "warning_signs" ? "Safety text assessment" : "Safety text doctor");
  if (state === "reduced") return t("Safety text return");
  return t(cause === "illness" ? "Safety text illness" : "Safety text pain");
}

const TEXT: Record<HealthKind, { text: TranslationKey; check: TranslationKey; button: TranslationKey }> = {
  warning_signs: { text: "Safety text assessment", check: "Health confirm assessment", button: "Health save confirmation" },
  medical_advice: { text: "Safety text doctor", check: "Health confirm doctor", button: "Health save confirmation" },
  illness: { text: "Safety text illness", check: "Health confirm illness", button: "Health save confirmation" },
  pain: { text: "Safety text pain", check: "Health confirm pain", button: "Health save confirmation" },
};

const timeText = (at: string) => formatLocaleDate(at, { dateStyle: "short", timeStyle: "short" });
type Props = { health: HealthStatus; scope: SessionScope; onChanged: (confirmed: boolean) => void };
/**
 * Saved health interruptions with the only way to end them: an explicit statement per entry. The statement is recorded;
 * neither the app nor a check-in clears anyone for training.
 */
export function PekiHealthCard({ health, scope, onChanged }: Props) {
  const [checked, setChecked] = useState<Partial<Record<HealthKind, string>>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!health.open.length) return null;
  async function save(kind: HealthKind, reportedAt: string) {
    setBusy(true); setFailed(false);
    const ok = await confirmHealth(scope, kind, reportedAt);
    setBusy(false); setChecked({}); setFailed(!ok); onChanged(ok);
  }
  const medical = health.open.some((e) => e.kind === "warning_signs" || e.kind === "medical_advice");
  return <CpCard aria-labelledby="peki-health-title" className="peki-health-card" data-testid="peki-health">
    <h3 id="peki-health-title">{t("Health training paused")}</h3>
    {health.open.map(({ kind, reportedAt }) => <div key={kind} data-testid={"peki-health-" + kind}>
      <p role="alert">{t(TEXT[kind].text)}</p>
      <p className="cp-muted">{tFormat("Health saved at", { time: timeText(reportedAt) })}</p>
      {/* The tick belongs to the entry it was set for: a newer report of the same kind needs a new one. */}
      <label className="peki-checkbox"><input type="checkbox" disabled={busy} checked={checked[kind] === reportedAt} onChange={(event) => setChecked({ ...checked, [kind]: event.target.checked ? reportedAt : undefined })} />{t(TEXT[kind].check)}</label>
      <CpButton variant="secondary" size="sm" disabled={busy || checked[kind] !== reportedAt} onClick={() => void save(kind, reportedAt)} data-testid={"peki-health-confirm-" + kind}>{t(TEXT[kind].button)}</CpButton>
    </div>)}
    <p className="cp-muted">{t(medical ? "Health confirm note medical" : "Health confirm note")}</p>
    {failed && <p role="alert">{t("Health confirm failed")}</p>}
  </CpCard>;
}

/** A ticked stop the server has not confirmed yet: locked on this device, not yet for the account. */
export function PekiPendingStopNotice({ pending, delivery, retry, testId = "peki-pending-stop" }: PendingStopView & { retry: () => void; testId?: string }) {
  if (!pending) return delivery === "refused" ? <p role="alert" data-testid={testId + "-refused"}>{t("Health report refused")}</p> : null;
  const failed = delivery === "failed";
  return <CpCard className="peki-health-card" data-testid={testId} data-delivery={delivery}>
    <p role="alert"><strong>{t(failed ? "Health report failed title" : "Health report sending title")}</strong> {t(failed ? "Health report failed" : "Health report sending")}</p>
    <p className="cp-muted">{tFormat("Health report ticked at", { time: timeText(pending.tickedAt) })}</p>
    {failed && <CpButton variant="secondary" size="sm" onClick={retry} data-testid={testId + "-retry"}>{t("Health report retry")}</CpButton>}
  </CpCard>;
}

/** Why no legacy plan can be created right now; nothing for "clear". Reading the saved plan is always possible. */
export function PekiHealthGateNote({ gate, onRetry }: { gate: HealthGate; onRetry: () => void }) {
  if (gate === "clear") return null;
  return <div className="peki-health-gate" data-testid="peki-health-gate" data-gate={gate}>
    <p role={gate === "loading" ? "status" : "alert"}>{t(gate === "loading" ? "Health status loading" : gate === "unknown" ? "Health gate unknown" : "Health gate stopped")}</p>
    {gate === "unknown" && <CpButton variant="secondary" size="sm" onClick={onRetry} data-testid="peki-health-gate-retry">{t("Health status retry")}</CpButton>}
  </div>;
}

/** General health note for the first start (no plan yet) and before joining the pilot. */
export const PekiHealthNotice = () => <p className="peki-health-notice" data-testid="peki-health-notice">{t("Health first start note")}</p>;
