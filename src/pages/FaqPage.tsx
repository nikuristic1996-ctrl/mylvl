import { ChevronDown, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { CpChips, CpSubHeader } from "../components/cp/ui";
import { t, type TranslationKey } from "../i18n/i18n";

type Topic = "exp" | "camera" | "coach" | "data";
type Entry = { topic: Topic; question: TranslationKey; answer: TranslationKey };

/**
 * FAQ & knowledge (Phase 8.2, Stitch "FAQ & Wissensbibliothek"). Answers describe only what CP really does
 * today; they are taken from the implemented rules (shared/domain/exp/gameEngine.ts, camera validation,
 * docs/PEKI_ADAPTIVE_AUTO_APPLY.md) and existing in-app texts. The Stitch sample texts (challenge bonuses,
 * ACWR, VO₂max) are not used. The scientific knowledge library follows in a later phase.
 */
const ENTRIES: Entry[] = [
  { topic: "exp", question: "How is EXP calculated?", answer: "faq.exp.calculation" },
  { topic: "exp", question: "Why do manual entries earn no EXP?", answer: "faq.exp.manual" },
  { topic: "exp", question: "What is the difference between level and season?", answer: "faq.exp.seasons" },
  { topic: "camera", question: "How does camera recognition work?", answer: "faq.camera.how" },
  { topic: "camera", question: "Why do I enter my repetitions myself?", answer: "faq.camera.selfEntry" },
  { topic: "coach", question: "When does Coach Peki adapt my plan?", answer: "faq.coach.adapt" },
  { topic: "coach", question: "How reliable are the race forecasts?", answer: "faq.coach.forecast" },
  { topic: "data", question: "What happens to my screenshots?", answer: "faq.data.screenshots" },
  { topic: "data", question: "Do Garmin imports earn EXP?", answer: "faq.data.garmin" },
];
const topicLabels: Record<Topic, TranslationKey> = { exp: "EXP & level", camera: "Camera", coach: "Coach Peki", data: "Data & import" };
const topicTone: Record<Topic, string> = { exp: "", camera: "is-coral", coach: "", data: "is-indigo" };

export function FaqPage() {
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<"all" | Topic>("all");
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return ENTRIES.filter((entry) => (topic === "all" || entry.topic === topic)
      && (!needle || `${t(entry.question)} ${t(entry.answer)}`.toLocaleLowerCase().includes(needle)));
  }, [query, topic]);
  return (
    <>
      <CpSubHeader title={t("FAQ & knowledge")} back="/menu" backLabel={t("Back to menu")} />
      <label className="cp-search">
        <Search size={18} />
        <span className="sr-only">{t("Search topic or keyword")}</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search topic or keyword…")} />
      </label>
      <div style={{ marginTop: 12 }}>
        <CpChips value={topic} onChange={setTopic} label={t("Topics")} options={[{ value: "all", label: t("All") }, ...(Object.keys(topicLabels) as Topic[]).map((key) => ({ value: key, label: t(topicLabels[key]) }))]} />
      </div>
      <div className="cp-faq">
        {visible.map((entry) => (
          <details key={entry.question}>
            <summary>
              <span><small className={topicTone[entry.topic]}>{t(topicLabels[entry.topic])}</small><b>{t(entry.question)}</b></span>
              <ChevronDown size={20} />
            </summary>
            <p>{t(entry.answer)}</p>
          </details>
        ))}
        {visible.length === 0 && <div className="empty-state" role="status">{t("No matching answer found.")}</div>}
      </div>
      <p className="cp-muted" style={{ fontSize: 12, marginTop: 16 }}>{t("The scientific knowledge library with sources follows in a later version.")}</p>
    </>
  );
}
