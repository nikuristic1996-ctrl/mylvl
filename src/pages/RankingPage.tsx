import { Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { CpButton, CpCard, CpPageTitle, CpSwitch, CpTabs } from "../components/cp/ui";
import { loadRunRanking, RankingUnavailableError, saveRankingVisibility, type RankingEntry, type RankingPeriod, type RunRanking } from "../features/ranking/runRanking.ts";
import "../features/ranking/ranking.css";
import { formatLocaleDate, formatLocaleNumber, t, tFormat } from "../i18n/i18n";
import { isCurrentSessionScope, isSessionChange, type SessionScope } from "../state/sessionScope.ts";

type State = { kind: "loading" | "error" | "unavailable" } | { kind: "ready"; ranking: RunRanking };
const date = (day: string, options: Intl.DateTimeFormatOptions) => formatLocaleDate(day + "T00:00:00Z", { ...options, timeZone: "UTC" });

function periodText({ period, from, to }: RunRanking): string {
  if (period === "global" || !from || !to) return t("All runs up to today");
  if (period === "month") return date(from, { month: "long", year: "numeric" });
  const short: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" };
  return `${date(from, short)} – ${date(to, short)}`;
}

function Row({ entry }: { entry: RankingEntry }) {
  const details = [tFormat("Level {level}", { level: formatLocaleNumber(entry.level) }), ...(entry.totalExp === null ? [] : [`${formatLocaleNumber(entry.totalExp)} EXP`])];
  return (
    <li className={"ranking-row" + (entry.rank <= 3 ? ` is-top is-top-${entry.rank}` : "") + (entry.me ? " is-me" : "")} data-testid="ranking-row">
      <span className="ranking-rank"><span className="sr-only">{t("Rank")} </span>{entry.rank}{entry.rank <= 3 && <Trophy size={14} aria-hidden="true" />}</span>
      <span className="ranking-person">
        <b>{entry.me ? tFormat("{name} (you)", { name: entry.name }) : entry.name}</b>
        <small>{details.join(" · ")}</small>
      </span>
      <strong>{formatLocaleNumber(entry.distanceKm, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km</strong>
    </li>
  );
}

/** Run ranking (order 83625): overall, current week, current month. Only people who agreed are listed. */
export function RankingPage({ scope }: { scope: SessionScope }) {
  const [period, setPeriod] = useState<RankingPeriod>("global");
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setState((before) => before.kind === "ready" && before.ranking.period === period ? before : { kind: "loading" });
    loadRunRanking(scope, period).then(
      (ranking) => { if (current) setState({ kind: "ready", ranking }); },
      (error) => { if (current && !isSessionChange(error)) setState({ kind: error instanceof RankingUnavailableError ? "unavailable" : "error" }); },
    );
    return () => { current = false; };
  }, [scope, period, attempt]);
  const setVisible = async (visible: boolean) => {
    setSaving(true);
    setSaveFailed(false);
    try {
      await saveRankingVisibility(scope, visible);
      if (isCurrentSessionScope(scope)) setAttempt((value) => value + 1);
    } catch (error) {
      if (!isSessionChange(error)) setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };
  const ranking = state.kind === "ready" ? state.ranking : null;
  return (
    <>
      <CpPageTitle title={t("Ranking")} />
      <CpTabs idPrefix="ranking" label={t("Ranking")} value={period} onChange={setPeriod}
        options={[{ value: "global", label: t("Global run") }, { value: "week", label: t("Week run") }, { value: "month", label: t("Month run") }]} />
      <div id="ranking-panel" role="tabpanel" aria-labelledby={`ranking-tab-${period}`} className="ranking-panel" aria-busy={state.kind === "loading"}>
        {state.kind === "loading" && <p className="cp-muted" role="status">{t("Loading ranking…")}</p>}
        {state.kind === "unavailable" && <CpCard><p className="ranking-text">{t("The ranking is not available yet.")}</p></CpCard>}
        {state.kind === "error" && <CpCard>
          <p className="ranking-text" role="alert">{t("The ranking could not be loaded.")}</p>
          <CpButton variant="secondary" size="sm" onClick={() => { setState({ kind: "loading" }); setAttempt((value) => value + 1); }}>{t("Try again")}</CpButton>
        </CpCard>}
        {ranking && <>
          <p className="cp-muted ranking-period">{periodText(ranking)}</p>
          {ranking.entries.length > 0
            ? <ol className="ranking-list">{ranking.entries.map((entry, index) => <Row key={index} entry={entry} />)}</ol>
            : <CpCard className="ranking-empty"><Trophy size={28} aria-hidden="true" /><b>{t("No runs yet")}</b>
                <p className="ranking-text">{t("As soon as a participant has a run in this period, it appears here.")}</p></CpCard>}
          {ranking.participating && ranking.entries.length > 0 && !ranking.entries.some((entry) => entry.me) &&
            <p className="cp-muted ranking-text">{t("You have no counted run in this period yet.")}</p>}
          <CpCard className="ranking-consent">
            <CpSwitch checked={ranking.participating} disabled={saving} onChange={(visible) => void setVisible(visible)} label={t("Show me in the ranking")} />
            <p className="ranking-text">{t("All signed-in users then see your avatar name, level, total EXP and run distances. Single activities, health data, training plans and your e-mail address stay private. You can switch this off at any time.")}</p>
            {saveFailed && <p className="ranking-text" role="alert">{t("The setting could not be saved. Try again.")}</p>}
          </CpCard>
        </>}
      </div>
    </>
  );
}
