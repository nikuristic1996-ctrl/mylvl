import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { KNOWLEDGE_ARTICLES, KNOWLEDGE_CATEGORIES, KNOWLEDGE_FAQ } from "../src/features/knowledge/knowledgeContent.ts";
import { ACTIVITY_RULES_V1, ACTIVITY_TYPES, permanentXpThreshold, SEASON_RULES_V1 } from "../shared/domain/exp/gameEngine.ts";
import {
  CAMERA_MAX_DEVIATION_PERCENT, CAMERA_MAX_RECORDING_SECONDS, CAMERA_MIN_CONFIDENCE,
} from "../shared/domain/camera/cameraValidation.ts";
import { PEKI_SOURCES, validatePekiKnowledgeBase } from "../shared/domain/peki/pekiKnowledge.ts";

// Phase 8.5: the knowledge library is static content. These checks keep it structurally complete, bilingual,
// limited to the verified source register and consistent with the rules the code actually implements.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const all = (field) => [...KNOWLEDGE_FAQ.map((faq) => faq[field]), ...KNOWLEDGE_ARTICLES.map((article) => article[field])];
const articleText = (article, lang) => [article.title, article.summary, ...Object.values(article.sections).flat(), article.unsourced]
  .filter(Boolean).map((part) => part[lang]).join(" ");
const faqText = (faq, lang) => `${faq.q[lang]} ${faq.a[lang]}`;
const everything = (lang) => [...KNOWLEDGE_FAQ.map((faq) => faqText(faq, lang)), ...KNOWLEDGE_ARTICLES.map((article) => articleText(article, lang))].join("\n");

test("seven categories with the requested number of questions", () => {
  assert.deepEqual(KNOWLEDGE_CATEGORIES.map((category) => category.id), ["coach", "training", "forecast", "exp", "camera", "import", "privacy"]);
  const counts = Object.fromEntries(KNOWLEDGE_CATEGORIES.map((category) => [category.id, KNOWLEDGE_FAQ.filter((faq) => faq.category === category.id).length]));
  assert.deepEqual(counts, { coach: 7, training: 8, forecast: 7, exp: 7, camera: 8, import: 7, privacy: 6 });
  assert.ok(KNOWLEDGE_ARTICLES.length >= 12);
});

test("ids are unique and every reference resolves", () => {
  const faqIds = KNOWLEDGE_FAQ.map((faq) => faq.id);
  const articleIds = KNOWLEDGE_ARTICLES.map((article) => article.id);
  assert.equal(new Set(faqIds).size, faqIds.length);
  assert.equal(new Set(articleIds).size, articleIds.length);
  for (const id of [...faqIds, ...articleIds]) assert.match(id, /^[a-z0-9-]+$/, id);
  const categories = new Set(KNOWLEDGE_CATEGORIES.map((category) => category.id));
  for (const category of all("category")) assert.ok(categories.has(category), category);
  for (const faq of KNOWLEDGE_FAQ) if (faq.article) assert.ok(articleIds.includes(faq.article), `${faq.id} → ${faq.article}`);
});

test("every text exists in German and English and differs where language matters", () => {
  const check = (loc, where) => {
    assert.ok(loc.de?.trim() && loc.en?.trim(), `missing text in ${where}`);
    assert.ok(!/\b(the|and|with)\b/.test(loc.de) || /CP|VDOT|Riegel/.test(loc.de), `English words in German text: ${where}`);
  };
  for (const category of KNOWLEDGE_CATEGORIES) { check(category.title, category.id); check(category.blurb, category.id); }
  for (const faq of KNOWLEDGE_FAQ) { check(faq.q, faq.id); check(faq.a, faq.id); assert.notEqual(faq.q.de, faq.q.en, faq.id); }
  for (const article of KNOWLEDGE_ARTICLES) {
    check(article.title, article.id); check(article.summary, article.id);
    for (const [kind, parts] of Object.entries(article.sections)) parts.forEach((part, index) => check(part, `${article.id}.${kind}.${index}`));
    if (article.unsourced) check(article.unsourced, `${article.id}.unsourced`);
  }
  assert.ok(!/ß/.test(everything("de")), "Swiss German spelling uses ss");
});

test("articles follow the agreed structure and cite only the verified source register", () => {
  assert.equal(validatePekiKnowledgeBase().valid, true);
  const sourceIds = new Set(PEKI_SOURCES.map((source) => source.id));
  for (const article of KNOWLEDGE_ARTICLES) {
    assert.ok(Object.keys(article.sections).length >= 2, `${article.id} needs at least two sections`);
    for (const kind of Object.keys(article.sections)) assert.ok(["meaning", "why", "cp", "example", "limits"].includes(kind), kind);
    for (const id of article.sources) assert.ok(sourceIds.has(id), `${article.id} cites unknown source ${id}`);
    if (article.basis === "cp") assert.equal(article.sources.length, 0, `${article.id}: CP rules are not backed by research citations`);
    else assert.ok(article.sources.length > 0 && article.sections.why, `${article.id}: scientific content needs sources and a "why" section`);
    if (article.basis !== "science") assert.ok(article.sections.cp || article.sections.meaning, article.id);
  }
});

