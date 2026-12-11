// Phase 6.18 review 2 (P3): the row limit of peki_read_activity_basis applies BEFORE the JSON
// aggregation. Runs against the disposable CI database after the safety migration, as the
// superuser (auto_explain is loaded per session). Synthetic users only.
//
// For a user with far more rows than the limit, the executed plans of the function's statement
// are captured with auto_explain (ANALYZE, nested statements) and every Aggregate node's input
// is measured: it must never exceed 1001 rows, although the tables hold 5000 rows in the window.
// With the aggregation over all rows (and only a count check afterwards) this test fails.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, "DATABASE_URL must point at a disposable PostgreSQL service");

function run(sql) {
  return new Promise((resolve) => {
    const child = spawn("psql", [databaseUrl, "-X", "-qAt"], { stdio: ["pipe", "pipe", "pipe"] });
    child.stdin.end(sql);
    let stdout = "", stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => stdout += chunk);
    child.stderr.setEncoding("utf8").on("data", (chunk) => stderr += chunk);
    child.on("close", (code) => resolve({ code, stdout: stdout.trim(), stderr }));
  });
}
async function ok(sql) {
  const result = await run(sql + "\n");
  assert.equal(result.code, 0, result.stderr);
  assert.doesNotMatch(result.stderr, /ERROR/, result.stderr);
  return result;
}

// Every JSON plan auto_explain printed (one per executed statement).
function plans(text) {
  const found = [];
  let index = text.indexOf("{");
  while (index !== -1) {
    let depth = 0, inString = false, escaped = false, end = -1;
    for (let i = index; i < text.length; i += 1) {
      const char = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === "\"") inString = false;
      } else if (char === "\"") inString = true;
      else if (char === "{") depth += 1;
      else if (char === "}" && (depth -= 1) === 0) { end = i; break; }
    }
    if (end === -1) break;
    try {
      const parsed = JSON.parse(text.slice(index, end + 1));
      if (parsed.Plan) found.push(parsed);
    } catch { /* not a plan */ }
    index = text.indexOf("{", end + 1);
  }
  return found;
}
function aggregateInputs(node, out = []) {
  const children = node.Plans ?? [];
  if (node["Node Type"] === "Aggregate") {
    out.push(children.reduce((sum, child) => sum + child["Actual Rows"] * child["Actual Loops"], 0));
  }
  for (const child of children) aggregateInputs(child, out);
  return out;
}

const explain = `
load 'auto_explain';
set auto_explain.log_min_duration = 0;
set auto_explain.log_analyze = on;
set auto_explain.log_timing = off;
set auto_explain.log_nested_statements = on;
set auto_explain.log_format = json;
set auto_explain.log_level = notice;
set client_min_messages = notice;
`;

async function seed(uid, rows) {
  await ok(`
insert into auth.users(id) values ('${uid}');
insert into public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km)
select gen_random_uuid(), '${uid}', 'walking', 'verified', now() - (n || ' minutes')::interval, 10, 1 from generate_series(1, ${rows}) n;
insert into public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality)
select '${uid}', 'limit-' || n, 'walking', now() - (n || ' minutes')::interval, 600, 1000, 'complete' from generate_series(1, ${rows}) n;
analyze public.activities; analyze public.garmin_activity_imports;`);
}

// 1. 5000 rows per table in the window: explicit error, and no aggregate ever sees more than 1001 rows.
{
  const uid = "aabbccdd-0000-4000-8000-00000000f501";
  await seed(uid, 5000);
  const result = await run(explain + `select public.peki_read_activity_basis('${uid}', now() - interval '58 days');\n`);
  assert.match(result.stderr, /ERROR:\s+activity basis exceeds 1000 rows per table/, "5000 rows must be refused");
  assert.equal(result.stdout, "", "no basis may be returned above the limit");
  const inputs = plans(result.stderr).flatMap((plan) => aggregateInputs(plan.Plan));
  assert.ok(inputs.length >= 2, `aggregates of both tables must be captured, got ${inputs.length}`);
  assert.ok(Math.max(...inputs) <= 1001, `an aggregate received ${Math.max(...inputs)} rows (limit 1001)`);
  assert.ok(inputs.filter((rows) => rows === 1001).length >= 2, `both tables must stop at 1001 rows: ${inputs}`);
}

// 2. Exactly 1000 rows per table: complete, in the documented order, and the fingerprint is the
//    hash of exactly the delivered rows; the aggregates see 1000 rows.
{
  const uid = "aabbccdd-0000-4000-8000-00000000f502";
  await seed(uid, 1000);
  const result = await ok(explain + `
select (select jsonb_agg(x->>'id') from jsonb_array_elements(b->'activities') x)
        = (select jsonb_agg(a.id::text order by a.activity_date desc, a.id) from public.activities a where a.user_id = '${uid}')
    and (select jsonb_agg(x->>'provider_activity_id') from jsonb_array_elements(b->'imports') x)
        = (select jsonb_agg(g.provider_activity_id order by g.started_at desc, g.provider_activity_id) from public.garmin_activity_imports g where g.user_id = '${uid}')
    and b->>'fingerprint' = 'v2:' || encode(sha256(convert_to((b->'activities')::text || '#' || (b->'imports')::text, 'UTF8')), 'hex')
  from (select public.peki_read_activity_basis('${uid}', now() - interval '58 days') as b) s;`);
  assert.equal(result.stdout.split("\n").filter(Boolean).at(-1), "t", "1000 rows must be delivered completely, in order, with their own fingerprint");
  const inputs = plans(result.stderr).flatMap((plan) => aggregateInputs(plan.Plan));
  assert.ok(inputs.filter((rows) => rows === 1000).length >= 2, `both tables must deliver all 1000 rows: ${inputs}`);
}

console.log("PEKI activity basis limit: at most 1001 rows reach the aggregation, 1000 rows complete with their fingerprint");
