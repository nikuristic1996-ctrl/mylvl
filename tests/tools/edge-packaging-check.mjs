// Edge Function packaging check (Phase 7.2b review, P2). NON-DEPLOYING.
//
// Runs the real Supabase CLI exactly as the production deployment does (`supabase functions deploy <name>
// --use-api`, started from the repository root), but against a local capture server instead of the Supabase
// Management API: a CLI profile points `api_url` to 127.0.0.1, the access token is a dummy and the project
// ref does not exist. The capture server records the multipart upload and answers 400, so nothing can be
// deployed. (Even if the profile were ignored, the dummy token and ref would be rejected by Supabase.)
//
// Checked for award-activity, garmin-personal, garmin-sections (prepared, not deployed) and peki-adaptive:
//   - the upload contains exactly the entry point and its local import graph (incl. shared/domain/**),
//     with repository-relative paths and byte-identical content;
//   - nothing from src/ or outside supabase/functions/ and shared/domain/ is uploaded;
//   - metadata: entry point path, verify_jwt = true;
//   - optional (--deno <path>): the uploaded files alone type-check (`deno check` in an empty directory).
//
// Usage: node tests/tools/edge-packaging-check.mjs [--cli <supabase binary>] [--deno <deno binary>]
// Network: the CLI is started with DO_NOT_TRACK=1; it only talks to the local capture server.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, normalize, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FUNCTIONS = ["award-activity", "garmin-personal", "garmin-sections", "peki-adaptive"];
const FAKE_REF = "packagingcheckzzzzzz"; // 20 lowercase letters: valid format, not a real project
const FAKE_TOKEN = "sbp_" + "0".repeat(40);

const args = process.argv.slice(2);
const option = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
const cli = option("--cli") ?? "supabase";
const deno = option("--deno");

/** Local, relative static imports of a module (`import … from "./x.ts"`, `export … from`, `import("./x.ts")`). */
function localImports(file) {
  const source = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const specifiers = [...source.matchAll(/(?:import|export)\s[^"'`;]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g)]
    .map((match) => match[1] ?? match[2] ?? match[3]);
  return specifiers.filter((specifier) => specifier.startsWith(".")).map((specifier) => resolve(dirname(file), specifier));
}
function localGraph(entry) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const requested = queue.pop();
    // Deno needs explicit extensions; an unresolvable import is kept as-is and reported as missing.
    const file = [requested, requested + ".ts", requested + ".tsx"].find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? requested;
    if (seen.has(file)) continue;
    seen.add(file);
    if (existsSync(file)) queue.push(...localImports(file));
  }
  return [...seen].map((file) => relative(ROOT, file).split("\\").join("/")).sort();
}

/** Parses a multipart/form-data body into { files: Map<filename, Buffer>, fields: Map<name, string> }. */
function parseMultipart(body, contentType) {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(contentType ?? "");
  if (!boundary) throw new Error("upload is not multipart/form-data");
  const marker = Buffer.from("--" + (boundary[1] ?? boundary[2]));
  const files = new Map();
  const fields = new Map();
  let start = body.indexOf(marker);
  while (start >= 0) {
    const next = body.indexOf(marker, start + marker.length);
    if (next < 0) break;
    const part = body.subarray(start + marker.length + 2, next - 2); // skip CRLF after marker, CRLF before next
    const split = part.indexOf("\r\n\r\n");
    const head = part.subarray(0, split).toString();
    const content = part.subarray(split + 4);
    const name = /name="([^"]*)"/.exec(head)?.[1];
    const filename = /filename="([^"]*)"/.exec(head)?.[1];
    if (filename !== undefined) files.set(filename, content);
    else if (name) fields.set(name, content.toString());
    start = next;
  }
  return { files, fields };
}

/** Runs a command without blocking this process (the capture server must keep answering). */
function run(command, commandArgs, options) {
  return new Promise((done) => {
    const child = spawn(command, commandArgs, { ...options, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    const timer = setTimeout(() => child.kill("SIGKILL"), options.timeout ?? 120_000);
    child.on("error", (error) => { clearTimeout(timer); done({ status: null, output: output + String(error) }); });
    child.on("close", (status) => { clearTimeout(timer); done({ status, output }); });
  });
}

const captured = [];
const server = createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    captured.push({ method: req.method, url: req.url, contentType: req.headers["content-type"], body: Buffer.concat(chunks) });
    res.writeHead(req.method === "GET" ? 404 : 400, { "content-type": "application/json" });
    res.end(JSON.stringify({ message: "packaging check: capture only, nothing is deployed" }));
  });
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
const apiUrl = `http://127.0.0.1:${server.address().port}`;

