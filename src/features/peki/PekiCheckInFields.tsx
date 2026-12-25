import { useEffect, useRef, useState } from "react";
import type { PekiReadiness } from "../../../shared/domain/peki/pekiEngine.ts";
import { t } from "../../i18n/i18n";
import type { SessionScope } from "../../state/sessionScope.ts";
import { reportCheckIn } from "./pekiHealth";
import { safetyText } from "./PekiHealthCard";

/**
 * The short check-in of the scientific cards (upgrade / plan check, Package 3 progression, Package 4 paces). The server
 * evaluates it (S5 safety order); without a current check-in it never offers more load or faster paces.
 */
export type CheckIn = { recovery: NonNullable<PekiReadiness["recovery"]> | ""; complaints: NonNullable<PekiReadiness["complaints"]>; illness: NonNullable<PekiReadiness["illness"]>; warningSigns: boolean; medicalStop: boolean };
export const emptyCheckIn: CheckIn = { recovery: "", complaints: "none", illness: "none", warningSigns: false, medicalStop: false };
/** A check-in counts only when it has an answer; warning signs or a medical stop always count (S5 safety order). */
export const checkInToReadiness = (c: CheckIn, now: string): PekiReadiness | undefined =>
  c.recovery || c.warningSigns || c.medicalStop || c.complaints !== "none" || c.illness !== "none"
    ? { reportedAt: now, ...(c.recovery ? { recovery: c.recovery } : {}), complaints: c.complaints, illness: c.illness, warningSigns: c.warningSigns, medicalStop: c.medicalStop } : undefined;
/** Request payload (the server sets the time itself); undefined without an answer. */
export function checkInPayload(c: CheckIn): Record<string, unknown> | undefined {
  const readiness = checkInToReadiness(c, "");
  if (!readiness) return undefined;
  const check = { recovery: readiness.recovery, complaints: readiness.complaints, illness: readiness.illness === "none" ? undefined : readiness.illness, warningSigns: readiness.warningSigns, medicalStop: readiness.medicalStop };
  return Object.fromEntries(Object.entries(check).filter(([, v]) => v !== undefined && v !== false));
}

/**
 * A preview belongs to the check-in it was requested with. `begin()` starts a request and returns whether its answer is
 * still wanted; `invalidate()` (check-in changed) or a newer request makes a late answer worthless.
 */
export function usePreviewTicket() {
  const current = useRef(0);
  return useRef({
    begin: () => { const own = ++current.current; return () => own === current.current; },
    invalidate: () => { current.current += 1; },
  }).current;
}

/** A ticked warning sign is saved after this short pause (a wrong tick can be taken back) or when the form closes. */
const REPORT_DELAY_MS = 4000;
type Props = { value: CheckIn; onChange: (next: CheckIn) => void; disabled?: boolean; scope: SessionScope; onReported?: () => void; testId?: string };

export function PekiCheckInFields({ value, onChange, disabled, scope, onReported, testId = "peki-checkin" }: Props) {
  const stop = value.warningSigns || value.medicalStop;
  const stopKey = stop ? JSON.stringify([value.warningSigns, value.medicalStop]) : "";
  const [failed, setFailed] = useState(false);
  const pending = useRef<(() => void) | null>(null);
  // E12: a warning sign or a doctor's advice must not get lost when the user leaves without asking for a preview.
  useEffect(() => {
    setFailed(false);
    if (!stopKey) { pending.current = null; return; }
    const [warningSigns, medicalStop] = JSON.parse(stopKey) as boolean[];
    let sent = false, live = true;
    const send = () => {
      if (sent) return;
      sent = true;
      void reportCheckIn(scope, { ...(warningSigns ? { warningSigns } : {}), ...(medicalStop ? { medicalStop } : {}) }).then((ok) => { if (live) setFailed(!ok); if (ok) onReported?.(); });
    };
    pending.current = send;
    const timer = setTimeout(send, REPORT_DELAY_MS);
    window.addEventListener("pagehide", send);
    return () => { live = false; clearTimeout(timer); window.removeEventListener("pagehide", send); };
  }, [scope, stopKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => pending.current?.(), []);
  return <fieldset className="peki-checkin" data-testid={testId} disabled={disabled}><legend>{t("Short check-in")}</legend>
    <label>{t("How do you feel today?")}<select data-testid="peki-checkin-recovery" value={value.recovery} onChange={(event) => onChange({ ...value, recovery: event.target.value as CheckIn["recovery"] })}>
      <option value="">{t("No answer")}</option><option value="fresh">{t("Fresh")}</option><option value="normal">{t("Normal")}</option><option value="tired">{t("Tired")}</option><option value="very_tired">{t("Very tired")}</option></select></label>
    <label>{t("Complaints")}<select data-testid="peki-checkin-complaints" value={value.complaints} onChange={(event) => onChange({ ...value, complaints: event.target.value as CheckIn["complaints"] })}>
      <option value="none">{t("None")}</option><option value="mild">{t("Mild, running is not affected")}</option><option value="affects_running">{t("Affects running")}</option></select></label>
    <label>{t("Checkin illness")}<select data-testid="peki-checkin-illness" value={value.illness} onChange={(event) => onChange({ ...value, illness: event.target.value as CheckIn["illness"] })}>
      <option value="none">{t("Checkin illness none")}</option><option value="mild">{t("Checkin illness mild")}</option><option value="systemic">{t("Checkin illness systemic")}</option></select></label>
    <label className="peki-checkbox"><input type="checkbox" data-testid="peki-checkin-warning" checked={value.warningSigns} onChange={(event) => onChange({ ...value, warningSigns: event.target.checked })} /><span>{t("Checkin warning signs")}<small>{t("Checkin warning signs normal")}</small></span></label>
    <label className="peki-checkbox"><input type="checkbox" checked={value.medicalStop} onChange={(event) => onChange({ ...value, medicalStop: event.target.checked })} />{t("A doctor advised me not to run")}</label>
    {stop && <p role="alert" className="peki-checkin-alert" data-testid="peki-checkin-alert">{safetyText(value.warningSigns ? "stopEmergency" : "stopMedical")}</p>}
    {failed && <p role="alert">{t("Checkin not saved")}</p>}
  </fieldset>;
}
