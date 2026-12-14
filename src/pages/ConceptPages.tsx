import { Lock, Trophy, UserPlus } from "lucide-react";
import { useState } from "react";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { CharacterThumb } from "../components/cp/Character";
import { CoachPeki } from "../components/cp/CoachPeki";
import { CpCard, CpConceptBadge, CpPageTitle, CpTabs } from "../components/cp/ui";
import { formatLocaleNumber, t, tFormat } from "../i18n/i18n";
import type { Avatar } from "../state/appData.ts";

/**
 * Feed and Ranking (Phase 8.2): visual direction of the Stitch concept screens, clearly marked as not yet
 * available. No profiles, friends, likes, ranks or activities of other people are shown or invented; the
 * placeholders are empty skeletons. No social data, permissions or notifications exist behind them.
 */
function ConceptNotice({ text }: { text: string }) {
  return (
    <CpCard className="cp-concept-intro" aria-label={t("Not available yet")}>
      <CoachPeki size={64} variant="portrait" />
      <div>
        <b style={{ fontFamily: "var(--cp-font-display)" }}>{t("Coming later")}</b>
        <p className="cp-muted" style={{ margin: "4px 0 0", fontSize: 14 }}>{text}</p>
      </div>
    </CpCard>
  );
}

function SkeletonPost() {
  return (
    <CpCard className="cp-concept-card" as="article" aria-hidden="true">
      <div className="cp-skeleton-row">
        <span className="cp-skeleton is-avatar" />
        <div style={{ flex: 1, display: "grid", gap: 6 }}>
          <span className="cp-skeleton" style={{ width: "40%" }} />
          <span className="cp-skeleton" style={{ width: "25%", height: 9 }} />
        </div>
      </div>
      <div className="cp-card" style={{ marginTop: 12, background: "var(--cp-card-low)" }}>
        <span className="cp-skeleton" style={{ width: "55%" }} />
        <span className="cp-skeleton" style={{ width: "35%", height: 9, display: "block", marginTop: 8 }} />
      </div>
    </CpCard>
  );
}

export function FeedPage() {
  return (
    <>
      <CpPageTitle
        title={<>{t("Feed")} <CpConceptBadge /></>}
        action={<div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="cp-icon-button is-concept" disabled aria-label={t("Add friends (not available yet)")}><UserPlus size={18} /></button>
          <button type="button" className="cp-icon-button is-concept" disabled aria-label={t("Privacy settings (not available yet)")}><Lock size={18} /></button>
        </div>}
      />
      <ConceptNotice text={t("The feed will show activities and level-ups of friends you choose. It is a design concept: there are no friends, posts or likes in CP yet.")} />
      <div className="cp-stack" style={{ marginTop: 12 }}>
        <SkeletonPost />
        <SkeletonPost />
      </div>
    </>
  );
}

type Board = "friends" | "week" | "season" | "global";
export function RankingPage({ avatar, totalXp, level }: { avatar: Avatar; totalXp: number; level: ReturnType<typeof levelForXp> }) {
  const [board, setBoard] = useState<Board>("friends");
  return (
    <>
      <CpPageTitle title={<>{t("Ranking")} <CpConceptBadge /></>} />
      <CpTabs
        idPrefix="ranking"
        label={t("Ranking")}
        value={board}
        onChange={setBoard}
        options={[{ value: "friends", label: t("Friends") }, { value: "week", label: t("Week") }, { value: "season", label: t("Season") }, { value: "global", label: t("Global") }]}
      />
      <div id="ranking-panel" role="tabpanel" aria-labelledby={`ranking-tab-${board}`}>
        <div className="cp-podium" aria-hidden="true">
          <div><span className="cp-skeleton is-avatar" /><span className="cp-skeleton" style={{ width: "70%" }} />#2</div>
          <div className="is-first"><Trophy size={20} color="var(--cp-secondary)" /><span className="cp-skeleton is-avatar" /><span className="cp-skeleton" style={{ width: "70%" }} />#1</div>
          <div><span className="cp-skeleton is-avatar" /><span className="cp-skeleton" style={{ width: "70%" }} />#3</div>
        </div>
        <div className="cp-ranking-self" aria-label={t("Your own values")}>
          <b aria-label={t("No rank yet")}>–</b>
          <CharacterThumb avatar={avatar} size={40} />
          <div>
            <b>{tFormat("{name} (you)", { name: avatar.name || t("Your avatar") })}</b>
            <small style={{ display: "block" }}>{tFormat("Level {level}", { level: formatLocaleNumber(level.level) })}</small>
          </div>
          <strong>{formatLocaleNumber(totalXp)} EXP</strong>
        </div>
        <ConceptNotice text={t("Rankings with friends, weekly and seasonal leaderboards are planned. Only your own level and EXP are real; there are no other participants or ranks yet.")} />
      </div>
    </>
  );
}
