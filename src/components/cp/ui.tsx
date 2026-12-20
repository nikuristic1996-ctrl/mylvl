import { ArrowLeft, Check, Info, LoaderCircle, X } from "lucide-react";
import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import { t } from "../../i18n/i18n";

/** Shared CP – Coach Peki building blocks (Phase 8.2). Styles: src/styles/cp.css. */

export function CpCard({ children, className = "", as: Tag = "section", ...rest }: { children: ReactNode; className?: string; as?: "section" | "div" | "article"; "aria-labelledby"?: string; "aria-label"?: string; id?: string; "data-testid"?: string; "data-home-section"?: string }) {
  return <Tag className={`cp-card ${className}`.trim()} {...rest}>{children}</Tag>;
}

export type CpButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type CpButtonSize = "sm" | "md" | "lg";

function cpButtonClass(variant: CpButtonVariant, size: CpButtonSize, block: boolean, className: string) {
  return ["cp-button", `cp-button--${variant}`, `cp-button--${size}`, block ? "cp-button--block" : "", className].filter(Boolean).join(" ");
}

/**
 * Shared button (Phase 9.5b). primary = coral main action (design system: CTAs), secondary = tonal surface,
 * ghost = text-style action, danger = destructive action. Sizes: sm 36 px, md 44 px, lg 54 px (touch targets ≥ 36 px).
 * `loading` keeps the label for screen readers, shows a spinner, sets `aria-busy` and blocks repeated clicks. The
 * default `type` is "button" so a button never submits a form by accident; pass `type="submit"` explicitly.
 */
export function CpButton({ variant = "primary", size = "md", block = false, loading = false, icon, children, className = "", disabled, type = "button", ...rest }:
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> & { variant?: CpButtonVariant; size?: CpButtonSize; block?: boolean; loading?: boolean; icon?: ReactNode; type?: "button" | "submit" | "reset" }) {
  return (
    <button {...rest} type={type} className={cpButtonClass(variant, size, block, className)} disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading ? <LoaderCircle size={18} className="cp-button-spinner" aria-hidden="true" /> : icon ? <span className="cp-button-icon" aria-hidden="true">{icon}</span> : null}
      <span className="cp-button-label">{children}</span>
    </button>
  );
}

/** Navigation styled as a CpButton (a real link, so it keeps link semantics, middle-click and deep links). */
export function CpButtonLink({ to, variant = "primary", size = "md", block = false, icon, children, className = "", ...rest }:
  { to: string; variant?: CpButtonVariant; size?: CpButtonSize; block?: boolean; icon?: ReactNode; children: ReactNode; className?: string; "aria-label"?: string; "data-testid"?: string }) {
  return (
    <Link to={to} className={cpButtonClass(variant, size, block, className)} {...rest}>
      {icon ? <span className="cp-button-icon" aria-hidden="true">{icon}</span> : null}
      <span className="cp-button-label">{children}</span>
    </Link>
  );
}

export function CpStat({ label, value, tone = "default", detail }: { label: string; value: ReactNode; tone?: "default" | "mint" | "coral" | "muted"; detail?: ReactNode }) {
  return (
    <div className={`cp-stat cp-tone-${tone}`}>
      <span className="cp-stat-label">{label}</span>
      <strong className="cp-stat-value">{value}</strong>
      {detail ? <small className="cp-stat-detail">{detail}</small> : null}
    </div>
  );
}

