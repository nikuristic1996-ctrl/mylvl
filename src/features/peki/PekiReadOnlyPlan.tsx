import { useEffect, useRef, useState, type ReactNode } from "react";
import { normalizeExperience, type PekiPlan } from "../../../shared/domain/peki/pekiEngine.ts";
import type { SimulationScenario } from "../../../shared/domain/peki/scientific/simulation.ts";
import { CpButton, CpCard, CpChips } from "../../components/cp/ui";
import { t, tFormat, tSafe, type TranslationKey } from "../../i18n/i18n";
import { isCurrentSessionScope, type SessionScope } from "../../state/sessionScope.ts";
import { usePreviewTicket } from "./PekiCheckInFields";
import { safetyText } from "./PekiHealthCard";
import { PekiSimulationSummary, type SimulationView } from "./PekiSimulationSummary";
import { blockedSafetyState, requestScientificPreview, scientificErrorText, scientificProfilePayload } from "./scientificServer";

type Props = { plan: PekiPlan; scope: SessionScope; renderWeeks: (plan: PekiPlan, course?: Pick<SimulationView, "pause" | "weeks">) => ReactNode; onAccessLost: () => void };

type Choice = "base" | SimulationScenario;
const choices: Array<{ value: Choice; key: TranslationKey }> = [
  { value: "base", key: "Simulation choice base" }, { value: "optimal", key: "Simulation choice optimal" },
  { value: "realistic", key: "Simulation choice realistic" }, { value: "break", key: "Simulation choice break" },
];

/**
 * Preview-only access: shows a scientific test plan for the goal of the saved plan, calculated on the server from the
 * user's own runs. There is no way to save it: this card has no confirmation, the server returns no request id and
 * refuses every confirmation of such an account (server.ts `readOnlyPreview`). A simulation shows how the complete engine
 * would continue the plan under assumed training (simulation.ts); its runs and confirmations exist only on the server while
 * it calculates.
 */
export function PekiReadOnlyPlan({ plan, scope, renderWeeks, onAccessLost }: Props) {
  const [shown, setShown] = useState<{ plan: PekiPlan; simulation: SimulationView | null } | null>(null);
  const [choice, setChoice] = useState<Choice>("base");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const ticket = usePreviewTicket();
  /** One calculation at a time: the server finishes a request even if its answer is no longer wanted. */
  const busy = useRef(false);
  const identity = plan.planId ?? plan.createdAt;
  useEffect(() => { ticket.invalidate(); setShown(null); setMessage(""); }, [scope.generation, identity]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Another choice: a late answer and the shown plan belong to the earlier one. The next calculation waits for the running one. */
  function choose(next: Choice) { if (next !== choice) { ticket.invalidate(); setShown(null); setMessage(""); setChoice(next); } }
  async function open() {
    if (busy.current) return;
    busy.current = true;
    const current = ticket.begin(), wanted = () => current() && isCurrentSessionScope(scope);
    setShown(null); setMessage(""); setLoading(true);
    try {
      const { status, body } = await requestScientificPreview(scope, "create", { profile: scientificProfilePayload({ ...plan.profile, experience: normalizeExperience(plan.profile.experience) }), ...(choice === "base" ? {} : { simulation: choice }) });
      if (!wanted()) return;
      if (status === 200 && body.status === "preview" && body.readOnly === true && body.plan && (body.simulated === true) === (choice !== "base")) {
        setShown({ plan: body.plan as PekiPlan, simulation: choice === "base" ? null : body.simulation as SimulationView }); return;
      }
      if (status === 200 && body.status === "blocked") { setMessage(safetyText(blockedSafetyState(body.safety), body.cause as "warning_signs" | "illness" | undefined)); return; }
      if (status === 200 && body.status === "needsInput") { setMessage(t("Read-only plan needs runs")); return; }
      const code = typeof body.error === "string" ? body.error : "";
      if (code === "simulation_too_long") { setMessage(tFormat("Simulation too long", { weeks: Number(body.weeks), max: Number(body.maxWeeks) })); return; }
      if (code === "simulation_too_short") { setMessage(t("Simulation too short")); return; }
      if (code === "simulation_unavailable") { setMessage(t("Simulation unavailable")); return; }
      setMessage(tSafe(scientificErrorText[code] ?? "Could not load the preview. Please try again."));
      if (code === "not_enabled") onAccessLost();
    } catch { if (wanted()) setMessage(t("Could not load the preview. Please try again.")); }
    finally { busy.current = false; setLoading(false); }
  }
  return <CpCard aria-labelledby="peki-read-only-title" className="peki-read-only" data-testid="peki-read-only">
    <h3 id="peki-read-only-title">{t("Read-only plan title")}</h3>
    <p>{t("Read-only plan note")}</p>
    <p className="cp-muted">{t("Read-only plan pilot")}</p>
    <CpChips<Choice> label={t("Simulation choice")} value={choice} onChange={choose} options={choices.map(({ value, key }) => ({ value, label: t(key) }))} />
    {choice !== "base" && <p className="cp-muted" data-testid="peki-simulation-note">{t("Simulation note")}</p>}
    <div className="peki-form-actions"><CpButton loading={loading} disabled={loading || shown !== null} onClick={() => void open()} data-testid="peki-read-only-open">{t(choice === "base" ? "Read-only plan open" : "Simulation open")}</CpButton>
      {shown && <CpButton variant="secondary" onClick={() => setShown(null)} data-testid="peki-read-only-close">{t(choice === "base" ? "Read-only plan close" : "Simulation close")}</CpButton>}</div>
    {message && <p role="status" data-testid="peki-read-only-message">{message}</p>}
    {shown && <div className="peki-preview-weeks" data-testid="peki-read-only-plan"><p role="status"><b>{t(shown.simulation ? "Simulation badge" : "Read-only plan badge")}</b></p>
      {shown.simulation && <PekiSimulationSummary view={shown.simulation} />}{renderWeeks(shown.plan, shown.simulation ?? undefined)}</div>}
  </CpCard>;
}
