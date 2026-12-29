import { useEffect, useState, type ReactNode } from "react";
import { normalizeExperience, type PekiPlan } from "../../../shared/domain/peki/pekiEngine.ts";
import { CpButton, CpCard } from "../../components/cp/ui";
import { t, tSafe } from "../../i18n/i18n";
import { isCurrentSessionScope, type SessionScope } from "../../state/sessionScope.ts";
import { usePreviewTicket } from "./PekiCheckInFields";
import { safetyText } from "./PekiHealthCard";
import { blockedSafetyState, requestScientificPreview, scientificErrorText, scientificProfilePayload } from "./scientificServer";

type Props = { plan: PekiPlan; scope: SessionScope; renderWeeks: (plan: PekiPlan) => ReactNode; onAccessLost: () => void };

/**
 * Preview-only access: shows a scientific test plan for the goal of the saved plan, calculated on the server from the
 * user's own runs. There is no way to save it: this card has no confirmation, the server returns no request id and
 * refuses every confirmation of such an account (server.ts `readOnlyPreview`).
 */
export function PekiReadOnlyPlan({ plan, scope, renderWeeks, onAccessLost }: Props) {
  const [shown, setShown] = useState<PekiPlan | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const ticket = usePreviewTicket();
  const identity = plan.planId ?? plan.createdAt;
  useEffect(() => { ticket.invalidate(); setShown(null); setMessage(""); setLoading(false); }, [scope.generation, identity]); // eslint-disable-line react-hooks/exhaustive-deps
  async function open() {
    const current = ticket.begin(), wanted = () => current() && isCurrentSessionScope(scope);
    setShown(null); setMessage(""); setLoading(true);
    try {
      const { status, body } = await requestScientificPreview(scope, "create", { profile: scientificProfilePayload({ ...plan.profile, experience: normalizeExperience(plan.profile.experience) }) });
      if (!wanted()) return;
      if (status === 200 && body.status === "preview" && body.readOnly === true && body.plan) { setShown(body.plan as PekiPlan); return; }
      if (status === 200 && body.status === "blocked") { setMessage(safetyText(blockedSafetyState(body.safety), body.cause as "warning_signs" | "illness" | undefined)); return; }
      if (status === 200 && body.status === "needsInput") { setMessage(t("Read-only plan needs runs")); return; }
      const code = typeof body.error === "string" ? body.error : "";
      setMessage(tSafe(scientificErrorText[code] ?? "Could not load the preview. Please try again."));
      if (code === "not_enabled") onAccessLost();
    } catch { if (wanted()) setMessage(t("Could not load the preview. Please try again.")); }
    finally { if (wanted()) setLoading(false); }
  }
  return <CpCard aria-labelledby="peki-read-only-title" className="peki-read-only" data-testid="peki-read-only">
    <h3 id="peki-read-only-title">{t("Read-only plan title")}</h3>
    <p>{t("Read-only plan note")}</p>
    <p className="cp-muted">{t("Read-only plan pilot")}</p>
    <div className="peki-form-actions"><CpButton loading={loading} disabled={loading} onClick={() => void open()} data-testid="peki-read-only-open">{t("Read-only plan open")}</CpButton>
      {shown && <CpButton variant="secondary" onClick={() => setShown(null)} data-testid="peki-read-only-close">{t("Read-only plan close")}</CpButton>}</div>
    {message && <p role="status" data-testid="peki-read-only-message">{message}</p>}
    {shown && <div className="peki-preview-weeks" data-testid="peki-read-only-plan"><p role="status"><b>{t("Read-only plan badge")}</b></p>{renderWeeks(shown)}</div>}
  </CpCard>;
}
