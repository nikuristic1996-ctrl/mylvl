// Is the Personal Preview protection REALLY active? Asks the running project, not a record in the repository. Reads only:
// the public status function of the database and a preflight (OPTIONS) of every function. No account, no secret.
//   node native/tools/preview-protection.mjs deploy NAME …     before a function is deployed from this checkout
//   node native/tools/preview-protection.mjs functions NAME …  after the deployment
//   node native/tools/preview-protection.mjs release           before the preview app is built and again before it is handed out
// award-activity must also book the way the installed database needs it: a guard alone does not show that (awardBooking.js).
// Anything missing, older, unreadable or unreachable is a refusal. docs/MOBILE_NATIVE.md
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { BOOKING_HEADER, bookingVersion } from "../../supabase/functions/_shared/awardBooking.js";

export const GUARD_VERSION = 1;
export const PREVIEW_FUNCTIONS = ["award-activity", "garmin-personal", "peki-adaptive", "peki-scientific"];
const AWARD = "award-activity";
/** A new version is spread over several servers: one good answer is not enough. */
const ANSWERS = 5;

const ask = (url, init) => fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000), ...init });
async function database({ url, key }) {
  try {
    const response = await ask(`${url}/rest/v1/rpc/native_preview_status`, { headers: { apikey: key } });
    return response.status === 200 ? await response.json() : null;
  } catch { return null; }
}
function databaseProblems(status) {
  if (status?.version !== GUARD_VERSION) return [`Database: no compatible write lock (${status ? `version ${status.version}` : "no answer"}).`];
  return status.guarded === true ? [] : ["Database: the write lock is installed but not active for the Data API."];
}
const bookingProblem = (status) => (Number.isInteger(status?.booking) ? [] : ["Database: the way of booking activities is unknown or only partly installed."]);
async function functionProblem({ url }, name, status) {
  for (let count = 0; count < ANSWERS; count += 1) {
    let seen = "no answer", booking = null;
    try { const response = await ask(`${url}/functions/v1/${name}`, { method: "OPTIONS" }); booking = response.headers.get(BOOKING_HEADER); seen = response.ok ? response.headers.get("x-mylvl-preview-guard") ?? "none" : `HTTP ${response.status}`; } catch { /* refused below */ }
    if (seen !== `${name}/${GUARD_VERSION}`) return `${name}: the deployed version has no compatible guard (${seen}).`;
    if (name === AWARD && (!Number.isInteger(status?.booking) || booking !== String(status.booking))) return `${name}: the deployed version books in way ${booking ?? "unknown"}, the database needs ${status?.booking ?? "unknown"}.`;
  }
  return null;
}
export async function functionProblems(target, names, known) {
  const status = known ?? (names.includes(AWARD) ? await database(target) : null);
  return (await Promise.all(names.map((name) => functionProblem(target, name, status)))).filter(Boolean);
}

/** Does this checkout contain the guard for a function? */
const guardedSource = (name, read) => {
  try { return read(`supabase/functions/${name}/index.ts`).includes(`Deno.serve(previewGuarded("${name}", `) && read("supabase/functions/_shared/previewLock.ts").includes(`PREVIEW_GUARD_VERSION = "${GUARD_VERSION}"`); } catch { return false; }
};
/** @returns {Promise<string[]>} reasons against deploying; empty = allowed */
export async function deployProblems(target, names, read = (path) => readFileSync(path, "utf8")) {
  const status = await database(target), problems = databaseProblems(status);
  // Closing the preview signs out all of its sessions in the same step; only then may an unguarded version return.
  for (const name of names) if (!guardedSource(name, read) && status?.open !== false) problems.push(`${name}: this version has no compatible guard. Close the preview first (native_preview_close).`);
  // Holds for a closed preview as well: this is about the bookings of every user.
  if (names.includes(AWARD)) {
    let version = null;
    try { version = bookingVersion(read(`supabase/functions/${AWARD}/index.ts`)); } catch { /* refused below */ }
    problems.push(...bookingProblem(status));
    if (version === null || version !== status?.booking) problems.push(`${AWARD}: this version books in way ${version ?? "unknown"}, the database needs ${status?.booking ?? "unknown"}.`);
  }
  return problems;
}
export async function releaseProblems(target) {
  const status = await database(target), problems = [...databaseProblems(status), ...bookingProblem(status)];
  if (status?.open !== true) problems.push("The preview is closed (native_preview_open).");
  problems.push(...await functionProblems(target, PREVIEW_FUNCTIONS, status ?? {}));
  let deletion = "no answer";
  try { deletion = (await ask(`${target.url}/functions/v1/delete-account`, { method: "OPTIONS" })).status; } catch { /* refused below */ }
  if (deletion !== 404) problems.push(`delete-account must not be deployed (${deletion}).`);
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [mode, ...names] = process.argv.slice(2);
  const target = { url: (process.env.MYLVL_SUPABASE_URL ?? "").replace(/\/$/, ""), key: process.env.MYLVL_SUPABASE_PUBLISHABLE_KEY ?? "" };
  let problems;
  if (!target.url || !target.key) problems = ["MYLVL_SUPABASE_URL or MYLVL_SUPABASE_PUBLISHABLE_KEY is not set in this environment."];
  else if (mode === "release" && !names.length) problems = await releaseProblems(target);
  else if (!names.length || names.some((name) => !PREVIEW_FUNCTIONS.includes(name))) problems = ["Unknown check or function."];
  else if (mode === "deploy") problems = await deployProblems(target, names);
  else if (mode === "functions") {
    const until = Date.now() + Number(process.env.WAIT_SECONDS ?? 120) * 1000;
    while ((problems = await functionProblems(target, names)).length && Date.now() < until) await new Promise((resolve) => { setTimeout(resolve, 3000); });
  } else problems = ["Unknown check or function."];
  for (const problem of problems) console.log(`::error::${problem}`);
  if (problems.length) process.exit(1);
  console.log("The protection is active.");
}
