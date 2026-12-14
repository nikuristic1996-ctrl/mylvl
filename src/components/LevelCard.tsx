import { Zap } from "lucide-react";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { formatLocaleNumber, t, tFormat } from "../i18n/i18n";
import { CpProgress } from "./cp/ui";

/** Permanent level and EXP progress (CP style, Phase 8.2); values come from the shared level rules. */
export function LevelCard({
  totalXp,
  level,
}: {
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
}) {
  const progress = (level.current / level.needed) * 100;
  return (
    <section className="panel level-card cp-card" aria-label={t("Level")}>
      <div className="cp-hero-top">
        <div>
          <div className="cp-eyebrow">{t("Permanent level")}</div>
          <h2 style={{ fontSize: 26, margin: "2px 0 0" }}>{t("Level")} <strong style={{ color: "var(--cp-primary)" }}>{level.level}</strong></h2>
        </div>
        <span className="cp-pill"><Zap size={12} /> {formatLocaleNumber(totalXp)} {t("total XP")}</span>
      </div>
      <div className="cp-progress-row">
        <span><b>{formatLocaleNumber(level.current)}</b> / {formatLocaleNumber(level.needed)} EXP</span>
        <span className="cp-muted">{t("XP to level {level}").replace("{level}", String(level.level + 1))}</span>
      </div>
      <CpProgress value={level.current} max={level.needed} label={tFormat("Progress {percent}% complete", { percent: formatLocaleNumber(Math.round(progress)) })} />
      <div className="cp-progress-row cp-muted" style={{ fontSize: 12 }}>
        <span>{t("Every move adds up. Keep going.")}</span>
        <span>{tFormat("Progress {percent}% complete", { percent: formatLocaleNumber(Math.round(progress)) })}</span>
      </div>
    </section>
  );
}
