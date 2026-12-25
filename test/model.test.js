import test from "node:test";
import assert from "node:assert/strict";
import { toLifts, biggestGap, firstTimes, recentBest, triesSince, ranges, frontier, newGround, oldestRecord, newSets, lastGain, weight, label, describe, DAY, RECENT, MAX_REPS } from "../public/model.js";
import { stage, thumb, wrapSvg, headline, readout } from "../public/draw.js";
import { demoWorkouts, demoTypes } from "../public/demo.js";

const END = Date.UTC(2026, 11, 20, 12);
const log = (sets, id = "x", title = "Lift") => sets.map(([ago, kg, reps, type = "normal"], i) => ({ id: i, start_time: new Date(END - ago * DAY).toISOString(), exercises: [{ exercise_template_id: id, title, sets: [{ type, weight_kg: kg, reps }] }] }));
const only = (sets, type) => toLifts(log(sets), type ? new Map([["x", type]]) : new Map(), END);

test("records match a plain search through every set", () => {
  const workouts = demoWorkouts(END), { lifts } = toLifts(workouts, demoTypes(), END);
  assert.equal(lifts.length, 14);
  let checked = 0;
  for (const l of lifts) for (const until of [0.1, 0.45, 0.61, 0.8, 1].map((k) => END - 3 * 365 * DAY * (1 - k))) {
    const f = frontier(l, until);
    for (let r = 1; r <= l.reps; r++) {
      let best = null;
      for (const w of workouts) for (const e of w.exercises) if (e.title === l.name && Date.parse(w.start_time) <= until) for (const s of e.sets) if (s.reps >= r) {
        const v = l.kind === "assisted" ? -s.weight_kg : l.kind === "reps" ? 0 : s.weight_kg;
        if (best === null || v > best) best = v;
      }
      assert.equal(f[r - 1] ? f[r - 1].v : null, best, `${l.name} ${r}`); checked++;
    }
  }
  assert.ok(checked > 800);
});

test("new ground is exactly where the land grew in 90 days", () => {
  const { lifts } = toLifts(demoWorkouts(END), demoTypes(), END);
  for (const l of lifts) for (let i = 1; i <= 30; i++) {
    const now = l.first + ((END - l.first) * i) / 30, a = frontier(l, now), b = frontier(l, now - RECENT);
    assert.deepEqual(newGround(l, now), a.flatMap((s, j) => (s && (!b[j] || s.v > b[j].v + 0.05) ? [j + 1] : [])));
  }
});

