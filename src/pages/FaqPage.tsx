import { BookOpen, ChartLine, ChevronDown, ChevronRight, ExternalLink, FlaskConical, Footprints, ImageUp, Medal, Search, ShieldCheck, Sparkles, Webcam, Wrench, X, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ACTIVITY_RULES_V1, ACTIVITY_TYPES, permanentXpThreshold, XP_RULES_VERSION, type ActivityType } from "../../shared/domain/exp/gameEngine.ts";
import { PEKI_SOURCES } from "../../shared/domain/peki/pekiKnowledge.ts";
import { CpSubHeader } from "../components/cp/ui";
import {
  KNOWLEDGE_ARTICLES, KNOWLEDGE_CATEGORIES, KNOWLEDGE_FAQ, pick,
  type KnowledgeArticle, type KnowledgeBasis, type KnowledgeCategoryId, type KnowledgeFaq, type KnowledgeSectionKind,
} from "../features/knowledge/knowledgeContent";
import "../features/knowledge/knowledge.css";
import { t, tFormat, type TranslationKey } from "../i18n/i18n";
import { useLanguage } from "../i18n/i18nProvider";

/**
 * FAQ & knowledge library (Phase 8.5). Content lives in src/features/knowledge/knowledgeContent.ts and is only
 * bundled with this lazy page. State is kept in the URL so every view can be linked:
 *   /faq                      library start (search, categories, featured articles)
 *   /faq?q=…                  search across questions, answers, titles and article text
 *   /faq?cat=<category>       one category: compact FAQ + articles
 *   /faq?cat=…&faq=<id>       category with one answer opened
 *   /faq?article=<id>         one article with progressive disclosure and sources
 * The EXP table and level steps are generated from shared/domain/exp/gameEngine.ts, never typed by hand.
 */
const CATEGORY_ICONS: Record<KnowledgeCategoryId, LucideIcon> = {
  // Icons used only here, so no extra shared icon chunk is split off other lazy pages (Phase 8.5 perf check).
  coach: Sparkles, training: Footprints, forecast: ChartLine, exp: Medal, camera: Webcam, import: ImageUp, privacy: ShieldCheck,
};
const SECTION_ORDER: readonly KnowledgeSectionKind[] = ["meaning", "why", "cp", "example", "limits"];
const SECTION_TITLES: Record<KnowledgeSectionKind, TranslationKey> = {
  meaning: "What does this mean?", why: "Why does it matter?", cp: "How does CP take this into account?", example: "Example", limits: "Limits",
};
const BASIS_LABELS: Record<KnowledgeBasis, TranslationKey> = { science: "Science", cp: "CP rule", mixed: "Science & CP rule" };
const FEATURED = ["coach-plan", "forecast-models", "training-intensity", "exp-rules"];
const ACTIVITY_LABELS: Record<ActivityType, TranslationKey> = {
  running: "Running", walking: "Walking", cycling: "Cycling", swimming: "Swimming", strength: "Strength", yoga: "Yoga",
  pilates: "Pilates", pushups: "Push-ups", squats: "Squats", situps: "Sit-ups", plank: "Plank", pullups: "Pull-ups",
};
const CATEGORY_IDS = new Set(KNOWLEDGE_CATEGORIES.map((category) => category.id));
const isCategory = (value: string | null): value is KnowledgeCategoryId => value !== null && CATEGORY_IDS.has(value as KnowledgeCategoryId);

/** Lower-case, accent-free text so "uberblick" finds "Überblick" and "5-km" finds "5 km". */
function fold(value: string, locale: string): string {
  return value.toLocaleLowerCase(locale).normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[-–‑]/g, " ");
}
function articleText(article: KnowledgeArticle, locale: string): string {
  const sections = SECTION_ORDER.flatMap((kind) => article.sections[kind] ?? []).map((part) => pick(part, locale));
  return [pick(article.title, locale), pick(article.summary, locale), ...sections].join(" ");
}
function matches(haystack: string, terms: string[]): boolean {
  return terms.every((term) => haystack.includes(term));
}

