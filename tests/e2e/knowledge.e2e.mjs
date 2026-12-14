// Simulated browser tests (Supabase test double, no network) for the Phase 8.5 knowledge library on /faq:
// start page with categories, search, category FAQ, articles with progressive disclosure and sources, deep links,
// DE/EN, keyboard operation and phone/desktop layout. Content is static; no backend request is made for it.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { skipReason, startApp, waitFor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const openContexts = [];
async function trackedContext(options) { const context = await app.newContext(options); openContexts.push(context); return context; }
afterEach(async () => { await Promise.all(openContexts.splice(0).map((context) => context.close())); });

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const view = (page) => page.getByTestId("knowledge-library").getAttribute("data-view");
const expectView = (page, expected) => waitFor(async () => (await view(page)) === expected, { message: `view ${expected}` });

test("phone: the start page shows seven categories, featured articles and no text walls", { skip: skipReason }, async () => {
  const context = await trackedContext({ ...PHONE });
  const page = await context.newPage();
  const before = app.double.requests.length;
  await page.goto("/menu");
  await page.getByRole("link", { name: /FAQ & knowledge library/ }).click();
  await page.waitForURL(/\/faq$/);
  const categories = page.locator(".kb-category");
  await categories.first().waitFor();
  assert.equal(await categories.count(), 7);
  assert.match(await page.getByTestId("kb-category-camera").innerText(), /8 questions · 1 article$/);
  assert.equal(await page.locator(".kb-article-card").count(), 4, "four featured articles");
  assert.equal(await page.locator("details").count(), 0, "no FAQ answers or article text on the start page");
  assert.ok(await overflow(page) <= 0, "no horizontal scrolling on the phone");
  const paths = app.double.requests.slice(before).map((item) => item.path);
  assert.ok(!paths.some((path) => /knowledge|faq/i.test(path)), "content is static, not loaded from the backend");
  await page.getByTestId("kb-category-forecast").click();
  await page.waitForURL(/\/faq\?cat=forecast$/);
  await expectView(page, "category");
  await page.getByRole("heading", { name: "Race forecasts", level: 1 }).waitFor();
  assert.equal(await page.locator(".kb-faq details").count(), 7);
  await page.getByRole("link", { name: "Back to the library" }).click();
  await page.waitForURL(/\/faq$/);
});

test("search covers questions, answers, titles and article text; results deep-link and clear", { skip: skipReason }, async () => {
  const context = await trackedContext({});
  const page = await context.newPage();
  await page.goto("/faq");
  const search = page.getByRole("searchbox", { name: "Search the knowledge library" });
  await search.fill("OCR");
  await page.waitForURL(/\/faq\?q=OCR$/);
  await expectView(page, "search");
  await page.getByTestId("kb-faq-import-ocr").waitFor();
  await page.getByTestId("kb-article-link-import-ocr").waitFor();
  // Article-only text (not in any FAQ answer) is found: "Vickers-Vertosick" appears in the forecast article and FAQ.
  await search.fill("hyponatraemia");
  await page.getByTestId("kb-article-link-training-race-distances").waitFor();
  assert.match(await page.getByRole("status").innerText(), /^1 result for “hyponatraemia”$/);
  // Several words must all match, in any order.
  await search.fill("plank elbow");
  await page.getByTestId("kb-faq-camera-partial").waitFor();
  await search.fill("zzz-no-match");
  await page.getByText("No matching answer found.").waitFor();
  await page.getByRole("button", { name: "Clear search" }).click();
  await page.waitForURL(/\/faq$/);
  await expectView(page, "home");
  // A shared search link opens the results directly.
  await page.goto("/faq?q=VDOT");
  await page.getByTestId("kb-faq-forecast-vdot").waitFor();
  assert.equal(await search.inputValue(), "VDOT");
});

test("article deep link: summary first, sections on demand, sources from the verified register", { skip: skipReason }, async () => {
  const context = await trackedContext({});
  const page = await context.newPage();
  await page.goto("/faq?article=forecast-models");
  const article = page.getByTestId("kb-article-forecast-models");
  await article.waitFor();
  await page.getByRole("heading", { name: "How CP calculates race forecasts", level: 1 }).waitFor();
  await article.getByText("Science & CP rule").waitFor();
  assert.equal(await article.getByTestId("kb-section-meaning").getAttribute("open"), "", "the first section is open");
  for (const id of ["why", "cp", "limits", "sources"]) assert.equal(await article.getByTestId(`kb-section-${id}`).getAttribute("open"), null, `${id} starts closed`);
  const sources = article.getByTestId("kb-section-sources");
  await sources.locator("summary").click();
  const items = sources.locator("li[data-source-id]");
  assert.equal(await items.count(), 5);
  assert.deepEqual(await items.evaluateAll((rows) => rows.map((row) => row.dataset.sourceId)),
    ["riegel-endurance-1981", "race-prediction-2019", "marathon-equations-review-2019", "scudamore-vdot-2018", "doherty-marathon-2020"]);
  const href = await sources.getByRole("link", { name: /DOI 10\.1186\/s13102-016-0052-y/ }).getAttribute("href");
  assert.equal(href, "https://doi.org/10.1186/s13102-016-0052-y");
  assert.equal(await sources.getByRole("link", { name: /PMID 7235349/ }).count(), 1, "Riegel has no DOI and links to PubMed");
  await article.getByTestId("kb-section-cp").locator("summary").click();
  await article.getByText("These limits are CP product rules, not published thresholds.").waitFor();
  // Related questions link back; the back button returns to the article's category.
  await article.getByTestId("kb-faq-forecast-none").waitFor();
  await page.getByRole("link", { name: "Back to the library" }).click();
  await page.waitForURL(/\/faq\?cat=forecast$/);
  // Unknown ids fall back to the start page instead of an empty view.
  await page.goto("/faq?article=does-not-exist&cat=nope");
  await expectView(page, "home");
});

