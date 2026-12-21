import { CpButton } from "../../components/cp/ui";
import type { PekiProfile } from "../../../shared/domain/peki/pekiEngine.ts";
import { t, tFormat } from "../../i18n/i18n";
import { extraLoadDayCount, extraLoadSummary, type DayLabel } from "./extraLoads";

/**
 * Phase 9.5d.8b.1 (Running First, PO-D18/D19 C): optional additional loads.
 * - The plan form asks for running first; football and other sports sit in a collapsed, optional section.
 * - Existing entries are never deleted or ignored. A preview that uses them asks once whether they are still current.
 */
const DAYS = [1, 2, 3, 4, 5, 6, 0];
type LoadField = "footballDays" | "footballMatchDays" | "otherSportDays";

type FieldsProps = {
  form: PekiProfile;
  onChange: (next: PekiProfile) => void;
  dayLabel: DayLabel;
  open: boolean;
  onToggle: (open: boolean) => void;
  /** Football matches are a 2.x field; they stay visible whenever a value is stored, so nothing is hidden. */
  showMatches: boolean;
};

export function PekiExtraLoadFields({ form, onChange, dayLabel, open, onToggle, showMatches }: FieldsProps) {
  const count = extraLoadDayCount(form);
  const toggle = (field: LoadField, day: number, on: boolean) => {
    const values = form[field] ?? [];
    onChange({ ...form, [field]: on ? [...values, day] : values.filter((value) => value !== day) });
  };
  const dayBoxes = (field: LoadField) => <div className="peki-days">{DAYS.map((day) => <label key={day}>
    <input type="checkbox" checked={(form[field] ?? []).includes(day)} onChange={(event) => toggle(field, day, event.target.checked)} />{dayLabel(day)}</label>)}</div>;
  return <details className="peki-extra-loads" data-testid="peki-extra-loads" open={open} onToggle={(event) => onToggle((event.currentTarget as HTMLDetailsElement).open)}>
    <summary>{t("Additional regular training load (optional)")}{count > 0 ? <span className="cp-pill" data-testid="peki-extra-loads-count">{tFormat("{count} day(s) entered", { count })}</span> : null}</summary>
    <p className="peki-field-hint">{t("Only if you regularly do other demanding sport. Coach Peki plans no demanding run on these days or right next to them. They are not counted as running kilometres.")}</p>
    <fieldset><legend>{t("Football training days")}</legend>{dayBoxes("footballDays")}</fieldset>
    {(showMatches || (form.footballMatchDays ?? []).length > 0) && <fieldset data-testid="peki-builder-scientific"><legend>{t("Football matches")}</legend>{dayBoxes("footballMatchDays")}</fieldset>}
    <fieldset><legend>{t("Other sports (optional)")}</legend>
      <label>{t("Sport")}<input maxLength={80} value={form.otherSportLabel ?? ""} onChange={(event) => onChange({ ...form, otherSportLabel: event.target.value || undefined })} /></label>
      {dayBoxes("otherSportDays")}
    </fieldset>
  </details>;
}

type CheckProps = {
  profile: Pick<PekiProfile, LoadField | "otherSportLabel">;
  dayLabel: DayLabel;
  answered: boolean;
  onCurrent: () => void;
  /** Leaves the preview and opens the optional section of the form; nothing is changed or saved. */
  onEdit?: () => void;
};

/** D19 C: asked in a preview whenever stored additional loads shape it, until the user answered for these entries. */
export function PekiExtraLoadCheck({ profile, dayLabel, answered, onCurrent, onEdit }: CheckProps) {
  const lines = extraLoadSummary(profile, dayLabel);
  if (!lines.length) return null;
  return <section className="peki-extra-check" data-testid="peki-extra-load-check" aria-labelledby="peki-extra-check-title">
    <h3 id="peki-extra-check-title">{t("Your additional loads")}</h3>
    <ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul>
    <p>{t("These entries count as known additional load: Coach Peki plans no demanding run on these days or directly next to them. Are they still current?")}</p>
    {answered ? <p className="peki-ok" role="status" data-testid="peki-extra-load-confirmed">{t("Confirmed as current.")}</p>
      : <div className="peki-form-actions">
        <CpButton size="sm" onClick={onCurrent} data-testid="peki-extra-load-current">{t("Yes, still current")}</CpButton>
        {onEdit ? <CpButton size="sm" variant="secondary" onClick={onEdit} data-testid="peki-extra-load-edit">{t("Change entries")}</CpButton> : null}
      </div>}
  </section>;
}
