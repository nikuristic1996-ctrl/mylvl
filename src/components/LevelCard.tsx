import { Zap } from "lucide-react";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { formatLocaleNumber, t, tFormat } from "../i18n/i18n";
import { CpProgress } from "./cp/ui";

/**
 * Permanent level and EXP progress; values come from the shared level rules.
 * Phase 9.5g: level and total EXP are the most prominent figures of the progress page; no slogan, no inline styles.
 */
export function LevelCard({
  totalXp,
  level,
  weekXp,
}: {
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
  /** Permanent EXP of the last 7 days (server ledger; labelled as such, not as the calendar week). Omitted while unknown. */
  weekXp?: number | null;
}) {
  const percent = level.needed > 0 ? Math.round((level.current / level.needed) * 100) : 0;
  return (
    <section className="cp-card progress-hero" aria-label={t("Permanent level")}>
      <div className="progress-hero-top">
        <div className="progress-hero-level">
          <span className="progress-label">{t("Permanent level")}</span>
          <h2>{t("Level")} <strong>{formatLocaleNumber(level.level)}</strong></h2>
        </div>
        <div className="progress-hero-total">
          <span className="progress-label">{t("Total EXP")}</span>
          <strong className="progress-exp"><Zap size={16} aria-hidden="true" /><span>{formatLocaleNumber(totalXp)}</span> EXP</strong>
        </div>
      </div>
      <CpProgress value={level.current} max={level.needed} label={tFormat("Progress {percent}% complete", { percent: formatLocaleNumber(percent) })} />
      <div className="progress-hero-row">
        <span><b>{formatLocaleNumber(level.current)}</b> / {formatLocaleNumber(level.needed)} EXP</span>
        <span>{tFormat("{exp} EXP to level {level}", { exp: formatLocaleNumber(Math.max(0, level.needed - level.current)), level: formatLocaleNumber(level.level + 1) })}</span>
      </div>
      {weekXp != null && (
        <p className="progress-hero-week">{t("Last 7 days")} <b className="progress-exp">+{formatLocaleNumber(weekXp)} EXP</b></p>
      )}
    </section>
  );
}