/** Mint progress bar; `label` names it for screen readers. */
export function CpProgress({ value, max, label, striped = true, tone = "mint" }: { value: number; max: number; label: string; striped?: boolean; tone?: "mint" | "coral" }) {
  const percent = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className={`cp-progress cp-progress-${tone}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
      <span className={striped ? "is-striped" : undefined} style={{ width: `${percent}%` }} />
    </div>
  );
}

export type WeekDot = { key: string; label: string; state: "done" | "today" | "planned" | "missed" | "empty"; title?: string; today?: boolean; note?: string };
/**
 * Seven-day row (Mo–So) with done/today/planned markers, as in the Stitch home and coach screens.
 * Phase 9.5e: with `onSelect` every day is a toggle button (aria-pressed) that selects the day shown in `controls`.
 */
export function CpWeekDots({ days, label, selected, onSelect, controls }: { days: WeekDot[]; label: string; selected?: string; onSelect?: (key: string) => void; controls?: string }) {
  return (
    <ol className={"cp-week-dots" + (onSelect ? " is-selectable" : "")} aria-label={label}>
      {days.map((day) => {
        const content = <>
          <span className="cp-week-dot" aria-hidden="true">{day.state === "done" ? <Check size={12} strokeWidth={3} /> : day.state === "missed" ? <X size={12} strokeWidth={3} /> : null}</span>
          <small>{day.label}</small>
          {day.note ? <em className="cp-week-dot-note" aria-hidden="true">{day.note}</em> : null}
          <span className="sr-only">{day.title ?? day.state}</span>
        </>;
        return (
          <li key={day.key} className={`is-${day.state}` + (selected === day.key ? " is-selected" : "")} title={day.title} data-today={day.today ? "" : undefined} aria-current={day.today ? "date" : undefined}>
            {onSelect ? <button type="button" className="cp-week-dot-button" aria-pressed={selected === day.key} aria-controls={controls} onClick={() => onSelect(day.key)}>{content}</button> : content}
          </li>
        );
      })}
    </ol>
  );
}

/** Marks a feature that is designed but not implemented yet (Feed, Ranking, streaks, challenges …). */
export function CpConceptBadge({ children }: { children?: ReactNode }) {
  return <span className="cp-concept-badge">{children ?? t("Concept")}</span>;
}

export function CpSectionTitle({ title, action, id }: { title: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="cp-section-title">
      <h2 id={id}>{title}</h2>
      {action}
    </div>
  );
}

/** Title row of a sub page with a back link (Stitch: arrow + title + optional action on the right). */
export function CpSubHeader({ title, back, backLabel, action, eyebrow, detail }: { title: ReactNode; back: string; backLabel: string; action?: ReactNode; eyebrow?: ReactNode; detail?: ReactNode }) {
  return (
    <div className="cp-subheader">
      <Link to={back} className="cp-icon-button" aria-label={backLabel}><ArrowLeft size={20} /></Link>
      <div className="cp-subheader-title">
        {eyebrow ? <small>{eyebrow}</small> : null}
        <h1>{title}</h1>
        {detail ? <p className="cp-subheader-detail">{detail}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function CpPageTitle({ title, eyebrow, action, detail }: { title: ReactNode; eyebrow?: ReactNode; action?: ReactNode; detail?: ReactNode }) {
  return (
    <div className="cp-page-title">
      <div>
        {eyebrow ? <div className="cp-eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {detail ? <p>{detail}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Horizontal, scrollable chip row; each chip is a toggle button (aria-pressed). */
export function CpChips<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ value: T; label: string }>; onChange: (value: T) => void; label: string }) {
  return (
    <div className="cp-chips" role="group" aria-label={label}>
      {options.map((option) => (
        <button type="button" key={option.value} className={option.value === value ? "is-on" : undefined} aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Segmented tabs (Stitch tabs-horizontal) with the WAI-ARIA tab pattern: only the selected tab is in the tab order;
 * Arrow Left/Right (wrapping), Home and End move the focus and select the tab (automatic activation, Phase 8.4d).
 */
export function CpTabs<T extends string>({ value, options, onChange, label, idPrefix, className }: { value: T; options: Array<{ value: T; label: string; disabled?: boolean; icon?: ReactNode }>; onChange: (value: T) => void; label: string; idPrefix: string; className?: string }) {
  const enabled = options.filter((option) => !option.disabled);
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = enabled.findIndex((option) => option.value === value);
    const target = event.key === "ArrowRight" ? enabled[(index + 1) % enabled.length]
      : event.key === "ArrowLeft" ? enabled[(index - 1 + enabled.length) % enabled.length]
      : event.key === "Home" ? enabled[0] : event.key === "End" ? enabled[enabled.length - 1] : undefined;
    if (!target) return;
    event.preventDefault();
    onChange(target.value);
    event.currentTarget.querySelector<HTMLButtonElement>(`#${CSS.escape(`${idPrefix}-tab-${target.value}`)}`)?.focus();
  }
  return (
    <div className={"cp-tabs" + (className ? " " + className : "")} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((option) => (
        <button
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${option.value}`}
          aria-controls={`${idPrefix}-panel`}
          key={option.value}
          aria-selected={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          disabled={option.disabled}
          className={option.value === value ? "is-on" : undefined}
          onClick={() => onChange(option.value)}
        >
          {option.icon ? <span className="cp-tab-icon" aria-hidden="true">{option.icon}</span> : null}
          <span className="cp-tab-label">{option.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Phase 8.4d: explanations, methods and limits behind a small info disclosure. Safety notes and important limits
 * are never put in here; they stay visible.
 */
export function CpInfo({ label, children, className, showLabel = false, testId }: { label: string; children: ReactNode; className?: string; showLabel?: boolean; testId?: string }) {
  return (
    <details className={"cp-info" + (className ? " " + className : "")} data-testid={testId}>
      <summary aria-label={showLabel ? undefined : label} title={label}>
        <Info size={15} aria-hidden="true" />
        {showLabel ? <span>{label}</span> : null}
      </summary>
      <div className="cp-info-body">{children}</div>
    </details>
  );
}

/** Phase 8.4d: an on/off switch. A native checkbox with role="switch", so labels, keyboard and forms keep working. */
export function CpSwitch({ checked, onChange, label, disabled, id }: { checked: boolean; onChange: (value: boolean) => void; label: ReactNode; disabled?: boolean; id?: string }) {
  return (
    <label className={"cp-switch" + (disabled ? " is-disabled" : "")}>
      <input type="checkbox" role="switch" id={id} checked={checked} disabled={disabled} onChange={(event) => onChange(event.currentTarget.checked)} />
      <span className="cp-switch-track" aria-hidden="true"><span className="cp-switch-thumb" /></span>
      <span className="cp-switch-label">{label}</span>
    </label>
  );
}
