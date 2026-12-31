import { tt } from "../../i18n/pekiTrainingCopy";
import type { ChangedUnit } from "./planChangeDetails";
import "./pekiTraining.css";

const SHOWN = 4;
/** Sessions of one plan change with their stored values before and after. Values that did not change are not listed. */
export function PekiChangeDetails({ units }: { units: readonly ChangedUnit[] }) {
  if (!units.length) return null;
  return <div className="peki-change-details" data-testid="peki-change-details"><small>{tt("changeUnits")}</small>
    <ul>{units.slice(0, SHOWN).map((unit, index) => <li key={index}><b>{unit.title}</b>{unit.state === "changed" ? null : <span> · {tt(unit.state)}</span>}
      {unit.fields.length > 0 && <dl>{unit.fields.map((f) => <div key={f.key}><dt>{tt(f.key)}</dt>
        <dd><span><small>{tt("before")}</small> {f.before ?? "—"}</span><span aria-hidden="true">→</span><span><small>{tt("after")}</small> <b>{f.after ?? "—"}</b></span></dd></div>)}</dl>}</li>)}</ul>
    {units.length > SHOWN ? <small>{tt("moreUnits", { count: units.length - SHOWN })}</small> : null}</div>;
}
