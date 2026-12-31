// Checks a native web bundle before it is packed into an app: no secrets, no service worker, and a demo bundle that
// knows no Supabase project. Usage: node native/tools/check-bundle.mjs <directory> [demo|readonly|live]
import { readdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

/** Returns the problems of one file's text; never the found value itself (CI logs are public). */
export function bundleProblems(text, profile) {
  const problems = [];
  if (/sb_secret_[A-Za-z0-9]/.test(text)) problems.push("Supabase secret key");
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) problems.push("private key");
  if (/GOCSPX-[A-Za-z0-9_-]{10}/.test(text)) problems.push("Google OAuth client secret");
  if (/\b(sk-[A-Za-z0-9_-]{20}|gh[pousr]_[A-Za-z0-9]{30})/.test(text)) problems.push("API token");
  for (const [, payload] of text.matchAll(/\beyJ[\w-]{10,}\.(eyJ[\w-]{10,})\.[\w-]{10,}/g)) {
    let role = null;
    try { role = JSON.parse(Buffer.from(payload, "base64url").toString()).role; } catch { /* unreadable: reported below */ }
    if (role !== "anon") problems.push("JWT that is not the public anon key");
    else if (profile === "demo") problems.push("Supabase key in a demo bundle");
  }
  if (profile === "demo" && /https:\/\/[a-z0-9]{15,}\.supabase\.co/.test(text)) problems.push("Supabase project in a demo bundle");
  if (profile === "demo" && /sb_publishable_[A-Za-z0-9]/.test(text)) problems.push("Supabase key in a demo bundle");
  if (profile !== "demo" && /demo@mylvl\.test/.test(text)) problems.push("demo backend in a real bundle");
  if (/https:\/\/(cdn\.jsdelivr\.net|unpkg\.com|storage\.googleapis\.com)\//.test(text)) problems.push("program code or a model from another server");
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directory, profile = "demo"] = process.argv.slice(2);
  const files = (await readdir(directory, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
  let failed = files.length === 0 || !files.some((file) => file.name === "index.html");
  if (failed) console.error("No app bundle found.");
  for (const file of files) {
    const path = `${file.parentPath}/${file.name}`;
    let problems = bundleProblems(await readFile(path, "utf8"), profile);
    // The unchanged OCR library names its CDN as a default; the app always passes its own addresses and the policy blocks others.
    if (/[\\/]media[\\/](ocr|licenses)[\\/]/.test(path)) problems = problems.filter((problem) => !problem.startsWith("program code"));
    if (/^(sw|workbox-.*)\.js$|\.webmanifest$|\.map$/.test(file.name)) problems.push("file does not belong in a native bundle");
    for (const problem of problems) { failed = true; console.error(`${path}: ${problem}`); }
  }
  if (failed) process.exit(1);
  console.log(`${files.length} files checked (${profile}): no secrets, no service worker.`);
}
