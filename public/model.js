// Turns Hevy workouts into records. No drawing, no network.
// A record is always a set that was really logged. Nothing is estimated.
export const DAY = 864e5;
export const RECENT = 90 * DAY;
export const MAX_REPS = 30; // with weight. Lifts with reps only run to the lifter's own best.
const MOST = 500;
const SAME = 0.05; // kg. Pounds stored as kilograms differ in the last digits.

const KINDS = {
  weight_reps: "load",
  bodyweight_reps: "added",
  bodyweight_assisted_reps: "assisted",
  reps_only: "reps",
};

function valueOf(kind, kg) {
  if (kind === "load") return Math.max(0, kg || 0);
  if (kind === "added") return Math.max(0, kg || 0);
  if (kind === "assisted") return kg == null ? null : 0 - Math.max(0, kg); // blank is unknown, not "no help"
  return 0;
}

// workouts: Hevy API shape. types: Map of exercise_template_id to exercise type.
export function toLifts(workouts, types = new Map(), now = Date.now()) {
  const byId = new Map();
  for (const w of workouts) {
    const t = Date.parse(w.start_time);
    if (!Number.isFinite(t) || t > now + DAY) continue;
    for (const e of w.exercises || []) {
      let x = byId.get(e.exercise_template_id);
      if (!x) byId.set(e.exercise_template_id, (x = { id: e.exercise_template_id, name: e.title, t: -Infinity, raw: [] }));
      if (t > x.t) { x.t = t; x.name = e.title; }
      for (const s of e.sets || []) {
        if (s.type === "warmup") continue;
        x.raw.push({ t, kg: s.weight_kg, r: Math.floor(s.reps || 0) });
      }
    }
  }
  const lifts = [], skipped = [];
  for (const x of byId.values()) {
    const reps = x.raw.filter((s) => s.r >= 1);
    const known = types.get(x.id);
    let kind = known ? KINDS[known] : reps.some((s) => s.kg > 0) ? "load" : reps.length ? "reps" : null;
    if (kind === "load" && reps.length && !reps.some((s) => s.kg > 0)) kind = "reps";
    const sets = kind ? reps.map((s) => ({ t: s.t, v: valueOf(kind, s.kg), r: s.r })).filter((s) => s.v !== null) : [];
    if (sets.length) lifts.push(makeLift(x.id, x.name, kind, sets));
    else if (x.raw.length) skipped.push(x.name);
  }
  lifts.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { lifts, skipped: skipped.sort() };
}

function makeLift(id, name, kind, sets) {
  sets.sort((a, b) => a.t - b.t);
  // history[r] lists every time the best for "at least r reps" went up.
  const cap = kind === "reps" ? MOST : MAX_REPS;
  const history = Array.from({ length: Math.min(cap, sets.reduce((m, s) => Math.max(m, s.r), 1)) + 1 }, () => []);
  let lo = Infinity, hi = -Infinity, reps = 1;
  for (const s of sets) {
    const n = Math.min(cap, s.r);
    lo = Math.min(lo, s.v); hi = Math.max(hi, s.v); reps = Math.max(reps, n);
    for (let r = 1; r <= n; r++) {
      const h = history[r];
      if (!h.length || s.v > h[h.length - 1].v + SAME) h.push(s);
    }
  }
  return { id, name, kind, sets, count: sets.length, first: sets[0].t, last: sets[sets.length - 1].t, lo, hi, reps, history };
}

// Best set for each rep count, as it stood at a moment. Index 0 is one rep.
export function frontier(lift, until) {
  const out = [];
  for (let r = 1; r <= lift.reps; r++) {
    const h = lift.history[r];
    let a = 0, b = h.length;
    while (a < b) { const m = (a + b) >> 1; if (h[m].t <= until) a = m + 1; else b = m; }
    out.push(a ? h[a - 1] : null);
  }
  return out;
}

// Rep counts whose record was set in the last 90 days.
export function newGround(lift, now) {
  return frontier(lift, now).flatMap((s, i) => (s && s.t > now - RECENT ? [i + 1] : []));
}

