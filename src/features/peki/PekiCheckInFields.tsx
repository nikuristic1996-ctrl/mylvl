import { useRef } from "react";
import type { PekiReadiness } from "../../../shared/domain/peki/pekiEngine.ts";
import { t } from "../../i18n/i18n";

/**
 * The short check-in of the scientific cards (upgrade / plan check, Package 3 progression, Package 4 paces). The server
 * evaluates it (S5 safety order); without a current check-in it never offers more load or faster paces.
 */
export type CheckIn = { recovery: NonNullable<PekiReadiness["recovery"]> | ""; complaints: NonNullable<PekiReadiness["complaints"]>; warningSigns: boolean; medicalStop: boolean };
export const emptyCheckIn: CheckIn = { recovery: "", complaints: "none", warningSigns: false, medicalStop: false };
/** A check-in counts only when it has an answer; warning signs or a medical stop always count (S5 safety order). */
export const checkInToReadiness = (c: CheckIn, now: string): PekiReadiness | undefined =>
  c.recovery || c.warningSigns || c.medicalStop || c.complaints !== "none"
    ? { reportedAt: now, ...(c.recovery ? { recovery: c.recovery } : {}), complaints: c.complaints, warningSigns: c.warningSigns, medicalStop: c.medicalStop } : undefined;
/** Request payload (the server sets the time itself); undefined without an answer. */
export function checkInPayload(c: CheckIn): Record<string, unknown> | undefined {
  const readiness = checkInToReadiness(c, "");
  if (!readiness) return undefined;
  const check = { recovery: readiness.recovery, complaints: readiness.complaints, warningSigns: readiness.warningSigns, medicalStop: readiness.medicalStop };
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

export function PekiCheckInFields({ value, onChange, disabled }: { value: CheckIn; onChange: (next: CheckIn) => void; disabled?: boolean }) {
  return <fieldset className="peki-checkin" data-testid="peki-checkin" disabled={disabled}><legend>{t("Short check-in")}</legend>
    <label>{t("How do you feel today?")}<select data-testid="peki-checkin-recovery" value={value.recovery} onChange={(event) => onChange({ ...value, recovery: event.target.value as CheckIn["recovery"] })}>
      <option value="">{t("No answer")}</option><option value="fresh">{t("Fresh")}</option><option value="normal">{t("Normal")}</option><option value="tired">{t("Tired")}</option><option value="very_tired">{t("Very tired")}</option></select></label>
    <label>{t("Complaints")}<select data-testid="peki-checkin-complaints" value={value.complaints} onChange={(event) => onChange({ ...value, complaints: event.target.value as CheckIn["complaints"] })}>
      <option value="none">{t("None")}</option><option value="mild">{t("Mild, running is not affected")}</option><option value="affects_running">{t("Affects running")}</option></select></label>
    <label className="peki-checkbox"><input type="checkbox" data-testid="peki-checkin-warning" checked={value.warningSigns} onChange={(event) => onChange({ ...value, warningSigns: event.target.checked })} />{t("Chest pain, shortness of breath, dizziness or fainting")}</label>
    <label className="peki-checkbox"><input type="checkbox" checked={value.medicalStop} onChange={(event) => onChange({ ...value, medicalStop: event.target.checked })} />{t("A doctor advised me not to run")}</label>
  </fieldset>;
}
