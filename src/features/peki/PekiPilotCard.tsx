import { CpButton, CpCard } from "../../components/cp/ui";
import { t } from "../../i18n/i18n";
import { PekiHealthNotice } from "./PekiHealthCard";

type Props = { optedIn: boolean; busy: boolean; onChange: (optIn: boolean) => void };

/**
 * Phase 9.5d.5: explicit opt-in to the scientific Coach Peki pilot. Only shown when the server reports the global
 * pilot mode AND a grant for this account (set by the service role, never by the browser). Joining and leaving only
 * change the user's own consent; leaving does not change any saved plan (no automatic downgrade).
 */
export function PekiPilotCard({ optedIn, busy, onChange }: Props) {
  return <CpCard aria-labelledby="peki-pilot-title" className="peki-pilot-card" data-testid="peki-pilot-card">
    <h3 id="peki-pilot-title">{t("Pilot: new training logic")}</h3>
    <p>{t("Your account was invited to test the new Coach Peki training logic (version 2.0.0). New plans and plan checks are then calculated and checked on the server.")}</p>
    <p className="cp-muted">{t("Pilot: the new training logic is not generally released and not clinically validated. You can leave at any time; your saved plan stays as it is.")}</p>
    {!optedIn && <PekiHealthNotice />}
    {optedIn
      ? <CpButton variant="secondary" disabled={busy} onClick={() => onChange(false)} data-testid="peki-pilot-leave">{t("Leave pilot")}</CpButton>
      : <CpButton disabled={busy} onClick={() => onChange(true)} data-testid="peki-pilot-join">{t("Join pilot")}</CpButton>}
  </CpCard>;
}
