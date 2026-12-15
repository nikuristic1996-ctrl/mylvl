import { Check, ChevronDown, ListFilter } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { ActivityType } from "../../../shared/domain/activity/activity.ts";
import { t, tFormat, type TranslationKey } from "../../i18n/i18n";
import { ActivityTypeIcon } from "./activityIcons";

/**
 * Activity type filter (Phase 9.4b): a compact dropdown with one checkbox per activity type, so several
 * types can be combined. "All activities" clears the selection. Native checkboxes keep keyboard, touch and
 * screen-reader support; Escape and a tap outside close the list, Escape returns focus to the button.
 */
export function ActivityTypeFilter({ value, options, onChange }: { value: readonly ActivityType[]; options: readonly ActivityType[]; onChange: (types: ActivityType[]) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const focusOut = (event: FocusEvent) => { if (event.relatedTarget && !root.current?.contains(event.relatedTarget as Node)) setOpen(false); };
    const node = root.current;
    document.addEventListener("pointerdown", outside);
    node?.addEventListener("focusout", focusOut);
    return () => { document.removeEventListener("pointerdown", outside); node?.removeEventListener("focusout", focusOut); };
  }, [open]);
  const label = (type: ActivityType) => t(type as TranslationKey);
  const summary = value.length === 0 ? t("All activities") : value.length === 1 ? label(value[0]) : tFormat("{count} activity types", { count: value.length });
  const toggle = (type: ActivityType) => onChange(value.includes(type) ? value.filter((item) => item !== type) : options.filter((item) => item === type || value.includes(item)));
  return (
    <div
      ref={root}
      className={`cp-type-filter${open ? " is-open" : ""}`}
      onKeyDown={(event) => { if (event.key === "Escape" && open) { event.stopPropagation(); setOpen(false); button.current?.focus(); } }}
    >
      <button
        ref={button}
        type="button"
        className="cp-filter-field cp-type-filter-button"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${t("Filter by type")}: ${summary}`}
        onClick={() => setOpen(!open)}
      >
        <ListFilter size={15} aria-hidden="true" />
        <span>{summary}</span>
        {value.length > 0 && <b className="cp-type-filter-count" aria-hidden="true">{value.length}</b>}
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <fieldset id={listId} className="cp-type-filter-list">
          <legend className="sr-only">{t("Filter by type")}</legend>
          <label className="cp-type-filter-option is-all">
            <input type="checkbox" checked={value.length === 0} onChange={() => onChange([])} />
            <span className="cp-type-filter-check" aria-hidden="true"><Check size={13} /></span>
            <span>{t("All activities")}</span>
          </label>
          {options.map((type) => (
            <label className="cp-type-filter-option" key={type}>
              <input type="checkbox" checked={value.includes(type)} onChange={() => toggle(type)} />
              <span className="cp-type-filter-check" aria-hidden="true"><Check size={13} /></span>
              <span className="cp-type-filter-icon"><ActivityTypeIcon type={type} size={16} /></span>
              <span>{label(type)}</span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
