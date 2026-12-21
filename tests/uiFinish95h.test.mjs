// Phase 9.5h: final UI clean-up rules (inline styles, buttons, reduced motion, planned integrations).
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const tsx = walk("src").filter((path) => path.endsWith(".tsx"));

test("inline styles only carry runtime values (bar widths/heights, swatch colours, character geometry)", () => {
  const offenders = [];
  for (const path of tsx) {
    for (const match of readFileSync(path, "utf8").matchAll(/style=\{\{([^}]*)\}\}/g)) {
      const body = match[1];
      if (/\b(fontSize|fontWeight|fontFamily|margin\w*|display|gap|flex|background)\b\s*:/.test(body)) offenders.push(`${path}: ${body.trim()}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("legacy primary/secondary buttons are left only in the camera, nose counter and OCR import flows", () => {
  const legacy = tsx.filter((path) => /className="[^"]*\b(primary|secondary)-button\b|\? "(primary|secondary)-button"/.test(readFileSync(path, "utf8")));
  assert.deepEqual(legacy.map((path) => path.replace(/\\/g, "/")).sort(), [
    "src/features/camera/ExerciseCamera.tsx",
    "src/features/camera/NoseCounter.tsx",
    "src/pages/ImportPage.tsx",
  ]);
});

test("reduced motion: app-wide transition safety net and no forced smooth scrolling", () => {
  assert.match(read("src/styles/cp.css"), /@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{ transition-duration: 0\.01ms !important; scroll-behavior: auto !important; \}/);
  for (const path of tsx) assert.doesNotMatch(readFileSync(path, "utf8"), /behavior: "smooth"/, path);
  assert.match(read("src/components/cp/motion.ts"), /prefers-reduced-motion: reduce/);
});

test("import: Apple Health and Strava share one planned row without actions or connection states", () => {
  const page = read("src/pages/ImportPage.tsx");
  const row = page.slice(page.indexOf("cp-providers-soon"), page.indexOf("</div>", page.indexOf("cp-providers-soon")));
  assert.match(row, /t\("Apple Health"\), "Strava"/);
  assert.match(row, /t\("Coming soon"\)/);
  assert.doesNotMatch(row, /<button|<a |onClick|href=|Connected|Available/);
});

test("season rank bar reuses seasonRankProgress and is not striped like the level bar", () => {
  const page = read("src/pages/ProgressPage.tsx");
  assert.match(page, /seasonRankProgress\(/);
  const block = page.slice(page.indexOf('data-testid="season-rank-progress"'), page.indexOf("</div>\n      )}", page.indexOf('data-testid="season-rank-progress"')));
  assert.match(block, /<CpProgress [^>]*striped=\{false\}[^>]*tone="mint"/);
});