test("no invented certainty: no guarantees, no diagnoses, heuristics are labelled", () => {
  for (const lang of ["de", "en"]) {
    const text = everything(lang);
    assert.doesNotMatch(text, /garantiert(?! keine)|guaranteed|beweist|proves|diagnostiziert/i);
  }
  const forecast = KNOWLEDGE_ARTICLES.find((article) => article.id === "forecast-models");
  assert.match(forecast.sections.cp.map((part) => part.de).join(" "), /keine veröffentlichten Schwellen/);
  const intensity = KNOWLEDGE_ARTICLES.find((article) => article.id === "training-intensity");
  assert.ok(intensity.unsourced, "the talk test has no verified source and must be marked");
});

test("EXP statements match the EXP engine", () => {
  assert.equal(ACTIVITY_TYPES.length, 12);
  const de = everything("de");
  const r = ACTIVITY_RULES_V1;
  assert.equal(r.running.xpPerUnit, 100); assert.match(de, /Laufen 100 EXP pro km/);
  assert.equal(r.running.dailyCap, 30); assert.match(de, /Laufen 30 km pro Tag/);
  assert.equal(r.cycling.xpPerUnit, 20); assert.equal(r.swimming.xpPerUnit, 50); assert.equal(r.swimming.unitSize, 100);
  assert.equal(r.pushups.xpPerUnit, 5); assert.equal(r.plank.xpPerUnit, 6); assert.equal(r.plank.unitSize, 10);
  for (const type of ["running", "cycling", "swimming"]) assert.equal(r[type].afterCapMultiplier, 0.5, type);
  for (const type of ACTIVITY_TYPES.filter((type) => !["running", "cycling", "swimming"].includes(type))) assert.equal(r[type].afterCapMultiplier, 0.25, type);
  assert.match(de, /darüber 50 % \(Laufen, Radfahren, Schwimmen\) bzw\. 25 %/);
  assert.equal(permanentXpThreshold(2), 500);
  assert.equal(permanentXpThreshold(4) - permanentXpThreshold(3), permanentXpThreshold(3) - permanentXpThreshold(2) + 50);
  assert.match(de, /Level 2 gibt es ab 500 EXP; jedes weitere Level braucht 50 EXP mehr/);
  assert.equal(SEASON_RULES_V1.durationDays, 84); assert.equal(SEASON_RULES_V1.xpPerLevel, 500); assert.equal(SEASON_RULES_V1.maxLevel, 50);
  assert.match(read("shared/domain/exp/gameEngine.ts"), /walking[^\n]*sessionRequired/);
});

test("camera statements match the camera validation", () => {
  assert.equal(CAMERA_MAX_DEVIATION_PERCENT, 10);
  assert.equal(CAMERA_MIN_CONFIDENCE, 0.6);
  assert.equal(CAMERA_MAX_RECORDING_SECONDS, 90);
  const de = everything("de");
  assert.match(de, /mehr als 10 %/);
  assert.match(de, /unter 60 %/);
  assert.match(de, /90 Sekunden/);
  assert.match(de, /0\.3–12 Sekunden/);
  assert.match(read("docs/camera-pose-v3.md"), /Dauer 0\.3–12 s/);
  assert.match(read("docs/camera-pose-v3.md"), /Evidenzlücke > 1\.5 s/);
});

test("forecast, pace and coach statements match the PEKI code", () => {
  const forecast = read("shared/domain/peki/pekiRaceForecast.ts");
  assert.match(forecast, /FRESH_BENCHMARK_DAYS = 180;/);
  assert.match(forecast, /MAX_MODEL_SPREAD = 0\.18;/);
  assert.match(forecast, /RACE_DISTANCES: RaceDistance\[\] = \[5, 10, 21\.0975, 42\.195\]/);
  const pace = read("shared/domain/peki/pekiPace.ts");
  assert.match(pace, /MAX_PERFORMANCE_AGE_DAYS = 60;/);
  assert.match(read("src/features/peki/PekiAdaptivePreview.tsx"), /6 \* 60 \* 60 \* 1000/);
  const de = everything("de");
  assert.match(de, /höchstens 180 Tage alt/);
  assert.match(de, /mehr als 18 %/);
  assert.match(de, /höchstens 60 Tage alten/);
  assert.match(de, /alle 6 Stunden/);
  assert.match(de, /8 bestätigte Läufe, 6 aktive Wochen und ein langer Lauf von mindestens 25 km/);
  assert.match(de, /2–6 Trainingstage/);
});