export function FaqPage() {
  const { locale } = useLanguage();
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const articleId = params.get("article");
  const article = KNOWLEDGE_ARTICLES.find((entry) => entry.id === articleId) ?? null;
  const categoryParam = params.get("cat");
  const category = isCategory(categoryParam) ? categoryParam : null;
  const openFaq = params.get("faq");

  const results = useMemo(() => {
    const terms = fold(query.trim(), locale).split(/\s+/).filter(Boolean);
    if (terms.length === 0) return null;
    return {
      faqs: KNOWLEDGE_FAQ.filter((faq) => matches(fold(`${pick(faq.q, locale)} ${pick(faq.a, locale)}`, locale), terms)),
      articles: KNOWLEDGE_ARTICLES.filter((entry) => matches(fold(articleText(entry, locale), locale), terms)),
    };
  }, [query, locale]);

  const setQuery = (value: string) => {
    const next = new URLSearchParams();
    if (value) next.set("q", value);
    setParams(next, { replace: true });
  };

  const view = article ? "article" : results ? "search" : category ? "category" : "home";
  const back = article ? (params.get("from") === "search" ? "/faq" : `/faq?cat=${article.category}`) : view === "home" ? "/menu" : "/faq";
  const backLabel = view === "home" ? t("Back to menu") : t("Back to the library");
  const categoryEntry = KNOWLEDGE_CATEGORIES.find((entry) => entry.id === (article?.category ?? category));

  return (
    <div className="kb" data-testid="knowledge-library" data-view={view}>
      <CpSubHeader
        title={view === "article" && article ? pick(article.title, locale) : view === "category" && categoryEntry ? pick(categoryEntry.title, locale) : t("FAQ & knowledge")}
        eyebrow={view === "article" || view === "category" ? t("FAQ & knowledge") : undefined}
        back={back} backLabel={backLabel}
      />
      {view !== "article" && <SearchField value={query} onChange={setQuery} />}
      {view === "home" && <Home locale={locale} />}
      {view === "search" && results && <Results locale={locale} query={query} faqs={results.faqs} articles={results.articles} />}
      {view === "category" && category && <CategoryView locale={locale} category={category} openFaq={openFaq} />}
      {view === "article" && article && <ArticleView locale={locale} article={article} />}
      <p className="kb-disclaimer">{t("CP provides general information, no medical diagnosis and no guarantee of success.")}</p>
    </div>
  );
}

function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="kb-search-row" role="search">
      <label className="cp-search">
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">{t("Search the knowledge library")}</span>
        <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={t("Search questions, topics and articles…")} enterKeyHint="search" />
        {value && <button type="button" className="kb-clear" onClick={() => onChange("")} aria-label={t("Clear search")}><X size={18} /></button>}
      </label>
    </div>
  );
}

