import assert from "node:assert/strict";
import test from "node:test";
import { isNavActive, menuNav, mobileNav, nav, secondaryNav } from "../src/app/navigation.ts";

// Phase 8.4c: five bottom entries with CP in the centre; the menu is the header hamburger.
test("bottom navigation has five entries with CP exactly in the centre", () => {
  assert.deepEqual(mobileNav.map((item) => item.to), ["/", "/activities", "/peki", "/feed", "/ranking"]);
  assert.equal(mobileNav.findIndex((item) => item.center), 2);
  assert.equal(menuNav.to, "/menu");
});

test("exactly one of the bottom entries and the header menu is active for every route", () => {
  const all = [...mobileNav, menuNav];
  const expected = { "/": "/", "/activities": "/activities", "/import": "/activities", "/peki": "/peki", "/feed": "/feed", "/ranking": "/ranking",
    "/menu": "/menu", "/settings": "/menu", "/faq": "/menu", "/avatar": "/menu", "/progress": "/menu", "/unknown": "/", "/peki/": "/peki" };
  for (const [path, owner] of Object.entries(expected)) {
    const active = all.filter((item) => isNavActive(item, path)).map((item) => item.to);
    assert.deepEqual(active, [owner], path);
  }
});

test("desktop sidebar keeps every main and sub page, including the menu", () => {
  const targets = [...nav, ...secondaryNav].map((item) => item.to);
  for (const path of ["/", "/activities", "/peki", "/feed", "/ranking", "/menu", "/avatar", "/progress", "/import", "/faq", "/settings"]) assert.ok(targets.includes(path), path);
});
