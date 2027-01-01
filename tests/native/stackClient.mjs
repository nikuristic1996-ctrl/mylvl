// Shared by the checks against a DISPOSABLE local Supabase (run-stack-checks.sh). Synthetic accounts only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const { SUPABASE_URL: url, SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service, DATABASE_URL: database, JWT_SECRET: secret } = process.env;
for (const address of [url, database]) assert.equal(new URL(address ?? "https://missing").hostname, "127.0.0.1", "Only a disposable local Supabase.");
const ORIGIN = "https://mylvl-chi.vercel.app", PASSWORD = "Synthetic-Pass-1";
const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const psql = (...args) => execFileSync("psql", [database, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", ...args], { encoding: "utf8" }).trim();
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const claims = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url"));
const signed = (payload, key = secret) => { const text = `${part({ alg: "HS256", typ: "JWT" })}.${part(payload)}`; return `${text}.${createHmac("sha256", key).update(text).digest("base64url")}`; };

/** Fingerprint of every row of every MYLVL table and of the accounts; the lock table itself is the only exception. */
const TABLES = psql("-c", "select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and relname<>'native_preview_sessions' order by 1").split("\n");
const everything = () => Object.fromEntries(psql("-c", TABLES.map((table) => `select '${table}', count(*), md5(coalesce(string_agg(t::text, '|' order by t::text), '')) from public.${table} t`).join(" union all ")).split("\n").map((line) => [line.split("|")[0], line]));

async function account(id) {
  const email = `lock-${randomUUID()}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ ...(id ? { id } : {}), email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  psql("-v", `user=${data.user.id}`, "-f", "tests/native/account-seed.sql");
  return { id: data.user.id, email };
}
async function signIn({ email }) {
  const { data, error } = await createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }).auth.signInWithPassword({ email, password: PASSWORD });
  assert.ifError(error);
  return data.session;
}
const answer = async (response) => { const text = await response.text(); let body = text; try { body = JSON.parse(text); } catch { /* no JSON */ } return { status: response.status, body, headers: response.headers }; };
const send = async (address, method, body, headers) => answer(await fetch(address, { method, headers: { "content-type": "application/json", origin: ORIGIN, ...headers }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }));
const bearer = (token) => (token ? { authorization: `Bearer ${token}` } : {});
const data = (method, path, body, token, headers = {}) => send(`${url}/rest/v1/${path}`, method, body, { apikey: anon, ...bearer(token), ...headers });
const lock = async (token) => (await data("POST", "rpc/native_preview_lock", {}, token)).body;
const screenshot = (change = {}) => { const key = randomUUID(); return { requestKey: key, activity: { type: "Running", date: new Date(Date.now() - 36e5 * 5).toISOString(), duration: 30, distance: 5, source: "screenshot", sourceKey: key, screenshotConfirmed: true, proofDigest: key.replaceAll("-", "").repeat(2), demo: false, ...change } }; };
export { ORIGIN, PASSWORD, admin, psql, sleep, part, claims, signed, TABLES, everything, account, signIn, send, bearer, data, lock, screenshot, url, anon, service, database };
