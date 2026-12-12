import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";

// Phase 7.2a: builds must install exactly the committed dependency tree.
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("package-lock.json is versioned and matches package.json", async () => {
  const tracked = execFileSync("git", ["ls-files", "package-lock.json"], { cwd: new URL("..", import.meta.url) }).toString().trim();
  assert.equal(tracked, "package-lock.json", "package-lock.json must be committed");
  const pkg = JSON.parse(await read("package.json"));
  const lock = JSON.parse(await read("package-lock.json"));
  assert.equal(lock.lockfileVersion, 3);
  const root = lock.packages[""];
  assert.deepEqual(root.dependencies ?? {}, pkg.dependencies ?? {});
  assert.deepEqual(root.devDependencies ?? {}, pkg.devDependencies ?? {});
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || !entry.resolved) continue;
    assert.match(entry.resolved, /^https:\/\/registry\.npmjs\.org\//, `${path} must come from the public npm registry`);
  }
});

test("Node version is pinned to the CI-tested major for CI, Vercel and local work", async () => {
  const pkg = JSON.parse(await read("package.json"));
  assert.equal(pkg.engines?.node, "22.x");
  assert.equal((await read(".nvmrc")).trim(), "22");
});

test("Vercel and every CI workflow install with npm ci from the committed lockfile", async () => {
  const vercel = JSON.parse(await read("vercel.json"));
  assert.equal(vercel.installCommand, "npm ci");
  const dir = new URL("../.github/workflows/", import.meta.url);
  for (const name of await readdir(dir)) {
    const workflow = await readFile(new URL(name, dir), "utf8");
    assert.doesNotMatch(workflow, /--package-lock-only|--package-lock=false|npm install --no-save/, `${name} must not regenerate or bypass the lockfile`);
    for (const match of workflow.matchAll(/actions\/setup-node@v4\n\s+with:\n([\s\S]*?)\n\s+- /g)) {
      assert.match(match[1], /node-version-file: \.nvmrc/, `${name} must use .nvmrc`);
    }
  }
});
