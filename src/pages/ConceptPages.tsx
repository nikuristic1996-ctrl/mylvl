import { Lock, UserPlus } from "lucide-react";
import { CoachPeki } from "../components/cp/CoachPeki";
import { CpCard, CpConceptBadge, CpPageTitle } from "../components/cp/ui";
import { t } from "../i18n/i18n";

/**
 * Feed (Phase 8.2): visual direction of the Stitch concept screen, clearly marked as not yet
 * available. No profiles, friends, likes or activities of other people are shown or invented; the
 * placeholders are empty skeletons. No social data, permissions or notifications exist behind them.
 */
function ConceptNotice({ text }: { text: string }) {
  return (
    <CpCard className="cp-concept-intro" aria-label={t("Not available yet")}>
      <CoachPeki size={64} variant="portrait" />
      <div>
        <b className="cp-concept-title">{t("Coming later")}</b>
        <p className="cp-muted cp-concept-text">{text}</p>
      </div>
    </CpCard>
  );
}

function SkeletonPost() {
  return (
    <CpCard className="cp-concept-card" as="article" aria-hidden="true">
      <div className="cp-skeleton-row">
        <span className="cp-skeleton is-avatar" />
        <div className="cp-skeleton-lines">
          <span className="cp-skeleton is-w40" />
          <span className="cp-skeleton is-w25 is-thin" />
        </div>
      </div>
      <div className="cp-card cp-skeleton-body">
        <span className="cp-skeleton is-w55" />
        <span className="cp-skeleton is-w35 is-thin" />
      </div>
    </CpCard>
  );
}

export function FeedPage() {
  return (
    <>
      <CpPageTitle
        title={<>{t("Feed")} <CpConceptBadge /></>}
        action={<div className="cp-concept-actions">
          <button type="button" className="cp-icon-button is-concept" disabled aria-label={t("Add friends (not available yet)")}><UserPlus size={18} /></button>
          <button type="button" className="cp-icon-button is-concept" disabled aria-label={t("Privacy settings (not available yet)")}><Lock size={18} /></button>
        </div>}
      />
      <ConceptNotice text={t("The feed will show activities and level-ups of friends you choose. It is a design concept: there are no friends, posts or likes in CP yet.")} />
      <div className="cp-stack cp-concept-stack">
        <SkeletonPost />
        <SkeletonPost />
      </div>
    </>
  );
}