function Home({ locale }: { locale: string }) {
  return (
    <>
      <h2 className="kb-heading" id="kb-categories">{t("Categories")}</h2>
      <ul className="kb-categories" aria-labelledby="kb-categories">
        {KNOWLEDGE_CATEGORIES.map((category) => {
          const Icon = CATEGORY_ICONS[category.id];
          const questions = KNOWLEDGE_FAQ.filter((faq) => faq.category === category.id).length;
          const articles = KNOWLEDGE_ARTICLES.filter((entry) => entry.category === category.id).length;
          return (
            <li key={category.id}>
              <Link to={`/faq?cat=${category.id}`} className={`kb-category is-${category.id}`} data-testid={`kb-category-${category.id}`}>
                <span className="kb-category-icon" aria-hidden="true"><Icon size={22} /></span>
                <span className="kb-category-text">
                  <b>{pick(category.title, locale)}</b>
                  <small>{pick(category.blurb, locale)}</small>
                  <em>{tFormat(questions === 1 ? "1 question" : "{count} questions", { count: questions })}{articles > 0 && <> · {tFormat(articles === 1 ? "1 article" : "{count} articles", { count: articles })}</>}</em>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
      <h2 className="kb-heading" id="kb-featured">{t("Featured articles")}</h2>
      <ArticleList locale={locale} articles={FEATURED.map((id) => KNOWLEDGE_ARTICLES.find((entry) => entry.id === id)!)} labelledBy="kb-featured" />
      <p className="kb-note"><FlaskConical size={16} aria-hidden="true" />{t("Scientific statements cite reviewed sources. CP rules are product decisions, not research thresholds.")}</p>
    </>
  );
}

function Results({ locale, query, faqs, articles }: { locale: string; query: string; faqs: readonly KnowledgeFaq[]; articles: readonly KnowledgeArticle[] }) {
  const total = faqs.length + articles.length;
  return (
    <>
      <p className="kb-result-count" role="status" aria-live="polite">{tFormat(total === 1 ? "1 result for “{query}”" : "{count} results for “{query}”", { count: total, query: query.trim() })}</p>
      {articles.length > 0 && <>
        <h2 className="kb-heading" id="kb-result-articles">{t("Articles")}</h2>
        <ArticleList locale={locale} articles={articles} labelledBy="kb-result-articles" fromSearch />
      </>}
      {faqs.length > 0 && <>
        <h2 className="kb-heading">{t("Questions")}</h2>
        <FaqList locale={locale} faqs={faqs} showCategory />
      </>}
      {total === 0 && <div className="empty-state" role="status">{t("No matching answer found.")}</div>}
    </>
  );
}

function CategoryView({ locale, category, openFaq }: { locale: string; category: KnowledgeCategoryId; openFaq: string | null }) {
  const faqs = KNOWLEDGE_FAQ.filter((faq) => faq.category === category);
  const articles = KNOWLEDGE_ARTICLES.filter((entry) => entry.category === category);
  return (
    <>
      {articles.length > 0 && <>
        <h2 className="kb-heading" id="kb-category-articles">{t("Articles")}</h2>
        <ArticleList locale={locale} articles={articles} labelledBy="kb-category-articles" />
      </>}
      <h2 className="kb-heading">{t("Frequently asked questions")}</h2>
      <FaqList locale={locale} faqs={faqs} openFaq={openFaq} />
    </>
  );
}

function ArticleList({ locale, articles, labelledBy, fromSearch }: { locale: string; articles: readonly KnowledgeArticle[]; labelledBy: string; fromSearch?: boolean }) {
  return (
    <ul className="kb-articles" aria-labelledby={labelledBy}>
      {articles.map((article) => (
        <li key={article.id}>
          <Link to={`/faq?article=${article.id}${fromSearch ? "&from=search" : ""}`} className="kb-article-card" data-testid={`kb-article-link-${article.id}`}>
            <span className="kb-article-card-top"><BasisBadge basis={article.basis} /><BookOpen size={16} aria-hidden="true" /></span>
            <b>{pick(article.title, locale)}</b>
            <small>{pick(article.summary, locale)}</small>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function FaqList({ locale, faqs, openFaq, showCategory }: { locale: string; faqs: readonly KnowledgeFaq[]; openFaq?: string | null; showCategory?: boolean }) {
  const openRef = useRef<HTMLDetailsElement | null>(null);
  useEffect(() => { if (openFaq) openRef.current?.scrollIntoView({ block: "center" }); }, [openFaq]);
  return (
    <div className="cp-faq kb-faq">
      {faqs.map((faq) => {
        const category = KNOWLEDGE_CATEGORIES.find((entry) => entry.id === faq.category)!;
        const article = faq.article ? KNOWLEDGE_ARTICLES.find((entry) => entry.id === faq.article) : undefined;
        return (
          <details key={faq.id} id={`faq-${faq.id}`} open={faq.id === openFaq || undefined} ref={faq.id === openFaq ? openRef : undefined} data-testid={`kb-faq-${faq.id}`}>
            <summary>
              <span>{showCategory && <small>{pick(category.title, locale)}</small>}<b>{pick(faq.q, locale)}</b></span>
              <ChevronDown size={20} aria-hidden="true" />
            </summary>
            <p>{pick(faq.a, locale)}</p>
            {article && <Link className="kb-more" to={`/faq?article=${article.id}`}>{t("Read the article")}: {pick(article.title, locale)}<ChevronRight size={16} aria-hidden="true" /></Link>}
          </details>
        );
      })}
    </div>
  );
}

function BasisBadge({ basis }: { basis: KnowledgeBasis }) {
  const Icon = basis === "cp" ? Wrench : FlaskConical;
  return <span className={`kb-basis is-${basis}`}><Icon size={13} aria-hidden="true" />{t(BASIS_LABELS[basis])}</span>;
}

function ArticleView({ locale, article }: { locale: string; article: KnowledgeArticle }) {
  useEffect(() => { window.scrollTo?.({ top: 0 }); }, [article.id]);
  const sections = SECTION_ORDER.filter((kind) => (article.sections[kind]?.length ?? 0) > 0);
  const sources = article.sources.map((id) => PEKI_SOURCES.find((source) => source.id === id)).filter((source) => source !== undefined);
  const related = KNOWLEDGE_FAQ.filter((faq) => faq.article === article.id);
  return (
    <article className="kb-article" data-testid={`kb-article-${article.id}`} aria-labelledby="kb-article-summary">
      <div className="kb-article-intro">
        <BasisBadge basis={article.basis} />
        <p id="kb-article-summary" className="kb-summary">{pick(article.summary, locale)}</p>
        {article.basis === "cp" && <p className="kb-basis-note">{t("This article describes CP's own rules; it makes no scientific claim.")}</p>}
      </div>
      {sections.map((kind, index) => (
        <Section key={kind} title={t(SECTION_TITLES[kind])} open={index === 0} testId={`kb-section-${kind}`}>
          {article.sections[kind]!.map((part, partIndex) => <p key={partIndex}>{pick(part, locale)}</p>)}
          {kind === "meaning" && article.widget === "exp-rates" && <ExpRatesTable />}
          {kind === "meaning" && article.widget === "level-steps" && <LevelSteps locale={locale} />}
          {kind === "why" && article.unsourced && <p className="kb-unsourced">{pick(article.unsourced, locale)}</p>}
        </Section>
      ))}
      <Section title={`${t("Sources")} (${sources.length})`} open={false} testId="kb-section-sources">
        {sources.length === 0
          ? <p>{t("No external source: this article describes how CP works.")}</p>
          : <ol className="kb-sources">{sources.map((source) => (
            <li key={source.id} data-source-id={source.id}>
              <span>{source.authors} ({source.year}). <i>{source.title}</i>. {source.journal}.</span>
              <a href={source.doi ? `https://doi.org/${source.doi}` : source.url} target="_blank" rel="noreferrer">
                {source.doi ? `DOI ${source.doi}` : source.pmid ? `PMID ${source.pmid}` : t("Open source")}<ExternalLink size={13} aria-hidden="true" />
              </a>
            </li>
          ))}</ol>}
      </Section>
      {related.length > 0 && <>
        <h2 className="kb-heading">{t("Related questions")}</h2>
        <FaqList locale={locale} faqs={related} />
      </>}
    </article>
  );
}

function Section({ title, open, testId, children }: { title: string; open: boolean; testId: string; children: ReactNode }) {
  return (
    <details className="kb-section" open={open || undefined} data-testid={testId}>
      <summary><h2>{title}</h2><ChevronDown size={20} aria-hidden="true" /></summary>
      <div className="kb-section-body">{children}</div>
    </details>
  );
}

const UNIT_LABELS: Record<string, TranslationKey> = { distanceKm: "km", distanceMeters: "m", steps: "steps", durationMinutes: "min", repetitions: "reps", holdSeconds: "s" };

function ExpRatesTable() {
  const unit = (metric: string) => t(UNIT_LABELS[metric]!);
  return (
    <div className="kb-table-wrap">
      <table className="kb-table" data-testid="kb-exp-rates" data-rules-version={XP_RULES_VERSION}>
        <caption>{tFormat("EXP rules version {version}", { version: XP_RULES_VERSION })}</caption>
        <thead><tr><th scope="col">{t("Activity")}</th><th scope="col">{t("EXP")}</th><th scope="col">{t("Daily amount")}</th><th scope="col">{t("Above")}</th></tr></thead>
        <tbody>
          {ACTIVITY_TYPES.map((type) => {
            const rule = ACTIVITY_RULES_V1[type];
            return (
              <tr key={type} data-activity={type}>
                <th scope="row">{t(ACTIVITY_LABELS[type])}</th>
                <td>{rule.xpPerUnit} / {rule.unitSize === 1 ? "" : `${rule.unitSize} `}{unit(rule.metric)}</td>
                <td>{rule.dailyCap} {unit(rule.metric)}</td>
                <td>{Math.round(rule.afterCapMultiplier * 100)} %</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LevelSteps({ locale }: { locale: string }) {
  const levels = [2, 3, 4, 5, 10, 20];
  const format = new Intl.NumberFormat(locale);
  return (
    <div className="kb-table-wrap">
      <table className="kb-table" data-testid="kb-level-steps">
        <thead><tr><th scope="col">{t("Level")}</th><th scope="col">{t("Total EXP")}</th><th scope="col">{t("From previous level")}</th></tr></thead>
        <tbody>
          {levels.map((level) => (
            <tr key={level}>
              <th scope="row">{level}</th>
              <td>{format.format(permanentXpThreshold(level))}</td>
              <td>+{format.format(permanentXpThreshold(level) - permanentXpThreshold(level - 1))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
