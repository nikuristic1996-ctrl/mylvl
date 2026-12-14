import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Phase 9.1a (Codex P2): srcSet width descriptors must equal the real pixel widths of the character files.
const source = readFileSync(new URL("../src/components/cp/Character.tsx", import.meta.url), "utf8");
const FILES = { male: ["avatar-male-sm.webp", "avatar-male.webp"], female: ["avatar-female-sm.webp", "avatar-female.webp"], coach: ["coach-peki-sm.webp", "coach-peki.webp"] };

/** Pixel size from a WebP header (VP8, VP8L or VP8X). */
function webpSize(file) {
  const d = readFileSync(new URL(`../src/assets/characters/${file}`, import.meta.url));
  assert.equal(d.toString("ascii", 0, 4), "RIFF"); assert.equal(d.toString("ascii", 8, 12), "WEBP");
  const chunk = d.toString("ascii", 12, 16);
  if (chunk === "VP8X") return { width: d.readUIntLE(24, 3) + 1, height: d.readUIntLE(27, 3) + 1, alpha: (d[20] & 0x10) !== 0 };
  if (chunk === "VP8L") { const v = d.readUInt32LE(21); return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1, alpha: true }; }
  return { width: d.readUInt16LE(26) & 0x3fff, height: d.readUInt16LE(28) & 0x3fff, alpha: false };
}

test("declared character sizes equal the real file dimensions", () => {
  for (const [kind, [small, large]] of Object.entries(FILES)) {
    const row = new RegExp(`${kind}: \\{ width: (\\d+), height: (\\d+), smallWidth: (\\d+), smallHeight: (\\d+) \\}`).exec(source);
    assert.ok(row, `size row for ${kind}`);
    const [, width, height, smallWidth, smallHeight] = row.map(Number);
    const s = webpSize(small), l = webpSize(large);
    assert.deepEqual([s.width, s.height], [smallWidth, smallHeight], `${small}`);
    assert.deepEqual([l.width, l.height], [width, height], `${large}`);
    assert.ok(s.alpha && l.alpha, `${kind} keeps its transparent background`);
  }
});

test("srcSet uses width descriptors from the declared widths, not the heights", () => {
  assert.match(source, /`\$\{art\.small\} \$\{art\.smallWidth\}w, \$\{art\.large\} \$\{art\.width\}w`/);
  assert.doesNotMatch(source, /480w|900w/);
  assert.equal((source.match(/srcSet=\{srcSetFor\(art\)\}/g) ?? []).length, 2, "figure and portrait both offer both files");
});
