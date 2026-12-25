// Draws one lift as land. Returns an SVG string, so the page and the saved image are the same picture.
import { DAY, RECENT, frontier, newSets, newGround, recentBest, triesSince, oldestRecord, lastGain, biggestGap, shortest, firstTimes, ranges, weight, label, describe } from "./model.js";

const SEA = "#eef2f3", INK = "#10202b", MUTE = "#54646e", RED = "#d8232f", PALE = "#f3c9ca";
const FONT = "'Helvetica Neue',Helvetica,Arial,sans-serif";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const n1 = (x) => Math.round(x * 10) / 10;
const NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (t) => `${NAMES[new Date(t).getMonth()]} ${new Date(t).getFullYear()}`;
export const day = (t) => `${new Date(t).getDate()} ${month(t)}`;

// Width of text at size 1. Real measure in a browser, a close guess elsewhere.
let pen = null;
function wide(s, bold) {
  if (typeof document === "undefined") return [...s].reduce((w, c) => w + (c > "\u2e7f" ? 1 : 0.56), 0);
  pen ||= document.createElement("canvas").getContext("2d");
  pen.font = `${bold ? 700 : 400} 100px ${FONT}`;
  return pen.measureText(s).width / 100;
}
// Breaks at spaces, and anywhere in scripts written without them or in very long words.
function wrap(text, max, bold) {
  const lines = [""];
  for (const bit of text.match(/[\u2e80-\u{3ffff}]|[^\s\u2e80-\u{3ffff}]{1,18}\s*/gu) || [text]) {
    const l = lines[lines.length - 1];
    if (l && wide((l + bit).trimEnd(), bold) > max) lines.push(bit); else lines[lines.length - 1] = l + bit;
  }
  return lines.map((l) => l.trimEnd());
}
// The largest type that holds the name in the room it has: one line, then two, then three.
function fitName(name, room, big, least) {
  const all = wide(name, true) * 0.965;
  for (const n of [1, 2, 3]) for (let k = 1; k < 1.8; k += 0.08) {
    const lines = wrap(name, (all / n) * k, true);
    if (lines.length > n) continue;
    const size = Math.min(big * [1, 0.8, 0.6][n - 1], room / (Math.max(...lines.map((l) => wide(l, true))) * 0.965));
    if (size >= least) return { lines, size };
    break;
  }
  const size = least * 0.8, lines = wrap(name, room / size, true).slice(0, 3);
  return { lines, size };
}

