/**
 * supabase/proposals/activity_run_details.sql on a DISPOSABLE local database of its own: same contract as the TypeScript code,
 * separation of users, no recording from a browser, deletion with activity, Garmin import and account, clean rollback.
 * DATABASE_URL (localhost only) names any existing database of the server. No production data.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { CASES } from "./run-details-cases.mjs";

const base = process.env.DATABASE_URL ?? "";
if (!/^postgresql:\/\/[^@]+@(localhost|127\.0\.0\.1):/.test(base)) throw new Error("only a local, disposable database");
const NAME = "run_details_check", url = base.replace(/\/[^/]+$/, "/" + NAME), FILE = "supabase/proposals/activity_run_details.sql";
const psql = (target, args, input) => execFileSync("psql", [target, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", ...args], { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const sql = (text) => psql(url, ["-1"], text), q = (v) => "'" + String(v).replaceAll("'", "''") + "'", json = (v) => q(JSON.stringify(v)) + "::jsonb";
const A = "a0000000-0000-4000-8000-0000000000a1", B = "b0000000-0000-4000-8000-0000000000b1", run = (n) => `c0000000-0000-4000-8000-0000000000${n}`;
const as = (role, user, text) => `set local role ${role}; set local request.jwt.claims = ${q(JSON.stringify({ sub: user, role }))}; ${text}`;
const refused = (text, pattern, label) => { let error; try { sql(text); } catch (e) { error = String(e.stderr); } assert.ok(error, label + ": not refused"); assert.match(error, pattern, label); };
const row = (user, origin, { activity, provider, details = { v: 1, averageHeartRateBpm: 146 } }) => `insert into public.activity_run_details(user_id, origin, activity_id, provider_activity_id, details) values (${q(user)}, ${q(origin)}, ${activity ? q(activity) : "null"}, ${provider ? q(provider) : "null"}, ${json(details)});`;

psql(base, ["-c", `drop database if exists ${NAME}`]); psql(base, ["-c", `create database ${NAME}`]);
try {
  // Only what the proposal touches, with the keys of production (schema.sql, 20261130100000_garmin_personal_provider.sql).
  sql(`do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role'] loop if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I', r); end if; end loop; end $$;
    alter role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    create table public.activities(id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade); alter table public.activities enable row level security;
    create policy own on public.activities for select to authenticated using (auth.uid() = user_id);
    create table public.garmin_activity_imports(user_id uuid not null references auth.users(id) on delete cascade, provider_activity_id text not null, primary key (user_id, provider_activity_id));
    insert into auth.users values (${q(A)}), (${q(B)});
    insert into public.activities values (${q(run("01"))}, ${q(A)}), (${q(run("02"))}, ${q(A)}), (${q(run("11"))}, ${q(B)});
    insert into public.garmin_activity_imports values (${q(A)}, 'g1'), (${q(A)}, 'g2'), (${q(B)}, 'g1');`);
  psql(url, ["-1", "-f", FILE]);

  const answers = sql(CASES.map((c) => `select public.run_details_ok(${json(c.details)}, ${q(c.origin)});`).join("\n")).split("\n");
  assert.deepEqual(answers.map((a, i) => `${CASES[i].name}: ${a === "t"}`), CASES.map((c) => `${c.name}: ${c.valid}`), "the database checks the same contract as the app");

  // The runner stores, completes and reads own values.
  sql(as("authenticated", A, row(A, "screenshot", { activity: run("01") }) + row(A, "entered", { activity: run("01"), details: { v: 1, rpe: 4 } }) + row(A, "screenshot", { activity: run("02") })));
  sql(as("authenticated", A, `insert into public.activity_run_details(user_id, origin, activity_id, details) values (${q(A)}, 'screenshot', ${q(run("01"))}, '{"v":1,"averageHeartRateBpm":147}') on conflict (activity_id, origin) do update set details = excluded.details;`));
  sql(as("service_role", A, row(A, "recorded", { provider: "g1", details: CASES.find((c) => c.name === "recorded series with gaps").details }) + row(A, "recorded", { provider: "g2" }) + row(B, "recorded", { provider: "g1" })));
  sql(as("authenticated", B, row(B, "screenshot", { activity: run("11") })));
  const count = (user, where = "true") => Number(sql(as("authenticated", user, `select count(*) from public.activity_run_details where ${where};`)));
  assert.equal(count(A), 5); assert.equal(count(B), 2);
  assert.equal(count(B, `user_id = ${q(A)}`), 0, "nobody sees the values of somebody else");
  sql(as("authenticated", B, "update public.activity_run_details set details = '{\"v\":1,\"rpe\":9}' where origin <> 'recorded'; delete from public.activity_run_details where user_id <> auth.uid();"));
  assert.equal(count(A, "details->>'rpe' = '9'"), 0); assert.equal(count(A), 5);

  refused(as("anon", A, "select count(*) from public.activity_run_details;"), /permission denied/, "anon reads");
  refused(as("authenticated", B, row(A, "entered", { activity: run("02"), details: { v: 1, rpe: 4 } })), /row-level security/, "row for another account");
  refused(as("authenticated", B, row(B, "entered", { activity: run("02"), details: { v: 1, rpe: 4 } })), /row-level security/, "own row on somebody else's activity");
  refused(as("authenticated", A, row(A, "recorded", { provider: "g1" })), /row-level security/, "a browser claims a recording");
  refused(as("authenticated", A, `update public.activity_run_details set activity_id = ${q(run("11"))} where origin = 'entered';`), /row-level security/, "moved to somebody else's activity");
  refused(as("authenticated", A, `update public.activity_run_details set origin = 'recorded', provider_activity_id = 'g1', activity_id = null where origin = 'entered';`), /row-level security|unique/, "turned into a recording");
  refused(row(A, "recorded", { activity: run("01") }), /check constraint/, "recording without its import");
  refused(row(A, "screenshot", { activity: run("02"), details: { v: 1, series: { seconds: [0, 5], heartRateBpm: [98, 99] } } }), /check constraint/, "series from a screenshot");
  refused(row(A, "recorded", { provider: "unknown" }), /foreign key/, "unknown import");

  sql(`delete from public.activities where id = ${q(run("01"))}; delete from public.garmin_activity_imports where user_id = ${q(A)} and provider_activity_id = 'g1';`);
  assert.equal(count(A), 2, "deleted with the activity and with the import");
  sql(as("authenticated", A, `delete from public.activity_run_details where activity_id = ${q(run("02"))};`)); assert.equal(count(A), 1, "single values can be deleted");
  sql(`delete from auth.users where id = ${q(A)};`);
  assert.equal(sql(`select count(*) from public.activity_run_details where user_id = ${q(A)};`), "0", "deleted with the account"); assert.equal(count(B), 2, "the other account is unchanged");
  sql("drop table public.activity_run_details; drop function public.run_details_ok(jsonb, text); drop function public.run_detail_numbers_ok(jsonb, jsonb);");
  console.log(`activity_run_details: ${CASES.length} documents, separation of users, deletion and rollback checked`);
} finally { psql(base, ["-c", `drop database if exists ${NAME} with (force)`]); }
