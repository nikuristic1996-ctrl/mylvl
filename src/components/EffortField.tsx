import { t } from "../i18n/i18n";

/** Voluntary effort of a run (RPE 1–10, same scale as the plan feedback). Empty stays unknown. */
export function EffortField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="field-label">
      {t("Effort (RPE)")} <span className="optional">{t("OPTIONAL")}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t("Not specified")}</option>
        {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((n) => <option key={n} value={n}>{n}{n === "1" ? ` · ${t("very easy")}` : n === "10" ? ` · ${t("maximal")}` : ""}</option>)}
      </select>
    </label>
  );
}