// The sets behind the land's edge: the longest set at each weight, so none is beaten by another.
function corners(lift, now) {
  const f = frontier(lift, now);
  return f.flatMap((s, i) => (s && (!f[i + 1] || f[i + 1].v < s.v - SAME) ? [{ ...s, at: i + 1 }] : []));
}
export const newSets = (lift, now) => corners(lift, now).filter((s) => s.t > now - RECENT);

// The one that has stood longest, if it is older than 90 days.
export function oldestRecord(lift, now) {
  const old = corners(lift, now).reduce((a, s) => (!a || s.t < a.t ? s : a), null);
  return old && old.t <= now - RECENT ? old : null;
}
// What was lifted in the 90 days up to a moment, best set for each rep count. This one can fall.
export function recentBest(lift, now) {
  const out = Array(lift.reps).fill(null);
  for (let i = lift.sets.length - 1; i >= 0 && lift.sets[i].t > now - RECENT; i--) {
    const s = lift.sets[i];
    if (s.t <= now) for (let r = 0; r < Math.min(lift.reps, s.r); r++) if (!out[r] || s.v > out[r].v + SAME) out[r] = s;
  }
  return out;
}
// Sets of at least as many reps since a record, and the best of them.
export function triesSince(lift, record, now) {
  const after = lift.sets.filter((s) => s.t > record.t && s.t <= now && s.r >= record.at);
  return { count: after.length, last: after[after.length - 1], best: after.reduce((a, s) => (!a || s.v > a.v ? s : a), null) };
}
// Where the last 90 days fall furthest below a record. Small slips do not count.
export function biggestGap(lift, now) {
  if (lift.kind !== "load" && lift.kind !== "added") return null;
  const late = recentBest(lift, now);
  return corners(lift, now).reduce((a, s) => {
    const l = late[s.at - 1], by = l ? s.v - l.v : 0;
    return by >= lift.hi * 0.05 && (!a || by > a.by + SAME) ? { at: s.at, by } : a;
  }, null);
}
// The shortest set of the last 90 days. A gap at fewer reps than this was not tested, not lost.
export function shortest(lift, now) {
  return Math.min(...lift.sets.filter((s) => s.t > now - RECENT && s.t <= now).map((s) => s.r));
}
// Rep counts reached for the first time in the last 90 days: new, but no older record was beaten.
export function firstTimes(lift, now) {
  const had = frontier(lift, now - RECENT).filter(Boolean).length, has = frontier(lift, now).filter(Boolean).length;
  return lift.kind === "reps" || !had || has <= had ? null : [had + 1, has];
}
// The last time any part of the land grew.
export const lastGain = (lift, now) => frontier(lift, now).reduce((a, s) => (s && (!a || s.t > a.t) ? s : a), null);

export function ranges(list) {
  const out = [];
  for (const r of list) { const l = out[out.length - 1]; if (l && l[1] === r - 1) l[1] = r; else out.push([r, r]); }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
}

export function weight(kg, unit) {
  const x = unit === "lbs" ? kg * 2.2046226218 : kg, half = Math.round(x * 2) / 2, plate = Math.round(x * 4) / 4;
  return String(Math.abs(half - x) < (unit === "lbs" ? 0.06 : 0.02) ? half : Math.abs(plate - x) < 0.02 ? plate : Math.round(x * 10) / 10);
}

export function label(lift, v, unit) {
  if (lift.kind === "load") return weight(v, unit);
  if (lift.kind === "added") return v ? "+" + weight(v, unit) : "BW";
  if (lift.kind === "assisted") return v ? "−" + weight(-v, unit) : "BW";
  return "";
}

export function describe(lift, s, unit) {
  const u = unit === "lbs" ? "lb" : "kg", r = `${s.r} ${s.r === 1 ? "rep" : "reps"}`;
  if (lift.kind === "reps") return r;
  if (!s.v) return lift.kind === "load" ? `${r} with no weight` : `${r} at body weight`;
  return lift.kind === "assisted" ? `${weight(-s.v, unit)} ${u} of help × ${s.r}` : `${lift.kind === "added" ? "+" : ""}${weight(s.v, unit)} ${u} × ${s.r}`;
}
