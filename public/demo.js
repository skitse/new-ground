// An invented lifter: three years, a long break, one abandoned exercise.
// Same shape as the Hevy API, so the sample goes through the same code as a real log.
import { DAY } from "./model.js";
const YEAR = 365.25 * DAY;
// name: [type, start kg, end kg, first year, plate step, last year]
const PLAN = {
  "Bench Press (Barbell)": ["weight_reps", 68, 116, 0, 2.5],
  "Squat (Barbell)": ["weight_reps", 85, 158, 0, 2.5],
  "Deadlift (Barbell)": ["weight_reps", 105, 192, 0.1, 2.5],
  "Overhead Press (Barbell)": ["weight_reps", 42, 72, 0.15, 2.5],
  "Bent Over Row (Barbell)": ["weight_reps", 60, 102, 0.3, 2.5],
  "Pull Up (Weighted)": ["bodyweight_reps", 6, 42, 0.9, 2.5],
  "Incline Bench Press (Dumbbell)": ["weight_reps", 24, 42, 1.1, 2],
  "Romanian Deadlift (Barbell)": ["weight_reps", 80, 140, 0.9, 5],
  "Leg Press": ["weight_reps", 140, 260, 0, 10, 1.35],
  "Lateral Raise (Dumbbell)": ["weight_reps", 8, 17, 0.2, 1],
  "Bicep Curl (Barbell)": ["weight_reps", 25, 46, 0, 2.5],
  "Front Squat": ["weight_reps", 70, 110, 1.4, 2.5],
  "Chest Dip (Assisted)": ["bodyweight_assisted_reps", 0, 0, 0.1, 5, 1.5],
  "Push Up": ["reps_only", 0, 0, 0, 1],
  "Plank": ["duration", 0, 0, 0, 1],
};
const PHASES = [[0, 0.55, [8, 10, 12]], [0.55, 0.95, [5, 5, 6]], [0.95, 1.3, [8, 10, 8]], [1.3, 1.62, [3, 4, 5]], [1.8, 2.2, [10, 12, 15]], [2.2, 2.6, [5, 6, 8]], [2.6, 3.01, [1, 2, 3]]];

export const demoTypes = () => new Map(Object.keys(PLAN).map((n) => [n, PLAN[n][0]]));

export function demoWorkouts(end = Date.now()) {
  let seed = 20261225;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const start = Math.floor((end - 3 * YEAR) / DAY) * DAY + 17 * 36e5, days = new Map();
  for (const [name, [type, a, b, from, step, to = 3]] of Object.entries(PLAN)) {
    const every = /^(Bench|Squat)/.test(name) ? 3.5 : 7;
    for (let d = Math.round(from * 365.25); d * DAY < Math.min(to * YEAR, end - start); d += every) {
      const y = (d * DAY) / YEAR, phase = PHASES.find((p) => y >= p[0] && y < p[1]);
      if (!phase || rnd() < 0.12) continue;
      const f = (y - from) / (to - from), dip = y > 1.8 && y < 2.15 ? (2.15 - y) * 0.32 : 0;
      const max = (a + (b - a) * ((1 - Math.exp(-2.1 * f)) / (1 - Math.exp(-2.1)))) * (1 - dip);
      const target = phase[2][Math.floor(rnd() * 3)], sets = [];
      for (let i = 0, n = 3 + (rnd() < 0.5 ? 1 : 0); i < n; i++) {
        const r = Math.max(1, Math.min(15, target - (i > 1 && rnd() < 0.5 ? 1 : 0) + (rnd() < 0.12 ? 2 : 0)));
        const s = { type: "normal", weight_kg: null, reps: null };
        if (type === "duration") s.duration_seconds = 40 + Math.floor(rnd() * 60);
        else if (type === "reps_only") s.reps = Math.round(8 + 18 * f * (1 - dip) - i * 2 + rnd() * 3);
        else if (type === "bodyweight_assisted_reps") { s.weight_kg = Math.max(5, Math.round((40 * (1 - f)) / 5) * 5); s.reps = Math.max(5, 11 - i); }
        else { s.weight_kg = Math.max(0, Math.floor(((max / (1 + (r - 1) / 30)) * (0.9 + 0.1 * rnd())) / step) * step); s.reps = r; }
        sets.push(s);
      }
      const key = Math.floor(d);
      if (!days.has(key)) days.set(key, []);
      days.get(key).push({ exercise_template_id: name, title: name, sets });
    }
  }
  return [...days].sort((a, b) => b[0] - a[0]).map(([d, exercises]) => ({ id: `demo-${d}`, start_time: new Date(start + d * DAY).toISOString(), exercises }));
}
