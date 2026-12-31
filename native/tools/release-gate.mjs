// Conditions of mobile-release.yml. Everything unknown, missing or unreadable is a refusal; nothing here changes a setting.
//   node native/tools/release-gate.mjs approval            before any release job (inputs, commit, protected environment)
//   node native/tools/release-gate.mjs values NAME …       inside a release job: the named variables/secrets are present
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const ENVIRONMENT = "mobile-release";
export const PLATFORMS = ["android", "ios", "personal-preview-android"];
export const PREVIEW_LOCK_MIGRATION = "native_preview_readonly";

/** @returns {string[]} reasons against this release; empty = allowed */
export function approvalProblems({ event, ref, sha, checkedOut, inputs, repositorySecrets, environment, branches, migrations }) {
  const problems = [];
  const need = (ok, text) => { if (ok !== true) problems.push(text); };
  need(event === "workflow_dispatch", "Only a manual start is allowed.");
  need(ref === "refs/heads/main", "Only main is released.");
  need(PLATFORMS.includes(inputs?.platform), "Unknown platform.");
  need(/^[0-9a-f]{40}$/.test(inputs?.commit ?? ""), "approved_commit must be the full 40-character commit.");
  need(Boolean(sha) && inputs?.commit === sha && checkedOut === sha, "approved_commit is not the commit this run was started on.");
  need(inputs?.confirmed === "true", "The release was not confirmed.");
  need(/^[1-9]\d{0,8}$/.test(inputs?.versionCode ?? ""), "version_code must be a positive whole number.");
  // This check runs outside the environment: a signing secret it can see is stored for the whole repository.
  need(Array.isArray(repositorySecrets) && repositorySecrets.length === 0, `Signing secrets belong into the environment ${ENVIRONMENT} only${repositorySecrets?.length ? `; remove from the repository: ${repositorySecrets.join(", ")}` : ""}.`);
  // GitHub silently creates a missing environment without any protection as soon as a job names it.
  need(environment?.name === ENVIRONMENT, `The environment ${ENVIRONMENT} does not exist or cannot be read.`);
  const rules = Array.isArray(environment?.protection_rules) ? environment.protection_rules : [];
  need(rules.some((rule) => rule?.type === "required_reviewers" && Array.isArray(rule.reviewers) && rule.reviewers.length > 0), `${ENVIRONMENT} has no required reviewer.`);
  need(environment?.deployment_branch_policy?.custom_branch_policies === true && Array.isArray(branches) && branches.length === 1 && branches[0]?.name === "main" && (branches[0].type ?? "branch") === "branch",
    `${ENVIRONMENT} must be limited to the branch main.`);
  if (inputs?.platform === "personal-preview-android") {
    need(Array.isArray(migrations) && migrations.some((entry) => entry?.name === PREVIEW_LOCK_MIGRATION), "The server write lock is not recorded as applied (supabase/production-migrations.json).");
  }
  return problems;
}

/**
 * An old-style key (eyJ…) passes here; the build refuses every role but "anon" (src/native/config.ts).
 * @returns {string[]} the names that are empty or obviously wrong; never a value
 */
export function valueProblems(names, env) {
  if (!names.length) return ["No names given."];
  const problems = names.filter((name) => !env[name]?.trim()).map((name) => `${name} is not set in the environment ${ENVIRONMENT}.`);
  if (names.includes("VITE_SUPABASE_URL") && env.VITE_SUPABASE_URL && !/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(env.VITE_SUPABASE_URL)) problems.push("VITE_SUPABASE_URL is not a Supabase project address.");
  if (names.includes("VITE_SUPABASE_PUBLISHABLE_KEY") && env.VITE_SUPABASE_PUBLISHABLE_KEY && !/^(sb_publishable_[\w-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+)$/.test(env.VITE_SUPABASE_PUBLISHABLE_KEY)) problems.push("VITE_SUPABASE_PUBLISHABLE_KEY is not a publishable key.");
  return problems;
}

async function approval(env) {
  const api = async (path) => {
    const response = await fetch(`${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/environments/${ENVIRONMENT}${path}`, {
      headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20_000) });
    return response.ok ? await response.json() : null;
  };
  const attempt = async (read) => { try { return await read(); } catch { return null; } };
  return approvalProblems({
    event: env.GITHUB_EVENT_NAME, ref: env.GITHUB_REF, sha: env.GITHUB_SHA,
    checkedOut: await attempt(() => execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim()),
    inputs: { platform: env.PLATFORM, commit: env.APPROVED_COMMIT, confirmed: env.CONFIRMED, versionCode: env.VERSION_CODE },
    // Names only: the workflow passes "true" or "false" per secret, never a value.
    repositorySecrets: await attempt(() => Object.entries(JSON.parse(env.REPOSITORY_SECRETS)).filter(([, present]) => present !== false).map(([name]) => name)),
    environment: await attempt(() => api("")),
    branches: await attempt(async () => (await api("/deployment-branch-policies?per_page=100"))?.branch_policies),
    migrations: await attempt(() => JSON.parse(readFileSync("supabase/production-migrations.json", "utf8")).migrations),
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [mode, ...names] = process.argv.slice(2);
  const problems = mode === "approval" ? await approval(process.env) : mode === "values" ? valueProblems(names, process.env) : ["Unknown check."];
  for (const problem of problems) console.log(`::error::${problem}`);
  if (problems.length) process.exit(1);
  console.log("All conditions are met.");
}
