import { toLifts, newGround, lastGain, frontier, describe, RECENT } from "./model.js";
import { stage, thumb, wrapSvg, readout, headline, news, subtitle, day } from "./draw.js";
import { demoWorkouts, demoTypes } from "./demo.js";

const $ = (id) => document.getElementById(id);
const FEW = 12, STORE = "new-ground";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let S = null; // { lifts, skipped, unit, end, start, demo }
let lift = null, now = 0, at = 0, showAll = false, pic = null, frame = 0;

function use(workouts, types, unit, demo) {
  const end = Date.now(), { lifts, skipped } = toLifts(workouts, types, end);
  S = { lifts, skipped, unit, end, demo };
  showAll = false; at = 0;
  $("view").hidden = $("all").hidden = !lifts.length;
  if (!lifts.length) return false;
  S.start = Math.min(...lifts.map((l) => l.first));
  $("from").textContent = day(S.start);
  now = end;
  // Open on a lift that has something to say: the most trained one with new ground.
  pick(lifts.slice(0, 6).find((l) => newGround(l, end).length) || lifts[0]);
  overview();
  return true;
}

function pick(l) {
  lift = l; at = 0;
  $("title").textContent = l.name;
  document.querySelectorAll("#lifts button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === l.id)));
  draw();
}

function draw() {
  const box = $("stage"), width = box.clientWidth, height = box.clientHeight;
  if (!lift || !width) return;
  const note = at ? readout(lift, now, at, S.unit) : "";
  pic = stage(lift, { width, height, now, end: S.end, unit: S.unit, at, note, playing: !!frame });
  box.innerHTML = wrapSvg(pic.svg, width, height);
  box.firstChild.setAttribute("aria-hidden", "true");
  $("now").textContent = day(now);
  $("date").value = Math.round(((now - S.start) / (S.end - S.start || 1)) * 1000);
  $("date").setAttribute("aria-valuetext", day(now));
}

function speak() {
  const f = frontier(lift, now), said = [];
  f.forEach((s, i) => { if (s && s.r === i + 1) said.push(`${describe(lift, s, S.unit)}, ${day(s.t)}`); });
  $("spoken").textContent = `${headline(lift, now, S.unit).join(" ")} ${subtitle(lift)} Records: ${said.join("; ") || "none"}. Use left and right arrows to step through rep counts.`;
}

function overview() {
  const { lifts, skipped, end, unit } = S, won = lifts.filter((l) => newGround(l, end).length), one = lifts.length === 1;
  $("count").textContent = one ? "One lift so far." : won.length
    ? `New ground on ${won.length} of ${lifts.length} lifts in the last 90 days.`
    : `No new ground on these ${lifts.length} lifts in the last 90 days.`;
  // Of the lifts still being trained, the one that has gone longest without a gain.
  const waiting = lifts.filter((l) => l.last > end - RECENT && !newGround(l, end).length).sort((a, b) => lastGain(a, end).t - lastGain(b, end).t)[0];
  $("waiting").textContent = waiting && !one ? `Of the lifts you still train, ${waiting.name} has waited longest: no gain since ${day(lastGain(waiting, end).t)}.` : "";
  $("lifts").replaceChildren(...lifts.slice(0, showAll ? undefined : FEW).map((l) => {
    const b = document.createElement("button"), list = newGround(l, end), name = document.createElement("b"), note = document.createElement("small");
    b.type = "button"; b.dataset.id = l.id;
    b.innerHTML = thumb(l, end, end);
    name.textContent = l.name;
    note.textContent = list.length ? (l.first > end - RECENT ? "All new" : news(l, end, unit, 1)) : l.last < end - RECENT ? `Last trained ${day(l.last)}` : `No gain since ${day(lastGain(l, end).t)}`;
    b.classList.toggle("new", list.length > 0);
    b.setAttribute("aria-pressed", String(l === lift));
    b.append(name, note);
    b.onclick = () => { stop(); now = end; pick(l); speak(); $("view").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" }); };
    return b;
  }));
  $("more").hidden = showAll || lifts.length <= FEW;
  $("more").textContent = `Show all ${lifts.length} lifts`;
  $("skipped").textContent = skipped.length ? `Not drawn, because they are logged by time or distance: ${skipped.slice(0, 8).join(", ")}${skipped.length > 8 ? ` and ${skipped.length - 8} more` : ""}.` : "";
}

function stop() { cancelAnimationFrame(frame); clearTimeout(frame); frame = 0; $("play").textContent = "Replay"; }
function play() {
  if (frame) { stop(); return draw(); }
  const from = lift.first, to = S.end, began = performance.now(), ms = 5000;
  at = 0; $("play").textContent = "Stop";
  if (calm.matches) { // One still frame per quarter of the history, no motion between them.
    let i = 0;
    const next = () => { now = from + ((to - from) * ++i) / 4; draw(); if (i < 4) frame = setTimeout(next, 900); else { stop(); draw(); } };
    return next();
  }
  const tick = (t) => {
    const k = Math.min(1, Math.max(0, (t - began) / ms));
    now = from + (to - from) * k; draw();
    if (k < 1) frame = requestAnimationFrame(tick); else { stop(); draw(); }
  };
  frame = requestAnimationFrame(tick);
}

function notice(text, action, run) {
  const box = $("notice");
  box.hidden = !text; box.textContent = text || "";
  if (action) { const b = document.createElement("button"); b.type = "button"; b.textContent = action; b.onclick = run; box.append(b); }
}

class Problem extends Error {}
let reading = null; // The read in progress. Aborting it stops every page of it.
async function get(path, signal, tries = 3) {
  for (let i = 1; ; i++) {
    let r = null;
    try { r = await fetch(path, { signal }); if (r.ok) return await r.json(); } catch { signal.throwIfAborted(); }
    if (r && [400, 401, 429].includes(r.status)) throw new Problem({ 401: "signin", 429: "busy" }[r.status] || "hevy");
    if (i === tries) throw new Problem("hevy");
    await new Promise((ok) => setTimeout(ok, 500 * i));
    signal.throwIfAborted();
  }
}
// Reads every page, four at a time. A workout that moves between pages while we read is kept once.
async function every(path, field, signal, progress = () => {}) {
  const first = await get(`${path}?page=1`, signal), found = new Map(), total = Math.max(1, first.page_count || 1);
  const keep = (d) => { signal.throwIfAborted(); d[field].forEach((x) => found.set(x.id, x)); progress(found.size, total); };
  keep(first);
  let page = 1;
  await Promise.all([0, 1, 2, 3].map(async () => { while (++page <= total) keep(await get(`${path}?page=${page}`, signal)); }));
  return [...found.values()];
}
const letGo = () => fetch("/auth/logout", { method: "POST" }).catch(() => {});

async function load() {
  reading?.abort();
  const run = (reading = new AbortController()), { signal } = run;
  $("connect").hidden = true;
  $("leave").hidden = false;
  $("view").hidden = $("all").hidden = true;
  $("who").textContent = "";
  notice("Reading your log.");
  try {
    const [me, types, workouts] = await Promise.all([
      get("/api/me", signal), every("/api/exercises", "exercises", signal),
      every("/api/workouts", "workouts", signal, (n, pages) => pages > 1 && notice(`Reading your log. ${n} of about ${pages * 10} workouts.`)),
    ]);
    signal.throwIfAborted();
    letGo(); // The log is read, so the access is no longer needed.
    const log = { workouts, types: types.map((t) => [t.id, t.type]), unit: me.unit, username: me.username };
    try { sessionStorage.setItem(STORE, JSON.stringify(log)); } catch { /* too large to keep: a reload will need Connect again */ }
    show(log);
  } catch (e) {
    if (signal.aborted) return; // Disconnected, or a newer read took over.
    run.abort();
    if (e.message === "signin") { signedOut(); return sample("Your sign-in has ended. Connect again to see your own land."); }
    notice(e.message === "busy" ? "Hevy asks us to slow down. Wait five minutes, then try again." : "Hevy did not answer. Your log is safe there.", "Try again", load);
  }
}
function show(log) {
  $("connect").hidden = true; $("leave").hidden = false;
  $("who").textContent = log.username ? `@${log.username}` : "";
  notice("");
  if (use(log.workouts, new Map(log.types), log.unit, false)) { speak(); return calm.matches ? undefined : play(); }
  notice(log.workouts.length ? "Your log has no sets with reps yet, so there is no land to draw. Time and distance are not drawn." : "Your Hevy log is empty. Log one workout and come back: it will all be new ground.", "See the sample", () => sample());
}
function signedOut() {
  sessionStorage.removeItem(STORE);
  $("connect").hidden = false; $("leave").hidden = true;
}
function sample(text) {
  use(demoWorkouts(), demoTypes(), "kg", true); speak();
  $("who").textContent = "This is an invented lifter. Connect to see yours.";
  notice(text || "");
}

$("date").oninput = (e) => { stop(); at = 0; now = S.start + (S.end - S.start) * (e.target.value / 1000); draw(); };
$("date").onchange = speak;
$("play").onclick = play;
$("more").onclick = () => { showAll = true; overview(); $("lifts").children[FEW]?.focus(); };
$("leave").onclick = async () => { reading?.abort(); stop(); signedOut(); await letGo(); sample("Disconnected. Your log is gone from this page."); };
$("stage").onpointermove = $("stage").onpointerdown = (e) => { if (frame || !pic) return; const r = pic.repAt(e.clientX - $("stage").getBoundingClientRect().left); if (r !== at) { at = r; draw(); } };
$("stage").onpointerleave = (e) => { if (e.pointerType !== "touch" && at && document.activeElement !== $("stage")) { at = 0; draw(); } };
$("stage").onblur = () => { at = 0; draw(); };
$("stage").onkeydown = (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!d) return;
  e.preventDefault(); stop();
  at = Math.max(1, Math.min(Math.max(8, lift.reps), at + d)); draw();
  $("live").textContent = readout(lift, now, at, S.unit);
};
$("save").onclick = async () => {
  const W = 1440, H = 900, k = 2, foot = `New Ground for Hevy${S.demo ? ". Sample data" : ""}. ${day(now)}`;
  const svg = wrapSvg(stage(lift, { width: W, height: H, now, end: S.end, unit: S.unit }).svg, W, H, foot);
  const img = new Image(), src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    img.src = src; await img.decode();
    const c = document.createElement("canvas"); c.width = W * k; c.height = (H + 56) * k;
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const a = document.createElement("a"), png = await new Promise((ok) => c.toBlob(ok, "image/png"));
    a.href = URL.createObjectURL(png); a.download = `new-ground-${lift.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "")}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  } catch { notice("This browser could not save the image. A screenshot works too."); }
  URL.revokeObjectURL(src);
};
new ResizeObserver(() => { if (!frame) draw(); }).observe($("stage"));

const query = new URLSearchParams(location.search), problem = query.get("problem");
if (location.search) history.replaceState(null, "", location.pathname);
const kept = !query.has("connected") && sessionStorage.getItem(STORE);
if (query.has("connected")) load();
else if (kept) show(JSON.parse(kept));
else sample({ declined: "Nothing was connected. Here is the sample again.", signin: "Hevy sign-in did not finish. Please try once more.", setup: "This copy has no Hevy app set up yet. The sample works." }[problem]);
