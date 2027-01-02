// Simulated browser tests (Supabase test double) for the run ranking (order 83625). The real calculation, consent and rights are tested on
// PostgreSQL in tests/fixtures/run-ranking-assertions.sql; here: what is shown, asked and saved. All people are synthetic.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { skipReason, startApp } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const contexts = [];
const PHONE = { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: "en" };
async function open(user, options = PHONE) {
  const context = await app.newContext({ user, ...options }); contexts.push(context);
  const page = await context.newPage(); await page.goto("/ranking"); return page;
}
afterEach(async () => {
  await Promise.all(contexts.splice(0).map((context) => context.close()));
  Object.assign(app.double.config, { runRanking: null, restErrors: {}, networkErrors: {}, delays: {} });
});
const person = (rank, name, distanceKm, extra = {}) => ({ rank, name, level: 3 + rank, distanceKm, me: false, ...extra });
const PEOPLE = {
  global: [person(1, "Ada", 1240.5, { totalExp: 124050 }), person(2, "Ben with an extraordinarily long name", 300, { totalExp: 9000 }), person(2, "Cleo", 300, { totalExp: 8000 }), person(4, "Ranking Tester", 42.2, { totalExp: 4220, me: true })],
  week: [person(1, "Ranking Tester", 12, { me: true }), person(2, "Ada", 5.25)], month: [],
};
/** Like the database: who has not agreed is not in the list. */
const answers = (visible = (user) => app.double.db.profiles.find((row) => row.id === user.id)?.ranking_visible === true) => (period, user) => ({
  period, from: period === "global" ? null : period === "week" ? "2026-12-28" : "2027-01-01", to: period === "global" ? null : period === "week" ? "2027-01-03" : "2027-01-31",
  participating: visible(user), entries: PEOPLE[period].filter((entry) => !entry.me || visible(user)) });
const rows = async (page) => (await page.getByTestId("ranking-row").allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim());
const asked = (from) => app.double.requests.slice(from).filter((item) => item.path === "/rest/v1/rpc/run_ranking").map((item) => item.body.p_period);

test("three rankings: EXP only overall, own row marked, top three with a medal, equal rank shown, no overflow on a phone", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-ranking@example.test", username: "Ranking Tester" });
  app.double.db.profiles.find((row) => row.id === user.id).ranking_visible = true;
  app.double.config.runRanking = answers();
  const from = app.double.requests.length, page = await open(user);
  await page.getByText("Ada", { exact: true }).waitFor();
  assert.deepEqual(await rows(page), ["Rank 1 Ada Level 4 · 124,050 EXP 1,240.50 km", "Rank 2 Ben with an extraordinarily long name Level 5 · 9,000 EXP 300.00 km",
    "Rank 2 Cleo Level 5 · 8,000 EXP 300.00 km", "Rank 4 Ranking Tester (you) Level 7 · 4,220 EXP 42.20 km"]);
  assert.equal(await page.locator(".ranking-row.is-me").count(), 1);
  assert.equal(await page.locator(".ranking-row.is-top svg").count(), 3);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  assert.equal(await page.locator(".cp-concept-badge").count(), 0);
  await page.getByRole("tab", { name: "Week run" }).click();
  await page.getByText("Mon 28 Dec – Sun 3 Jan").or(page.getByText("Mon, 28 Dec – Sun, 3 Jan")).waitFor();
  assert.deepEqual(await rows(page), ["Rank 1 Ranking Tester (you) Level 4 12.00 km", "Rank 2 Ada Level 5 5.25 km"]);
  await page.getByRole("tab", { name: "Month run" }).click();
  await page.getByText("No runs yet").waitFor();
  await page.getByText("January 2027").waitFor();
  assert.deepEqual(asked(from), ["global", "week", "month"]);
});

test("consent: off by default, saved for the own account only, and can be withdrawn", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-ranking-consent@example.test", username: "Ranking Tester" });
  app.double.config.runRanking = answers();
  const page = await open(user), me = page.getByText("Ranking Tester (you)"), toggle = page.getByRole("switch", { name: "Show me in the ranking" });
  await page.getByText("Ada", { exact: true }).waitFor();
  assert.equal(await toggle.isChecked(), false); assert.equal(await me.count(), 0);
  const from = app.double.requests.length;
  await page.locator(".ranking-consent .cp-switch").click(); await me.waitFor();
  assert.equal(await toggle.isChecked(), true);
  await page.reload(); await me.waitFor();
  await page.locator(".ranking-consent .cp-switch").click(); await me.waitFor({ state: "detached" });
  const saved = app.double.requests.slice(from).filter((item) => item.method === "PATCH");
  assert.deepEqual(saved.map((item) => [item.path, item.body]), [["/rest/v1/profiles", { ranking_visible: true }], ["/rest/v1/profiles", { ranking_visible: false }]]);
  app.double.config.restErrors = { profiles: true };
  await page.locator(".ranking-consent .cp-switch").click();
  await page.getByText("The setting could not be saved. Try again.").waitFor();
  assert.equal(await toggle.isChecked(), false, "shows what is stored");
});

test("before the migration, after a failure and with a late answer of another tab nothing wrong is shown", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-ranking-states@example.test", username: "Ranking Tester" });
  const page = await open(user, { viewport: { width: 1280, height: 800 }, locale: "en" });
  await page.getByText("The ranking is not available yet.").waitFor();
  app.double.config.runRanking = () => ({ period: "global", entries: "broken" });
  await page.reload(); await page.getByText("The ranking could not be loaded.").waitFor();
  app.double.config.runRanking = answers(() => false);
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByText("Cleo").waitFor();
  app.double.config.delays = { "/rest/v1/rpc/run_ranking": [700, 0] };
  await page.getByRole("tab", { name: "Month run" }).click();
  await page.getByRole("tab", { name: "Week run" }).click();
  await page.getByText("5.25 km").waitFor();
  await page.waitForTimeout(900);
  assert.deepEqual(await rows(page), ["Rank 2 Ada Level 5 5.25 km"]);
});

test("without a sign-in the page leads to the sign-in and asks for nothing", { skip: skipReason }, async () => {
  app.double.config.runRanking = answers();
  const from = app.double.requests.length, page = await open(null);
  await page.waitForURL("**/auth");
  assert.deepEqual(asked(from), []);
});
