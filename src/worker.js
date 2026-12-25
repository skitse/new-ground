// The only server code. It signs people in with Hevy and passes their log through.
// It has no database. The access token lives in an encrypted cookie until the log is read, an hour at most.
const SESSION = "__Host-ng", STATE = "__Host-ng-state";
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const cookie = (name, value, age) => `${name}=${value}; Path=/;${age === undefined ? "" : ` Max-Age=${age};`} HttpOnly; Secure; SameSite=Lax`;

function readCookie(request, name) {
  for (const part of (request.headers.get("cookie") || "").split(/;\s*/)) if (part.startsWith(name + "=")) return part.slice(name.length + 1);
  return null;
}
async function keyOf(env) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode(env.SESSION_SECRET)), "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function seal(env, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyOf(env), enc.encode(JSON.stringify(data))));
  return b64(iv) + "." + b64(body);
}
async function open(env, text) {
  try {
    const [iv, body] = text.split(".").map(unb64);
    const data = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await keyOf(env), body)));
    return data.until > Date.now() ? data : null;
  } catch { return null; }
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
function go(to, cookies = []) {
  const h = new Headers({ location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" });
  for (const c of cookies) h.append("set-cookie", c);
  return new Response(null, { status: 302, headers: h });
}

// Notes, photos and workout titles never reach the page.
const slim = {
  workouts: (d) => ({
    page_count: d.page_count,
    workouts: (d.workouts || []).map((w) => ({
      id: w.id, start_time: w.start_time,
      exercises: (w.exercises || []).map((e) => ({
        exercise_template_id: e.exercise_template_id, title: e.title,
        sets: (e.sets || []).map((s) => ({ type: s.type, weight_kg: s.weight_kg, reps: s.reps })),
      })),
    })),
  }),
  exercises: (d) => ({ page_count: d.page_count, exercises: (d.exercise_templates || []).map((e) => ({ id: e.id, type: e.type })) }),
  me: (d) => ({ unit: d.data?.weight_unit === "lbs" ? "lbs" : "kg", username: d.data?.username || "" }),
};
const ROUTES = {
  "/api/workouts": [(p) => `/v1/workouts?page=${p}&pageSize=10`, slim.workouts],
  "/api/exercises": [(p) => `/v1/exercise_templates?page=${p}&pageSize=100`, slim.exercises],
  "/api/me": [() => "/v1/user/info", slim.me],
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url), base = env.HEVY_SITE || "https://hevy.com", api = env.HEVY_API || "https://api.hevyapp.com";
    const callback = `${env.PUBLIC_ORIGIN || url.origin}/auth/callback`;

    if (url.pathname === "/auth/login" && request.method === "GET") {
      if (!env.HEVY_CLIENT_ID) return go("/?problem=setup");
      const state = b64(crypto.getRandomValues(new Uint8Array(24)));
      return go(`${base}/oauth/authorize?${new URLSearchParams({ client_id: env.HEVY_CLIENT_ID, redirect_uri: callback, state })}`, [cookie(STATE, state, 600)]);
    }

    if (url.pathname === "/auth/callback" && request.method === "GET") {
      const clear = cookie(STATE, "", 0), state = readCookie(request, STATE);
      if (url.searchParams.get("error")) return go("/?problem=declined", [clear]);
      const code = url.searchParams.get("code");
      if (!code || !state || state !== url.searchParams.get("state")) return go("/?problem=signin", [clear]);
      let token = null;
      try {
        const r = await fetch(`${base}/api/token`, {
          method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: env.HEVY_CLIENT_ID, client_secret: env.HEVY_CLIENT_SECRET }),
        });
        if (r.ok) token = await r.json();
      } catch { /* handled below */ }
      if (!token?.access_token) return go("/?problem=signin", [clear]);
      const age = Math.max(60, Math.min(3600, Number(token.expires_in) || 3600));
      return go("/?connected", [clear, cookie(SESSION, await seal(env, { token: token.access_token, until: Date.now() + age * 1000 }))]);
    }

    if (url.pathname === "/auth/logout" && request.method === "POST") {
      if (request.headers.get("origin") !== (env.PUBLIC_ORIGIN || url.origin)) return json({ error: "origin" }, 403);
      const r = json({ ok: true });
      r.headers.append("set-cookie", cookie(SESSION, "", 0));
      return r;
    }

    const route = request.method === "GET" && ROUTES[url.pathname];
    if (route) {
      const sealed = readCookie(request, SESSION), session = sealed && (await open(env, sealed));
      if (!session) return json({ error: "signin" }, 401);
      const page = url.searchParams.get("page") || "1";
      if (!/^[1-9]\d{0,4}$/.test(page)) return json({ error: "page" }, 400);
      let r;
      try { r = await fetch(api + route[0](page), { headers: { authorization: `Bearer ${session.token}`, accept: "application/json" } }); }
      catch { return json({ error: "hevy" }, 502); }
      if (r.status === 401) return json({ error: "signin" }, 401);
      if (r.status === 429) return json({ error: "busy" }, 429);
      if (!r.ok) return json({ error: "hevy", status: r.status }, 502);
      try { return json(route[1](await r.json())); } catch { return json({ error: "hevy" }, 502); }
    }

    if (/^\/(api|auth)\//.test(url.pathname)) return json({ error: "not found" }, 404);
    return env.ASSETS.fetch(request);
  },
};