test("EXP article renders the rules table from the EXP engine; CP-rule articles cite no studies", { skip: skipReason }, async () => {
  const context = await trackedContext({});
  const page = await context.newPage();
  await page.goto("/faq?article=exp-rules");
  const table = page.getByTestId("kb-exp-rates");
  await table.waitFor();
  assert.equal(await table.locator("tbody tr").count(), 12);
  assert.deepEqual(await table.locator('tr[data-activity="running"] td').allInnerTexts(), ["100 / km", "30 km", "50 %"]);
  assert.deepEqual(await table.locator('tr[data-activity="swimming"] td').allInnerTexts(), ["50 / 100 m", "5000 m", "50 %"]);
  assert.deepEqual(await table.locator('tr[data-activity="plank"] td').allInnerTexts(), ["6 / 10 s", "600 s", "25 %"]);
  await page.getByText("This article describes CP's own rules; it makes no scientific claim.").waitFor();
  await page.getByTestId("kb-section-sources").locator("summary").click();
  await page.getByText("No external source: this article describes how CP works.").waitFor();
  await page.goto("/faq?article=exp-levels");
  const levels = page.getByTestId("kb-level-steps");
  await levels.waitFor();
  assert.deepEqual(await levels.locator("tbody tr").first().locator("td").allInnerTexts(), ["500", "+500"]);
  assert.deepEqual(await levels.locator("tbody tr").nth(1).locator("td").allInnerTexts(), ["1,050", "+550"]);
  // The talk test is marked as an unsourced practical aid.
  await page.goto("/faq?article=training-intensity");
  await page.getByTestId("kb-section-why").locator("summary").click();
  await page.getByText("the library contains no verified study for it", { exact: false }).waitFor();
});

test("category deep link opens one answer; keyboard alone can search, open answers and articles", { skip: skipReason }, async () => {
  const context = await trackedContext({});
  const page = await context.newPage();
  await page.goto("/faq?cat=camera&faq=camera-ten");
  const answer = page.getByTestId("kb-faq-camera-ten");
  await answer.waitFor();
  assert.equal(await answer.getAttribute("open"), "");
  assert.equal(await page.locator(".kb-faq details[open]").count(), 1);
  // Keyboard: summaries toggle with Enter/Space, links follow with Enter.
  const other = page.getByTestId("kb-faq-camera-position").locator("summary");
  await other.focus();
  await page.keyboard.press("Enter");
  await waitFor(async () => (await page.getByTestId("kb-faq-camera-position").getAttribute("open")) === "", { message: "Enter opens" });
  await page.keyboard.press("Space");
  await waitFor(async () => (await page.getByTestId("kb-faq-camera-position").getAttribute("open")) === null, { message: "Space closes" });
  await page.getByRole("searchbox").focus();
  await page.keyboard.type("taper");
  await page.getByTestId("kb-article-link-training-phases").waitFor();
  await page.getByTestId("kb-article-link-training-phases").focus();
  await page.keyboard.press("Enter");
  await page.getByTestId("kb-article-training-phases").waitFor();
  // From a search result, back returns to the library start.
  await page.getByRole("link", { name: "Back to the library" }).click();
  await page.waitForURL(/\/faq$/);
});

test("German: every view is translated and search works on German text", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "de", ...PHONE });
  const page = await context.newPage();
  await page.goto("/faq");
  await page.getByRole("heading", { name: "FAQ & Wissen", level: 1 }).waitFor();
  await page.getByText("Wettkampfprognosen", { exact: true }).waitFor();
  await page.getByText("Empfohlene Artikel").waitFor();
  assert.match(await page.getByTestId("kb-category-coach").innerText(), /7 Fragen · 2 Artikel/);
  await page.getByRole("searchbox").fill("Sprechtest");
  await page.getByTestId("kb-faq-training-rpe").waitFor();
  assert.match(await page.getByRole("status").innerText(), /Treffer für «Sprechtest»/);
  // Accent-insensitive: "Ubersicht" finds "Übersicht", "Ruckmeldung" finds "Rückmeldung".
  await page.getByRole("searchbox").fill("Ruckmeldungen");
  await page.getByTestId("kb-faq-coach-feedback").waitFor();
  await page.goto("/faq?article=coach-plan");
  await page.getByRole("heading", { name: "So erstellt Coach Peki deinen Trainingsplan", level: 1 }).waitFor();
  await page.getByText("Was bedeutet das?").waitFor();
  await page.getByText("Wie berücksichtigt CP das?").waitFor();
  assert.ok(await overflow(page) <= 0);
  const text = await page.locator("main").innerText();
  assert.doesNotMatch(text, /What does this mean|Sources|Back to the library/, "no English UI text in German");
  // Language switch in the same session changes the content immediately.
  await page.goto("/settings");
  await page.locator("#mylvl-language").selectOption("en");
  await waitFor(async () => (await page.evaluate(() => document.documentElement.lang)) === "en", { message: "language switched" });
  await page.goBack();
  await page.getByRole("heading", { name: "How Coach Peki builds your training plan", level: 1 }).waitFor();
});

test("desktop: categories and articles use two columns without overflow", { skip: skipReason }, async () => {
  const context = await trackedContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto("/faq");
  const cards = page.locator(".kb-category");
  await cards.first().waitFor();
  const [first, second] = await Promise.all([cards.nth(0).boundingBox(), cards.nth(1).boundingBox()]);
  assert.ok(Math.abs(first.y - second.y) < 2 && second.x > first.x, "two category columns");
  assert.ok(await overflow(page) <= 0);
});
