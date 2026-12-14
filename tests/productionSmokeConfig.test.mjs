// Phase 7.2d (second Codex review, P1): the smoke-test password may only ever go to the production Supabase
// origin. The origins are decided before any network access; everything else ends with exit code 2.
import assert from "node:assert/strict";
import test from "node:test";
import { LOCAL_FLAG, PRODUCTION_APP_ORIGIN, PRODUCTION_SUPABASE_ORIGIN, canonical, resolveOrigins } from "./prod-smoke/config.mjs";

const production = (values) => resolveOrigins([], values);
const local = (values) => resolveOrigins([LOCAL_FLAG], values);

test("production targets are the fixed origins of project frkkkzzippiaklonpkuw", () => {
  assert.equal(PRODUCTION_SUPABASE_ORIGIN, "https://frkkkzzippiaklonpkuw.supabase.co");
  assert.equal(PRODUCTION_APP_ORIGIN, "https://mylvl-chi.vercel.app");
  assert.deepEqual(production({}), { supabaseOrigin: PRODUCTION_SUPABASE_ORIGIN, appOrigin: PRODUCTION_APP_ORIGIN, local: false });
  assert.deepEqual(production({ PROD_SMOKE_SUPABASE_URL: PRODUCTION_SUPABASE_ORIGIN + "/", PROD_SMOKE_BASE_URL: PRODUCTION_APP_ORIGIN }),
    { supabaseOrigin: PRODUCTION_SUPABASE_ORIGIN, appOrigin: PRODUCTION_APP_ORIGIN, local: false });
});

test("any other Supabase URL is refused in production mode", () => {
  const refused = [
    "https://evil.example.test", // other domain
    "https://abcdefghijklmnopqrst.supabase.co", // other project
    "https://frkkkzzippiaklonpkuw.supabase.co.evil.test", // suffix trick
    "https://evil.frkkkzzippiaklonpkuw.supabase.co", // subdomain
    "https://x.supabase.co/frkkkzzippiaklonpkuw.supabase.co",
    "https://frkkkzzippiaklonpkuw.supabase.co:8443", // port
    "https://frkkkzzippiaklonpkuw.supabase.co:443", // explicit port, not the exact string
    "https://user:pass@frkkkzzippiaklonpkuw.supabase.co", // user info
    "https://frkkkzzippiaklonpkuw.supabase.co@evil.test", // user info, other host
    "https://frkkkzzippiaklonpkuw.supabase.co/rest/v1", // path
    "https://frkkkzzippiaklonpkuw.supabase.co?x=1", "https://frkkkzzippiaklonpkuw.supabase.co#x", // query, fragment
    "http://frkkkzzippiaklonpkuw.supabase.co", // plain HTTP
    "HTTPS://FRKKKZZIPPIAKLONPKUW.SUPABASE.CO", // case variant (string compare is exact)
    " https://frkkkzzippiaklonpkuw.supabase.co", "https://frkkkzzippiaklonpkuw.supabase.co//",
    "https://frkkkzzippiaklonpkuw.supabase.co.", // trailing dot
    "https://frkkkzzippiaklonpkuw%2esupabase.co", "https://xn--frkkkzzippiaklonpkuw.supabase.co",
    "http://127.0.0.1:4799", // loopback without the local flag
  ];
  for (const value of refused) {
    const result = production({ PROD_SMOKE_SUPABASE_URL: value });
    assert.match(result.error ?? "", /PROD_SMOKE_SUPABASE_URL must be exactly/, value);
  }
});

test("the app origin is fixed as well", () => {
  for (const value of ["https://mylvl-chi.vercel.app.evil.test", "https://evil.test", "https://a@mylvl-chi.vercel.app", "https://mylvl-chi.vercel.app/x", "http://localhost:4799"]) {
    assert.match(production({ PROD_SMOKE_BASE_URL: value }).error ?? "", /PROD_SMOKE_BASE_URL must be exactly/, value);
  }
});

test("local test-double mode: only with the command-line flag, loopback origins only, two different origins", () => {
  assert.deepEqual(local({ PROD_SMOKE_SUPABASE_URL: "http://127.0.0.1:4799", PROD_SMOKE_BASE_URL: "http://localhost:4799" }),
    { supabaseOrigin: "http://127.0.0.1:4799", appOrigin: "http://localhost:4799", local: true });
  for (const value of [undefined, "", PRODUCTION_SUPABASE_ORIGIN, "http://127.0.0.1", "http://127.0.0.1:4799/", "http://127.0.0.2:4799",
    "http://user@127.0.0.1:4799", "http://127.0.0.1:4799@evil.test", "http://localhost.evil.test:4799", "https://127.0.0.1:4799", "http://[::1]:4799"]) {
    assert.ok(local({ PROD_SMOKE_SUPABASE_URL: value, PROD_SMOKE_BASE_URL: "http://localhost:4799" }).error, String(value));
  }
  assert.match(local({ PROD_SMOKE_SUPABASE_URL: "http://127.0.0.1:4799", PROD_SMOKE_BASE_URL: "http://127.0.0.1:4799" }).error, /different origins/);
  // The flag is a command-line argument only; an environment value named like it changes nothing.
  assert.match(production({ PROD_SMOKE_SUPABASE_URL: "http://127.0.0.1:4799", "--local-test-double": "1", PROD_SMOKE_LOCAL: "1" }).error, /must be exactly/);
  assert.ok(resolveOrigins(["--local-test-double=1"], { PROD_SMOKE_SUPABASE_URL: "http://127.0.0.1:4799", PROD_SMOKE_BASE_URL: "http://localhost:4799" }).error);
});

test("canonical JSON does not depend on key order", () => {
  assert.equal(canonical({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } }), canonical({ a: { c: null, d: [1, { x: 1, y: 2 }] }, b: 1 }));
  assert.notEqual(canonical({ a: [1, 2] }), canonical({ a: [2, 1] }));
});