// Work on a copy that contains only what a deployment can see, so the CLI writes nothing into the repo.
const work = mkdtempSync(join(tmpdir(), "mylvl-edge-packaging-"));
const failures = [];
try {
  // Only supabase/ and shared/ are copied: an import of anything else (e.g. src/) cannot be packaged.
  for (const folder of ["supabase", "shared"].filter((name) => existsSync(join(ROOT, name)))) cpSync(join(ROOT, folder), join(work, folder), { recursive: true, filter: (path) => !path.includes(`${join("supabase", ".temp")}`) });
  const profile = join(work, "capture-profile.yaml");
  writeFileSync(profile, `name: packaging-check\napi_url: ${apiUrl}\ndashboard_url: ${apiUrl}\nproject_host: 127.0.0.1\n`);
  const env = { ...process.env, SUPABASE_ACCESS_TOKEN: FAKE_TOKEN, DO_NOT_TRACK: "1", SUPABASE_NO_UPDATE_NOTIFIER: "1", HOME: work };
  delete env.SUPABASE_DB_PASSWORD;
  const version = spawnSync(cli, ["--version"], { cwd: work, encoding: "utf8", env });
  console.log(`Supabase CLI ${version.stdout.trim() || "(unknown)"}; capture server ${apiUrl}`);

  for (const name of FUNCTIONS) {
    const before = captured.length;
    const deploy = await run(cli, ["functions", "deploy", name, "--use-api", "--project-ref", FAKE_REF, "--profile", profile, "--yes"],
      { cwd: work, env, timeout: 120_000 });
    const upload = captured.slice(before).find((request) => request.method === "POST" && request.url?.startsWith(`/v1/projects/${FAKE_REF}/functions/deploy`));
    if (!upload) {
      failures.push(`${name}: the CLI sent no upload to the capture server (exit ${deploy.status}): ${deploy.output.slice(-400)}`);
      continue;
    }
    const { files, fields } = parseMultipart(upload.body, upload.contentType);
    const metadata = JSON.parse(fields.get("metadata") ?? "{}");
    const entry = `supabase/functions/${name}/index.ts`;
    const expected = localGraph(join(ROOT, entry));
    const uploaded = [...files.keys()].sort();
    const problems = [];
    if (metadata.entrypoint_path !== entry) problems.push(`entrypoint_path is ${metadata.entrypoint_path}`);
    if (metadata.verify_jwt !== true) problems.push("verify_jwt is not true");
    const missing = expected.filter((file) => !files.has(file));
    const extra = uploaded.filter((file) => !expected.includes(file));
    if (missing.length) problems.push(`missing from upload: ${missing.join(", ")}`);
    if (extra.length) problems.push(`unexpected files in upload: ${extra.join(", ")}`);
    for (const file of uploaded) {
      if (normalize(file).startsWith("..") || !/^(supabase\/functions|shared\/domain)\//.test(file)) problems.push(`file outside the allowed roots: ${file}`);
      else if (!existsSync(join(ROOT, file)) || !files.get(file).equals(readFileSync(join(ROOT, file)))) problems.push(`content differs from the repository: ${file}`);
    }
    if (!problems.length && deno) {
      // The uploaded files alone must be a complete, type-correct program (what the server bundles).
      const isolated = mkdtempSync(join(tmpdir(), `mylvl-edge-upload-${name}-`));
      for (const [file, content] of files) { mkdirSync(dirname(join(isolated, file)), { recursive: true }); writeFileSync(join(isolated, file), content); }
      const check = await run(deno, ["check", "--quiet", "--no-config", entry], { cwd: isolated, timeout: 300_000 });
      if (check.status !== 0) problems.push(`deno check of the uploaded files failed: ${check.output.slice(-600)}`);
      rmSync(isolated, { recursive: true, force: true });
    }
    const shared = uploaded.filter((file) => file.startsWith("shared/domain/")).length;
    console.log(`${problems.length ? "FAIL" : "ok  "} ${name}: ${uploaded.length} files (${shared} from shared/domain), entrypoint ${metadata.entrypoint_path}, verify_jwt ${metadata.verify_jwt}${deno && !problems.length ? ", uploaded files type-check" : ""}`);
    for (const problem of problems) failures.push(`${name}: ${problem}`);
  }
  const foreign = captured.filter((request) => !request.url?.startsWith(`/v1/projects/${FAKE_REF}`));
  if (foreign.length) failures.push(`unexpected API calls: ${foreign.map((request) => `${request.method} ${request.url}`).join(", ")}`);
} finally {
  server.close();
  rmSync(work, { recursive: true, force: true });
}
if (failures.length) {
  console.error(failures.map((failure) => "  - " + failure).join("\n"));
  process.exit(1);
}
console.log("Edge Function packaging check passed (nothing was deployed).");
