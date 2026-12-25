// A stand-in for Hevy, built from its public API description. No real account is involved.
import http from "node:http";
import { demoWorkouts, demoTypes } from "../public/demo.js";
const DAY = 864e5;
const one = (id, title, sets, ago = 1) => ({ id: `w-${id}`, title: "Private title", description: "Private note", start_time: new Date(Date.now() - ago * DAY).toISOString(), exercises: [{ exercise_template_id: id, title, notes: "Private note", sets }] });
const CASES = {
  full: () => demoWorkouts(),
  empty: () => [],
  cardio: () => [one("run", "Running", [{ type: "normal", weight_kg: null, reps: null, distance_meters: 5000, duration_seconds: 1500 }])],
  first: () => [one("bench", "Bench Press (Barbell)", [{ type: "warmup", weight_kg: 20, reps: 12 }, { type: "normal", weight_kg: 40, reps: 8 }, { type: "normal", weight_kg: 45, reps: 5 }])],
  huge: () => { const w = demoWorkouts(); return Array.from({ length: 2000 }, (_, i) => ({ ...w[i % w.length], id: `h-${i}`, start_time: new Date(Date.now() - i * 1.5 * DAY).toISOString() })); },
};

export function mockHevy({ log = "full", unit = "kg", fail = {}, failPage = 0, wait = 0 } = {}) {
  const workouts = CASES[log]().map((w) => ({ title: "Private title", description: "Private note", media: [], ...w }));
  const types = [...demoTypes()].concat([["run", "distance_duration"], ["bench", "weight_reps"]]).map(([id, type]) => ({ id, title: id, type }));
  const seen = { calls: 0, codes: new Set(["good-code"]) };
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, "http://x"), send = (c, d) => setTimeout(() => { r.writeHead(c, { "content-type": "application/json" }); r.end(JSON.stringify(d)); }, wait);
    if (u.pathname === "/oauth/authorize") { r.writeHead(302, { location: `${u.searchParams.get("redirect_uri")}?code=good-code&state=${u.searchParams.get("state")}` }); return r.end(); }
    if (u.pathname === "/api/token") {
      let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
        const f = new URLSearchParams(b);
        if (f.get("grant_type") === "authorization_code" && seen.codes.has(f.get("code")) && f.get("client_secret") === "mock-secret") return send(200, { access_token: "mock-token", token_type: "Bearer", expires_in: 3600, refresh_token: "mock-refresh" });
        send(400, { error: "invalid_grant" });
      }); return;
    }
    if (q.headers.authorization !== "Bearer mock-token") return send(401, {});
    seen.calls++;
    if (fail[u.pathname] && (!failPage || u.searchParams.get("page") === String(failPage))) return send(fail[u.pathname], {});
    const page = +(u.searchParams.get("page") || 1), size = +(u.searchParams.get("pageSize") || 10);
    const cut = (list) => ({ page, page_count: Math.ceil(list.length / size), list: list.slice((page - 1) * size, page * size) });
    if (u.pathname === "/v1/workouts") { const c = cut(workouts); return send(200, { page, page_count: c.page_count, workouts: c.list }); }
    if (u.pathname === "/v1/exercise_templates") { const c = cut(types); return send(200, { page, page_count: c.page_count, exercise_templates: c.list }); }
    if (u.pathname === "/v1/user/info") return send(200, { data: { username: "sample_lifter", name: "Private Name", weight_unit: unit } });
    send(404, {});
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${server.address().port}`, seen, workouts, close: () => server.close() })));
}
export const ENV = (hevy) => ({ HEVY_SITE: hevy.url, HEVY_API: hevy.url, HEVY_CLIENT_ID: "mock-id", HEVY_CLIENT_SECRET: "mock-secret", SESSION_SECRET: "only-for-local-tests-0123456789abcdef" });
