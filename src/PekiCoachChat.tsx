import { t } from "./i18n";
import { useLanguage } from "./i18nProvider";

export function PekiCoachChat() {
  const { locale } = useLanguage();
  return <section className="panel peki-box peki-ai-preview" aria-labelledby="peki-ai-title" data-locale={locale}>
    <div className="peki-builder-head">
      <div>
        <div className="eyebrow">{t("PEKI AI coach preview")}</div>
        <h2 id="peki-ai-title">{t("AI coaching is not active yet.")}</h2>
      </div>
      <span className="peki-ai-state" role="status">{t("AI coaching is not active yet.")}</span>
    </div>
    <p>{t("No external AI service is configured. No training or health data is sent off-device.")}</p>
    <div className="peki-ai-context-separation">
      <span>{t("Scientific evidence, individual training data, and general coaching advice will be kept separate.")}</span>
      <span>{t("Only trusted, current measurements may be used as reliable individual context. Estimated or older data is marked as context only.")}</span>
      <span>{t("Missing or uncertain information is never invented.")}</span>
    </div>
    <label htmlFor="peki-ai-question">{t("Ask PEKI a training question")}</label>
    <textarea id="peki-ai-question" disabled aria-describedby="peki-ai-description" placeholder={t("Chat is unavailable until an AI provider is explicitly reviewed and configured.")} />
    <p id="peki-ai-description">{t("AI answers will not change your saved plan or award EXP.")}</p>
    <button className="secondary-button" type="button" disabled>{t("Send question")}</button>
  </section>;
}
