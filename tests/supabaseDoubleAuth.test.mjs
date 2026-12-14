// Phase 7.2d (second Codex review, P2): the Supabase test double rotates refresh tokens like GoTrue, so the
// smoke-test dry run checks its logout against a realistic model. Synthetic users only.
import assert from "node:assert/strict";
import test from "node:test";
import { E2E_PASSWORD, createSupabaseDouble } from "./e2e/support/supabaseDouble.mjs";

/** Sends one request through the double without a network: returns { status, body }. */
async function call(double, method, path, { body, token } = {}) {
  const url = new URL(path, "http://127.0.0.1:4799");
  const req = { method, headers: token ? { authorization: `Bearer ${token}` } : {}, socket: { destroy() {} } };
  return new Promise((resolveCall) => {
    let status = 0;
    const res = { writeHead(code) { status = code; }, end(text = "") { resolveCall({ status, body: text ? JSON.parse(text) : null }); } };
    void double.handle(req, res, url, body === undefined ? "" : JSON.stringify(body));
  });
}
const refresh = (double, token) => call(double, "POST", "/auth/v1/token?grant_type=refresh_token", { body: { refresh_token: token } });

async function signIn() {
  const double = createSupabaseDouble();
  const user = double.addUser({ email: "rotation@example.test", username: "MYLVL Smoke Test" });
  const { status, body } = await call(double, "POST", "/auth/v1/token?grant_type=password", { body: { email: user.email, password: E2E_PASSWORD } });
  assert.equal(status, 200);
  return { double, user, session: body };
}

test("a refresh rotates the refresh token; the session stays the same", async () => {
  const { double, session } = await signIn();
  const first = await refresh(double, session.refresh_token);
  assert.equal(first.status, 200);
  assert.notEqual(first.body.refresh_token, session.refresh_token, "a new refresh token");
  assert.equal(double.sessionIdOf(first.body.refresh_token), double.sessionIdOf(session.refresh_token));
  const second = await refresh(double, first.body.refresh_token);
  assert.equal(second.status, 200);
  assert.notEqual(second.body.refresh_token, first.body.refresh_token);
});

test("concurrent refreshes with the same token within the reuse interval get the same current token", async () => {
  const { double, session } = await signIn();
  const [a, b] = await Promise.all([refresh(double, session.refresh_token), refresh(double, session.refresh_token)]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(a.body.refresh_token, b.body.refresh_token, "both callers end up with the active token");
  assert.equal((await refresh(double, a.body.refresh_token)).status, 200, "the active token still works");
});

test("reusing a retired token outside the reuse interval revokes the whole session", async () => {
  const { double, session } = await signIn();
  double.config.refreshReuseIntervalMs = 0;
  const rotated = await refresh(double, session.refresh_token);
  await new Promise((resolveWait) => setTimeout(resolveWait, 5));
  const reused = await refresh(double, session.refresh_token);
  assert.equal(reused.status, 400);
  assert.match(reused.body.error_description, /Already Used/);
  assert.equal((await refresh(double, rotated.body.refresh_token)).status, 400, "the current token is revoked too");
  assert.equal((await call(double, "GET", "/auth/v1/user", { token: rotated.body.access_token })).status, 401);
});

test("logout revokes the current session: every refresh token of it stops working", async () => {
  const { double, session } = await signIn();
  const rotated = await refresh(double, session.refresh_token);
  assert.equal((await call(double, "POST", "/auth/v1/logout?scope=local", { token: rotated.body.access_token })).status, 204);
  assert.equal((await refresh(double, rotated.body.refresh_token)).status, 400);
  assert.equal((await refresh(double, session.refresh_token)).status, 400);
  assert.equal((await call(double, "GET", "/auth/v1/user", { token: session.access_token })).status, 401, "older access token of the same session");
  assert.equal((await call(double, "POST", "/auth/v1/logout?scope=local")).status, 401, "logout without a token fails");
});

test("logout with an old access token of the session still ends the session; other sessions are untouched", async () => {
  const { double, user, session } = await signIn();
  const other = await call(double, "POST", "/auth/v1/token?grant_type=password", { body: { email: user.email, password: E2E_PASSWORD } });
  const rotated = await refresh(double, session.refresh_token);
  assert.equal((await call(double, "POST", "/auth/v1/logout?scope=local", { token: session.access_token })).status, 204);
  assert.equal((await refresh(double, rotated.body.refresh_token)).status, 400);
  assert.equal((await refresh(double, other.body.refresh_token)).status, 200, "a second session of the same user stays valid");
});

test("simulated refresh failures and foreign or malformed tokens are refused", async () => {
  const { double, user, session } = await signIn();
  double.config.refreshErrors = (userId) => userId === user.id;
  assert.equal((await refresh(double, session.refresh_token)).status, 500);
  double.config.refreshErrors = null;
  assert.equal((await refresh(double, "not-a-token")).status, 400);
  assert.equal((await refresh(double, session.refresh_token.replace(user.id, "00000000-0000-0000-0000-000000000000"))).status, 400);
  double.revokeSession(double.sessionIdOf(session.refresh_token));
  assert.equal((await refresh(double, session.refresh_token)).status, 400, "a session ended elsewhere");
});