function shade(k) {
  const a = [16, 38, 52], b = [176, 203, 210], p = Math.pow(k, 0.85);
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * p)).join()})`;
}

// One band is three months, or a twelfth of the history when that is longer.
function bandsOf(lift, end) {
  const size = Math.max(RECENT, (end - lift.first) / 12);
  const n = Math.max(1, Math.ceil((end - lift.first) / size));
  return { size, n, color: (i) => shade(n < 3 ? 0 : Math.min(1, i / (n - 2))) };
}

function scale(lift, W, H, x0, x1, top) {
  const { lo, hi, kind } = lift;
  const floor = kind === "load" ? (lo ? 0 : -hi * 0.12) : kind === "added" ? -Math.max(hi, 10) : kind === "assisted" ? lo - Math.max(-lo, 10) * 0.5 : -1;
  const full = kind === "reps" ? H - (H - top) * 0.6 : top;
  const R = Math.max(8, lift.reps), step = (x1 - x0) / (R - 1);
  return { R, step, X: (r) => x0 + (r - 1) * step, Y: (v) => H - ((v - floor) / (hi - floor)) * (H - full) };
}

// Smooth between rep counts, exact at each one, never above a real record on either side.
function shore(points) {
  const n = points.length, m = [], s = [];
  let d = `${n1(points[0][0])},${n1(points[0][1])}`;
  if (n === 1) return d;
  for (let i = 0; i < n - 1; i++) s.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i]));
  for (let i = 0; i < n - 1; i++) {
    const [xa, ya] = points[i], [xb, yb] = points[i + 1], h = (xb - xa) / 3;
    d += `C${n1(xa + h)},${n1(ya + h * m[i])} ${n1(xb - h)},${n1(yb - h * m[i + 1])} ${n1(xb)},${n1(yb)}`;
  }
  return d;
}

function area(lift, until, g, H, most = Infinity) {
  const p = frontier(lift, until).flatMap((s, i) => (s && i < most ? [[g.X(i + 1), g.Y(s.v)]] : []));
  if (!p.length) return "";
  const end = p[p.length - 1][0] + g.step / 2;
  return `M0,${H}L0,${n1(p[0][1])}L${shore(p)}H${n1(end)}V${H}Z`;
}

function layers(lift, now, end, g, H) {
  const b = bandsOf(lift, end), cut = now - RECENT, out = [[now, RED]];
  let dark = lift.first > cut ? now : null;
  if (cut >= lift.first) {
    const top = Math.min(b.n - 1, Math.floor((cut - lift.first) / b.size));
    for (let i = top; i >= 0; i--) {
      const when = i === top ? cut : lift.first + b.size * (i + 1);
      out.push([when, b.color(i)]);
      if (dark === null && (n0(i, b.n) <= 0.45 || i === 0)) dark = when;
    }
  }
  const svg = out.map(([when, c], i) => { const d = area(lift, when, g, H); return d && `<path d="${d}" fill="${c}"${i ? ` stroke="${c}"` : ""}/>`; }).join("");
  return { svg: svg + firsts(lift, now, g, H), dark, tops: out.map(([when]) => when) };
}
// Ground at a rep count never reached before is pale with a red edge. Solid red to the floor would look like the biggest gain of all.
function firsts(lift, now, g, H) {
  const r = firstTimes(lift, now);
  if (!r) return "";
  const x = n1(g.X(r[0]) - g.step / 2), w = n1(g.X(r[1]) + g.step / 2 - x), d = area(lift, now, g, H), edge = d.slice(0, d.lastIndexOf("V")).replace(/^M[^L]*L/, "M");
  return `<svg x="${x}" y="0" width="${w}" height="${H}" viewBox="${x} 0 ${w} ${H}" preserveAspectRatio="none"><path d="${d}" fill="${PALE}"/><path d="${edge}" fill="none" stroke="${RED}" stroke-width="${H > 200 ? 14 : 8}" transform="translate(0 ${H > 200 ? 7 : 4})"/></svg>`;
}
// Only the red part, for white words on it.
const redOnly = (lift, now, g, H, most) => `${area(lift, now, g, H, most)}${area(lift, now - RECENT, g, H)}`;
const n0 = (i, n) => (n < 3 ? 0 : i / (n - 2));

export function thumb(lift, now, end) {
  const W = 200, H = 92, g = scale(lift, W, H, 8, 190, 6);
  // At this size a small gain is thinner than a pixel, so its edge gets a red stroke.
  const f = frontier(lift, now), won = newGround(lift, now), runs = [];
  for (const r of won) { const l = runs[runs.length - 1]; if (l && l[l.length - 1] === r - 1) l.push(r); else runs.push([r]); }
  const edge = lift.kind === "reps" ? "" : runs.map((run) => `<path d="M${run.length > 1 ? shore(run.map((r) => [g.X(r), g.Y(f[r - 1].v)])) : `${n1(g.X(run[0]) - 5)},${n1(g.Y(f[run[0] - 1].v))}h10`}" fill="none" stroke="${RED}" stroke-width="6" vector-effect="non-scaling-stroke"/>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${layers(lift, now, end, g, H).svg}${edge}</svg>`;
}

const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
export function news(lift, now, unit, most) {
  const won = newSets(lift, now), told = won.slice(0, won.length > most ? Math.max(1, most - 1) : most).map((s) => describe(lift, s, unit));
  if (won.length > told.length) told.push(`${won.length - told.length} more`);
  return won.length ? `New: ${list(told)}` : "";
}
// What moved, then what did not.
export function headline(lift, now, unit, most = 3) {
  if (now < lift.first) return ["Not started yet."];
  const won = news(lift, now, unit, most), old = lift.kind !== "reps", last = lastGain(lift, now);
  if (!recentBest(lift, now)[0]) return ["Not trained in 90 days.", `Last gain: ${describe(lift, last, unit)}, ${day(last.t)}.`];
  if (!won) return ["No new ground in 90 days.", `Last gain: ${describe(lift, last, unit)}, ${day(last.t)}.`];
  if (lift.first > now - RECENT) return ["All of this is new."];
  const fresh = new Set(newGround(lift, now)), still = frontier(lift, now).flatMap((s, i) => (s && !fresh.has(i + 1) ? [i + 1] : []));
  // Rep counts not even tried say more than rep counts with no record.
  const all = frontier(lift, now).filter(Boolean).length, done = recentBest(lift, now).filter(Boolean).length;
  const under = biggestGap(lift, now);
  if (old && done < all * 0.67) return [`${won}.`, `No set past ${done} ${done === 1 ? "rep" : "reps"} in those 90 days.`];
  if (under && under.at < shortest(lift, now)) return [`${won}.`, `No set under ${shortest(lift, now)} reps in those 90 days.`];
  if (under) return [`${won}.`, `Lately ${weight(under.by, unit)} ${unit === "lbs" ? "lb" : "kg"} below your best at ${under.at} ${under.at === 1 ? "rep" : "reps"}.`];
  return old && still.length ? [`${won}.`, `Nothing new at ${list(ranges(still).split(", "))} ${still.length === 1 && still[0] === 1 ? "rep" : "reps"}.`] : [`${won}.`];
}

export function subtitle(lift) {
  return {
    load: "Heaviest weight you have done, for each number of reps.",
    added: "Most weight you have added to your body, for each number of reps.",
    assisted: "Higher land means less help, for each number of reps.",
    reps: "No weight here. The land grows to the right as you do more reps.",
  }[lift.kind];
}

// options: { width, height, now, end, unit, at (rep count under the pointer), note, playing }
export function stage(lift, o) {
  const { width: W, height: H, now, end, unit } = o, small = W < 700;
  const x0 = small ? 30 : 70, x1 = W - (small ? 46 : 150), left = small ? 22 : 52, room = W - left * 2;
  // Leave room for the words at the top right when the land stays high over there.
  let g = scale(lift, W, H, x0, x1, 0);
  const highRight = frontier(lift, end).some((s, i) => s && g.X(i + 1) > W - 640 && g.Y(s.v) < H * 0.16);
  g = scale(lift, W, H, x0, x1, small ? 262 : highRight ? 310 : 180);

  const f = frontier(lift, now), L = layers(lift, now, end, g, H);
  const text = (x, y, s, size, fill, extra = "") => `<text x="${n1(x)}" y="${n1(y)}" font-size="${size}" fill="${fill}" ${extra}>${esc(s)}</text>`;
  const gap = (g.R <= 30 ? 1 : g.R <= 60 ? 2 : g.R <= 150 ? 5 : 20) * (small ? 2 : 1);
  const ticks = (small ? [1, 5, 10, 15, 20, 25, 30] : [1, 3, 5, 8, 10, 12, 15, 20, 25, 30]).map((r) => (gap > 2 || g.R > 30 ? (r === 1 ? 1 : Math.ceil(r / 5) * 5 * Math.ceil(gap / 2)) : r)).filter((r, i, a) => r <= g.R && a.indexOf(r) === i);
  const repName = (r) => (r === 1 ? "1 rep" : r === 30 && lift.kind !== "reps" ? "30+" : r);

  // Name, rep scale and subtitle: ink on the sea and on pale land, white on dark land and on red.
  const name = fitName(lift.name, room, small ? 54 : 128, small ? 38 : 56);
  const nameTop = H - 58 - (small ? 50 : 42) - name.lines.length * name.size * 0.96;
  // The best of the last 90 days, drawn only where it is under the edge: that gap is ground not held.
  const lately = recentBest(lift, now), done = lately.filter(Boolean).length, gaps = [];
  if (lift.first <= now - RECENT) for (let i = 0; i < done; i++) if (lately[i].v < f[i].v - 0.05) {
    const l = gaps[gaps.length - 1];
    if (l && l[l.length - 1] === i - 1) l.push(i); else gaps.push(i ? [i - 1, i] : [i]);
  }
  const at90 = (i) => [g.X(i + 1), g.Y(lately[i].v)], tail = gaps.length ? at90(gaps[gaps.length - 1].at(-1)) : null;
  const shortBy = lift.kind === "reps" && done && done < f.filter(Boolean).length;
  const tag = tail && { x: Math.max(left + 76, tail[0]), y: tail[1] + 20 };
  const now90 = (c) => {
    if (shortBy) { const x = g.X(done) + g.step / 2; return `<path d="M${n1(x)},${n1(g.Y(0))}V${H - 40}" stroke="${c}" stroke-width="2" stroke-dasharray="7 5"/>` + text(x + 8, g.Y(0) + 22, "90-day best", 14, c); }
    if (!tail) return "";
    return gaps.map((r) => `<path d="M${r.length > 1 ? shore(r.map(at90)) : `${n1(at90(r[0])[0] - 12)},${n1(at90(r[0])[1])}h24`}" fill="none" stroke="${c}" stroke-width="2.4" stroke-dasharray="7 5"/>`).join("") + text(tag.x, tag.y, "90-day best", 14, c, 'text-anchor="end"');
  };
  // Dates on the layers themselves, at the left, where there is room.
  const years = (c) => {
    let out = "", low = g.Y(f[0]?.v ?? 0) + 8;
    if (lift.kind === "reps") return "";
    const tops = L.tops.map((t) => { const s = frontier(lift, t)[0]; return s ? g.Y(s.v) : H; });
    for (let y = new Date(now).getFullYear() - 1; y >= new Date(lift.first).getFullYear(); y--) {
      const s = frontier(lift, new Date(y + 1, 0, 1).getTime() - 1)[0], at = s && g.Y(s.v) + 17;
      if (!s || tops.some((t) => t > at - 13 && t < at + 5) || at < low + 16 || at > nameTop - 8 || (gaps[0]?.[0] === 0 && Math.abs(at90(0)[1] - at + 5) < 13) || (tag && tag.x - 78 < left + 80 && Math.abs(tag.y - at) < 17)) continue;
      out += text(left, at, `End of ${y}`, 14, c); low = at;
    }
    return out;
  };
  // Past the longest recent set nothing was held at all, so say so on the land itself.
  const rest = f.filter(Boolean).length, idleX = lift.kind !== "reps" && lift.first <= now - RECENT && done && rest - done >= 3 ? g.X(done) + g.step / 2 : 0;
  const quietAt = () => {
    const says = small ? ["No sets here", "in 90 days"] : ["No sets here in 90 days"], w = Math.max(...says.map((l) => wide(l, true))) * (small ? 14 : 18) + 8, from = g.Y(lately[done - 1].v);
    const below = Math.max(...f.flatMap((q, i) => (q && i >= done && g.X(i + 1) - g.step < idleX + w + 16 ? [g.Y(q.v)] : []))), at = Math.max(below + (small ? 24 : 34), from + 12);
    return { says, w, at, fits: at + (says.length - 1) * 17 < nameTop - 10 && idleX + w + 16 < g.X(rest) + g.step / 2 };
  };
  const idle = idleX && quietAt().fits ? idleX : 0;
  const quiet = (c) => {
    if (!idle) return "";
    const from = g.Y(lately[done - 1].v);
    return `<path d="M${n1(at90(done - 1)[0])},${n1(from)}H${n1(idle)}V${n1(Math.max(from, nameTop - 6))}" fill="none" stroke="${c}" stroke-width="2.4" stroke-dasharray="7 5"/>`;
  };
  const plate = () => {
    if (!idle) return "";
    const { says, w, at } = quietAt();
    return `<rect x="${n1(idle + 8)}" y="${n1(at - (small ? 15 : 20))}" width="${n1(w + 8)}" height="${small ? 40 : 29}" fill="${SEA}"/>` + says.map((l, i) => text(idle + 16, at + i * 17, l, small ? 14 : 18, INK, 'font-weight="600"')).join("");
  };
  const words = (c) => {
    const size = small ? 15 : 21, sub = wrap(o.note || subtitle(lift), (small ? room * 0.86 : room) / size), subTop = H - 58 - (sub.length - 1) * 20;
    let out = name.lines.map((l, i) => text(left - name.size * 0.04, subTop - (small ? 30 : 42) - (name.lines.length - 1 - i) * name.size * 0.96, l, n1(name.size), c, 'font-weight="700" letter-spacing="-.045em"')).join("");
    out += sub.map((l, i) => text(left, subTop + i * 20, l, size, c)).join("");
    out += now90(c) + quiet(c) + years(c);
    return out + ticks.map((r) => text(g.X(r), H - 16, repName(r), 14, c, 'text-anchor="middle"')).join("");
  };
  const clip = L.dark === null ? "" : area(lift, L.dark, g, H), isNew = firstTimes(lift, now), red = redOnly(lift, now, g, H, isNew ? isNew[0] - 1 : undefined);
  // The pointer's line sits on the land but under the words.
  const held = o.at ? f[o.at - 1] : null;
  let s = L.svg + (held ? `<path d="M${n1(g.X(o.at))},${n1(g.Y(held.v))}V${n1(g.X(o.at) < left + Math.max(...name.lines.map((l) => wide(l, true))) * name.size ? Math.max(g.Y(held.v), nameTop - 4) : H - 36)}" stroke="#fff" stroke-opacity=".7"/>` : "") + words(INK);
  if (clip || red) s += `<clipPath id="dark"><path d="${clip}"/><path d="${red}" clip-rule="evenodd"/></clipPath><g clip-path="url(#dark)">${words("#fff")}</g>`;

  s += plate();
  // The number on each step. Grey when it comes from a longer set.
  const boxes = [];
  let first = true, grey = false, prev = -99;
  for (const r of ticks) {
    const b = f[r - 1];
    if (!b || lift.kind === "reps" || g.X(r) - prev < 50) continue;
    const longer = b.r > r && r < 30, x = g.X(r), y = g.Y(b.v) - 14; grey ||= longer; prev = x;
    const u = first && b.v ? (unit === "lbs" ? " lb" : " kg") : ""; first = false;
    boxes.push([x - 30, x + (u ? 62 : 30), y - 18, y + 4]);
    s += text(x, y, label(lift, b.v, unit) + u, 17, longer ? MUTE : INK, `font-weight="${longer ? 400 : 600}" text-anchor="${r === 1 ? "start" : "middle"}"${r === 1 ? ` dx="-14"` : ""}`);
  }

  if (held) s += `<circle cx="${n1(g.X(o.at))}" cy="${n1(g.Y(held.v))}" r="7" fill="${INK}" stroke="#fff" stroke-width="2.5"/>`;

  // What moved, what did not, and how to read the colours.
  const hx = small ? left : W - left, anchor = small ? "start" : "end", big = small ? 23 : 30;
  let y = small ? 40 : 60;
  headline(lift, now, unit, small ? 2 : 3).forEach((h, i) => {
    const size = small && i ? 20 : big;
    wrap(h, (small ? room : Math.min(room, 760)) / size, !i).forEach((l) => {
      s += text(hx, y, l, size, INK, `font-weight="${i ? 400 : 700}" letter-spacing="-.02em" text-anchor="${anchor}"`); y += big * 1.18;
    });
  });
  const b = bandsOf(lift, end), aged = now - RECENT >= lift.first, won = newSets(lift, now).length, said = [];
  if (aged) {
    const n = Math.min(b.n - 1, Math.floor((now - RECENT - lift.first) / b.size)) + 1, w = small ? 13 : 16, total = (n + (won ? 1 : 0)) * w, from = small ? left : W - left - total;
    for (let i = 0; i < n + (won ? 1 : 0); i++) s += `<rect x="${n1(from + i * w)}" y="${n1(y - 8)}" width="${w + 0.5}" height="10" fill="${i < n ? b.color(i) : RED}"/>`;
    s += text(small ? from + total + 10 : from - 10, y + 2, small ? `from ${month(lift.first)}` : month(lift.first), small ? 14 : 16, MUTE, `text-anchor="${small ? "start" : "end"}"`);
    y += small ? 21 : 24;
    const m = Math.round(b.size / (30.44 * DAY));
    said.push(`Each layer is ${m} months, oldest darkest.`);
  }
  if (won) said.push(`Red is new in the 90 days to ${day(now)}.`);
  if (isNew) said.push(`Pale is your first time at ${isNew[0] === isNew[1] ? isNew[0] : isNew.join("–")} reps.`);
  if (tail || shortBy || idle) said.push(`The dashed line is your best in ${won ? "those" : "the last"} 90 days.`);
  if (grey) said.push("Grey numbers come from a longer set.");
  said.forEach((k, i) => { s += text(hx, y + 2 + i * (small ? 19 : 22), k, small ? 14 : 16, MUTE, `text-anchor="${anchor}"`); });
  const keyEnd = y + said.length * (small ? 19 : 22), keyWide = Math.max(0, ...said.map((k) => wide(k) * 16));
  // The record that has stood longest, lifted clear of the numbers.
  const old = lift.kind !== "reps" && oldestRecord(lift, now);
  if (old && !o.at && !o.playing) {
    const x = g.X(old.at), y = g.Y(old.v), tries = triesSince(lift, old, now), record = describe(lift, { ...old, r: old.at }, unit);
    const said = small ? `${record} unbeaten` : `${record}, unbeaten since ${day(old.t)}`;
    const then = small ? `since ${day(old.t)}` : tries.count ? `${tries.count} ${tries.count === 1 ? "set" : "sets"} since, the last on ${day(tries.last.t)}` : "Not tried since", half = Math.max(wide(said) * 8, wide(then) * 7) + 4;
    const tx = Math.max(left + half, Math.min(W - left - half, x)), clear = (up) => boxes.every(([a, b, c, d]) => tx + half < a || tx - half > b || y - up - 12 < c || y - up - 48 > d);
    // Above the land it hangs over, and clear of the numbers.
    const land = Math.min(...f.flatMap((q, i) => (q && Math.abs(g.X(i + 1) - tx) < half + g.step ? [g.Y(q.v)] : [])));
    let up = Math.max(small ? 60 : 90, y - land + 4);
    while (!clear(up) && up < 260) up += 6;
    // Never over the key. If there is no room between the two, the ring alone marks the place.
    const under = !small && tx + half < W - left - keyWide ? 0 : keyEnd;
    if (y - up - 50 < under) { up = y - under - 50; if (up < 44 || !clear(up)) up = 0; }
    if (up) s += `<path d="M${n1(x)},${n1(y - 40)}V${n1(y - up)}" stroke="${INK}"/>`;
    s += `<circle cx="${n1(x)}" cy="${n1(y)}" r="7" fill="${SEA}" stroke="${INK}" stroke-width="2.5"/>`;
    if (up) s += text(tx, y - up - 32, said, 16, INK, 'text-anchor="middle"') + text(tx, y - up - 12, then, 14, MUTE, 'text-anchor="middle"');
  }
  return { svg: s, repAt: (x) => Math.max(1, Math.min(g.R, Math.round(1 + (x - x0) / g.step))) };
}

export const wrapSvg = (inner, W, H, foot = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H + (foot ? 56 : 0)}" viewBox="0 0 ${W} ${H + (foot ? 56 : 0)}" font-family="${FONT}"><rect width="100%" height="100%" fill="${SEA}"/>${inner}${foot ? `<text x="52" y="${H + 35}" font-size="16" fill="${MUTE}">${esc(foot)}</text>` : ""}</svg>`;

export function readout(lift, now, r, unit) {
  const s = frontier(lift, now)[r - 1], reps = `${r} ${r === 1 ? "rep" : "reps"}`;
  if (!s) return `${reps}: nothing logged yet.`;
  const best = s.r === r ? `${describe(lift, s, unit)}, ${day(s.t)}.` : `${reps}: best is from ${describe(lift, s, unit)}, ${day(s.t)}.`, late = recentBest(lift, now)[r - 1];
  return late === s ? best : `${best} ${late ? `Last 90 days: ${describe(lift, late, unit)}.` : "Not done in the last 90 days."}`;
}
export { DAY };