test("a record at five reps also counts for one to four", () => {
  const { lifts: [l] } = only([[10, 100, 5], [5, 90, 1]]);
  assert.deepEqual(frontier(l, END).map((s) => [s.v, s.r]), Array(5).fill([100, 5]));
});
test("warm-ups, empty sets, bad dates and future dates are left out", () => {
  const { lifts: [l] } = only([[9, 300, 5, "warmup"], [8, 60, 5], [6, 70, 0], [-30, 500, 5]]);
  assert.equal(l.count, 1); assert.equal(l.hi, 60);
  assert.equal(toLifts([{ start_time: "nonsense", exercises: [] }], new Map(), END).lifts.length, 0);
  assert.equal(toLifts([{ start_time: new Date(END).toISOString() }], new Map(), END).lifts.length, 0);
});
test("repeating a record is not new ground, even when pounds round differently", () => {
  const { lifts: [l] } = only([[200, 102.05828, 5], [3, 102.06, 5]]);
  assert.deepEqual(newGround(l, END), []);
  assert.equal(weight(102.05828, "lbs"), "225"); assert.equal(weight(61.25, "kg"), "61.25"); assert.equal(weight(45, "lbs"), "99.2"); assert.equal(weight(102.05828, "kg"), "102.1"); assert.equal(weight(62.5, "kg"), "62.5");
});
test("body weight, assistance and reps", () => {
  const added = only([[9, null, 8], [5, 10, 3]], "bodyweight_reps").lifts[0];
  assert.deepEqual([1, 8].map((r) => label(added, frontier(added, END)[r - 1].v, "kg")), ["+10", "BW"]);
  const help = only([[9, 30, 8], [5, 20, 8]], "bodyweight_assisted_reps").lifts[0];
  assert.equal(label(help, frontier(help, END)[7].v, "kg"), "−20");
  assert.deepEqual(newGround(only([[200, null, 10], [2, null, 14]], "reps_only").lifts[0], END), [11, 12, 13, 14]);
  assert.equal(only([[5, null, null]], "duration").skipped.length, 1);
});
test("a blank weight is never a better record", () => {
  const help = only([[9, 25, 8], [5, null, 8]], "bodyweight_assisted_reps").lifts[0];
  assert.equal(label(help, frontier(help, END)[7].v, "kg"), "−25");
  assert.equal(frontier(only([[9, 25, 8], [5, 0, 8]], "bodyweight_assisted_reps").lifts[0], END)[7].v, 0);
  const lunge = only([[300, null, 24], [3, 10, 8]]).lifts[0];
  assert.equal(lunge.reps, 24); assert.equal(describe(lunge, frontier(lunge, END)[23], "kg"), "24 reps with no weight");
  assert.equal(oldestRecord(lunge, END).at, 24);
});
test("reps-only lifts keep growing past thirty", () => {
  const l = only([[400, null, 35], [40, null, 60]], "reps_only").lifts[0];
  assert.equal(l.reps, 60); assert.deepEqual(headline(l, END, "kg"), ["New: 60 reps."]);
  assert.match(readout(l, END, 30, "kg"), /30 reps: best is from 35 reps/); assert.match(readout(l, END, 60, "kg"), /^60 reps, /);
  assert.equal(only([[3, 20, 100]]).lifts[0].reps, MAX_REPS);
});
test("a record beaten by a longer set at the same weight is not the oldest", () => {
  const l = only([[300, 72.5, 14], [200, 72.5, 15], [150, 100, 3]]).lifts[0], o = oldestRecord(l, END);
  assert.deepEqual([o.v, o.r], [72.5, 15]);
  for (const x of toLifts(demoWorkouts(END), demoTypes(), END).lifts) {
    const k = oldestRecord(x, END), f = frontier(x, END);
    if (k) assert.ok(!f[k.at] || f[k.at].v < k.v, x.name);
  }
});
test("wording names the sets that were done, then what has not moved", () => {
  const fresh = only([[1, 40, 8]]).lifts[0], old = only([[400, 40, 8]]).lifts[0];
  assert.deepEqual(headline(fresh, END, "kg"), ["All of this is new."]); assert.equal(oldestRecord(fresh, END), null);
  assert.equal(headline(old, END, "kg")[0], "Not trained in 90 days."); assert.match(headline(old, END, "kg")[1], /^Last gain: 40 kg × 8, /);
  assert.equal(headline(only([[400, 40, 8], [3, 30, 8]]).lifts[0], END, "kg")[0], "No new ground in 90 days.");
  assert.equal(ranges([1, 2, 3, 7, 9, 10]), "1–3, 7, 9–10");
  const one = only([[400, 40, 12], [2, 60, 8]]).lifts[0];
  assert.deepEqual(newSets(one, END).map((s) => s.r), [8]); assert.deepEqual(newGround(one, END).length, 8);
  assert.deepEqual(headline(one, END, "kg"), ["New: 60 kg × 8.", "No set past 8 reps in those 90 days."]);
  assert.deepEqual(headline(only([[400, 40, 12], [9, 30, 12], [2, 60, 8]]).lifts[0], END, "kg"), ["New: 60 kg × 8.", "Lately 10 kg below your best at 12 reps."]);
  assert.equal(headline(only([[400, 100, 3], [300, 60, 12], [5, 65, 12]]).lifts[0], END, "kg")[1], "No set under 12 reps in those 90 days.");
  assert.deepEqual(headline(only([[400, 40, 12], [9, 39, 12], [2, 60, 8]]).lifts[0], END, "kg"), ["New: 60 kg × 8.", "Nothing new at 9–12 reps."]);
  const first = only([[400, 40, 8], [5, 30, 12]]).lifts[0]; assert.deepEqual(firstTimes(first, END), [9, 12]); assert.equal(firstTimes(only([[400, 40, 8], [5, 50, 8]]).lifts[0], END), null);
  assert.deepEqual(biggestGap(only([[400, 100, 5], [300, 90, 10], [5, 85, 10]]).lifts[0], END), { at: 5, by: 15 });
  const many = only([[400, 20, 20], [5, 100, 1], [4, 90, 3], [3, 80, 5], [2, 70, 8]]).lifts[0];
  assert.equal(headline(many, END, "kg")[0], "New: 100 kg × 1, 90 kg × 3 and 2 more."); assert.equal(lastGain(many, END).r, 8);
});
test("every picture is complete at every size and moment", () => {
  const odd = [only([[1, 40, 1]]), only([[4000, 40, 5], [1, 45, 5]]), only([[3, null, 200]], "reps_only"), only([[3, null, 1]], "bodyweight_reps"), only([[3, 0, 6]], "bodyweight_assisted_reps")].map((x) => x.lifts[0]);
  const all = toLifts(demoWorkouts(END), demoTypes(), END).lifts.concat(odd);
  for (const l of all) for (const [width, height] of [[320, 580], [390, 580], [1440, 720], [2560, 720]]) for (const k of [0, 0.03, 0.5, 1]) for (const at of [0, 1, 30]) {
    const now = l.first + (END - l.first) * k, { svg } = stage(l, { width, height, now, end: END, unit: "lbs", at });
    assert.ok(!/NaN|undefined|Infinity|null/.test(svg + thumb(l, now, END)), `${l.name} ${width} ${k} ${svg.match(/.{60}(NaN|undefined|Infinity|null).{40}/)?.[0]}`);
  }
});
test("an exercise name cannot inject markup", () => {
  const l = toLifts(log([[1, 40, 5]], "x", `<img src=x onerror=alert(1)>"&`), new Map(), END).lifts[0];
  assert.ok(!wrapSvg(stage(l, { width: 1440, height: 720, now: END, end: END, unit: "kg" }).svg, 1, 1).includes("<img"));
});
test("eight years of training stays quick", () => {
  const w = demoWorkouts(END), big = Array.from({ length: 2500 }, (_, i) => ({ ...w[i % w.length], start_time: new Date(END - i * DAY).toISOString() }));
  const t = performance.now(), { lifts } = toLifts(big, demoTypes(), END), made = performance.now() - t;
  for (let i = 0; i < 60; i++) stage(lifts[0], { width: 1440, height: 720, now: END - i * 9 * DAY, end: END, unit: "kg" });
  const drawn = (performance.now() - t - made) / 60;
  console.log(`read ${made.toFixed(0)} ms, one frame ${drawn.toFixed(2)} ms`);
  assert.ok(made < 1000 && drawn < 8);
});
test("the 90-day line is what was really lifted then, and can fall", () => {
  const { lifts } = toLifts(demoWorkouts(END), demoTypes(), END);
  for (const l of lifts) for (const now of [END, END - 200 * DAY, END - 420 * DAY]) {
    const line = recentBest(l, now), f = frontier(l, now);
    for (let r = 1; r <= l.reps; r++) {
      const in90 = l.sets.filter((s) => s.t > now - RECENT && s.t <= now && s.r >= r).map((s) => s.v);
      assert.ok(in90.length ? Math.abs(line[r - 1].v - Math.max(...in90)) <= 0.05 : line[r - 1] === null, l.name);
      if (line[r - 1]) assert.ok(line[r - 1].v <= f[r - 1].v + 0.05);
    }
  }
  const l = only([[300, 80, 12], [200, 70, 12], [100, 75, 12], [50, 90, 5], [20, 60, 14]]).lifts[0], o = oldestRecord(l, END);
  assert.deepEqual([o.r, triesSince(l, o, END).count, triesSince(l, o, END).best.v], [12, 3, 75]);
  assert.match(readout(l, END, 12, "kg"), /^80 kg × 12, .* Last 90 days: 60 kg × 14\.$/);
  assert.match(readout(only([[300, 80, 12]]).lifts[0], END, 12, "kg"), /Not done in the last 90 days\.$/);
});
test("long names in any script stay inside the picture", () => {
  for (const name of ["上斜哑铃卧推（宽握，自定义动作）", "Single Arm Cable Lateral Raise With A Very Long Custom Name From My Coach", "Rückenstreckerüberstreckungsmaschinenübung", "A"]) for (const width of [320, 390, 1440]) {
    const l = toLifts(log([[400, 20, 12], [1, 40, 5]], "x", name), new Map(), END).lifts[0], { svg } = stage(l, { width, height: 700, now: END, end: END, unit: "kg" });
    for (const [, x, size, s] of svg.matchAll(/<text x="([-\d.]+)" y="[^"]+" font-size="([\d.]+)" fill="#10202b" font-weight="700" letter-spacing="-.045em">([^<]*)</g))
      assert.ok(+x + [...s].reduce((w, c) => w + (c > "\u2e7f" ? 1 : 0.56), 0) * size * 0.95 <= width, `${s} at ${size} on ${width}`);
  }
});
