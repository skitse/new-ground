import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { mockHevy, ENV } from "./mock.js";
const SITE = "https://ng.test";
const call = (env, path, { cookie = "", method = "GET", origin } = {}) => worker.fetch(new Request(SITE + path, { method, headers: { ...(cookie && { cookie }), ...(origin && { origin }) } }), { ...env, ASSETS: { fetch: () => new Response("page") } });
const jar = (r) => Object.fromEntries(r.headers.getSetCookie().map((c) => { const [k, ...v] = c.split(";")[0].split("="); return [k, v.join("=")]; }));
async function signIn(env) {
  const a = await call(env, "/auth/login"), to = new URL(a.headers.get("location")), state = jar(a)["__Host-ng-state"];
  assert.equal(to.searchParams.get("redirect_uri"), SITE + "/auth/callback"); assert.equal(to.searchParams.get("state"), state);
  const b = await call(env, `/auth/callback?code=good-code&state=${state}`, { cookie: `__Host-ng-state=${state}` });
  assert.equal(b.headers.get("location"), "/?connected");
  return { cookie: `__Host-ng=${jar(b)["__Host-ng"]}`, raw: b.headers.getSetCookie().join("\n") };
}
test("sign in, read, sign out", async (t) => {
  const hevy = await mockHevy({ unit: "lbs" }); t.after(hevy.close);
  const env = ENV(hevy), s = await signIn(env);
  assert.ok(!/mock-token|mock-secret|mock-refresh/.test(s.raw)); assert.ok(!/__Host-ng=[^;]+;[^\n]*Max-Age/.test(s.raw), "the session ends with the browser"); assert.match(s.raw, /HttpOnly; Secure; SameSite=Lax/);
  const w = await (await call(env, "/api/workouts?page=2", s)).text();
  assert.equal(JSON.parse(w).workouts.length, 10); assert.ok(!/Private|description|media/.test(w));
  assert.deepEqual(await (await call(env, "/api/me", s)).json(), { unit: "lbs", username: "sample_lifter" });
  assert.equal((await call(env, "/auth/logout", { ...s, method: "POST", origin: "https://evil.test" })).status, 403);
  const out = await call(env, "/auth/logout", { ...s, method: "POST", origin: SITE });
  assert.match(out.headers.getSetCookie()[0], /__Host-ng=; .*Max-Age=0/);
});
test("a forged or foreign sign-in is refused", async (t) => {
  const hevy = await mockHevy(); t.after(hevy.close); const env = ENV(hevy);
  for (const [q, c] of [["code=good-code&state=a", "b"], ["code=good-code&state=a", ""], ["code=bad&state=a", "a"], ["state=a", "a"]])
    assert.equal((await call(env, `/auth/callback?${q}`, { cookie: c && `__Host-ng-state=${c}` })).headers.get("location"), "/?problem=signin");
  assert.equal((await call(env, "/auth/callback?error=access_denied")).headers.get("location"), "/?problem=declined");
  assert.equal((await call({ ...env, HEVY_CLIENT_ID: "" }, "/auth/login")).headers.get("location"), "/?problem=setup");
});
test("no session, broken session, expired session", async (t) => {
  const hevy = await mockHevy(); t.after(hevy.close); const env = ENV(hevy), s = await signIn(env);
  const i = s.cookie.length - 9, broken = s.cookie.slice(0, i) + (s.cookie[i] === "A" ? "B" : "A") + s.cookie.slice(i + 1);
  for (const cookie of ["", "__Host-ng=junk", broken]) assert.equal((await call(env, "/api/me", { cookie })).status, 401);
  assert.equal((await call({ ...env, SESSION_SECRET: "another-secret-0123456789-abcdefghij" }, "/api/me", s)).status, 401);
  const real = Date.now; Date.now = () => real() + 3601e3; try { assert.equal((await call(env, "/api/me", s)).status, 401); } finally { Date.now = real; }
});
test("Hevy's errors reach the page as plain reasons", async (t) => {
  for (const [code, want] of [[401, 401], [429, 429], [500, 502], [404, 502]]) {
    const hevy = await mockHevy({ log: "empty", fail: { "/v1/workouts": code } }); t.after(hevy.close); const env = ENV(hevy);
    assert.equal((await call(env, "/api/workouts", await signIn(env))).status, want);
  }
});
test("only the three read routes exist", async (t) => {
  const hevy = await mockHevy(); t.after(hevy.close); const env = ENV(hevy), s = await signIn(env), before = hevy.seen.calls;
  for (const p of ["/api/workouts?page=0", "/api/workouts?page=1%26pageSize=99", "/api/workouts?page=-1"]) assert.equal((await call(env, p, s)).status, 400);
  for (const [p, method] of [["/api/routines", "GET"], ["/api/workouts", "POST"], ["/auth/logout", "GET"]]) assert.equal((await call(env, p, { ...s, method })).status, 404);
  assert.equal(hevy.seen.calls, before);
  assert.equal(await (await call(env, "/")).text(), "page");
});
