import { Zap } from "lucide-react";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { formatLocaleNumber, t, tFormat } from "../i18n/i18n";

export function LevelCard({
  totalXp,
  level,
}: {
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
}) {
  const progress = (level.current / level.needed) * 100;
  return (
    <section className="panel level-card">
      <div className="level-top">
        <div>
          <div className="eyebrow">{t("YOUR JOURNEY")}</div>
          <h2>
            {t("Level")} <strong>{level.level}</strong>
          </h2>
          <p>{t("Every move adds up. Keep going.")}</p>
        </div>
        <div className="level-badge">
          <span>{t("LVL")}</span>
          <b>{level.level}</b>
        </div>
      </div>
      <div className="xp-labels">
        <span>
          <b>{formatLocaleNumber(level.current)}</b> XP
        </span>
        <span>
          {formatLocaleNumber(level.needed)} {t("XP to level {level}").replace("{level}", String(level.level + 1))}
        </span>
      </div>
      <div className="xp-track">
        <span style={{ width: `${Math.max(4, progress)}%` }} />
      </div>
      <div className="xp-foot">
        <span>
          <Zap size={14} fill="currentColor" /> {formatLocaleNumber(totalXp)} {t("total XP")}
          EXP
        </span>
        <span>{tFormat("Progress {percent}% complete", { percent: formatLocaleNumber(Math.round(progress)) })}</span>
      </div>
    </section>
  );
}
