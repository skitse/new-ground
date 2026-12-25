// Takes the screenshots from the invented lifter with a local Chrome. Start "npm run dev" first.
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", URL_ = process.argv[2] || "http://localhost:8787/", OUT = process.argv[3] || "screenshots";
const dir = await mkdtemp(join(tmpdir(), "ng-shots-"));
const chrome = spawn(CHROME, ["--headless=new", "--hide-scrollbars", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const browser = await new Promise((ok) => { let s = ""; chrome.stderr.on("data", (d) => { const m = (s += d).match(/ws:\/\/([^/]+)\//); if (m) ok(m[1]); }); });
const page = (await (await fetch(`http://${browser}/json`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok) => (ws.onopen = ok));
let id = 0; const wait = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result || d); wait.delete(d.id); };
const cdp = (method, params = {}) => new Promise((ok) => { wait.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
const run = (js) => cdp("Runtime.evaluate", { expression: `(async()=>{${js}; await new Promise(r=>setTimeout(r,400))})()`, awaitPromise: true });
const pickLift = (n) => `[...document.querySelectorAll('#lifts button')].find(b=>b.textContent.startsWith(${JSON.stringify(n)})).click(); await new Promise(r=>setTimeout(r,900))`;
async function shot(name, w, h, js, mobile = false) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile });
  await cdp("Page.navigate", { url: URL_ }); await new Promise((r) => setTimeout(r, 900));
  await run(js);
  await writeFile(join(OUT, name), Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64")); console.log(name);
}
await shot("1-one-lift.png", 1440, 900, "");
await shot("2-any-day-any-reps.png", 1440, 900, `document.getElementById('more').click(); ${pickLift("Squat")}; const d=document.getElementById('date'); d.value=688; d.dispatchEvent(new Event('input')); const s=document.getElementById('stage'), b=s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointermove',{clientX:b.left+385,clientY:400})); scrollTo(0,0)`);
await shot("3-every-lift.png", 1440, 900, `document.getElementById('more').click(); document.getElementById('all').scrollIntoView()`);
await shot("phone.png", 390, 844, "", true);
if (process.env.EXTRA) {
  await shot("x-replay.png", 390, 844, `document.getElementById("play").click(); await new Promise(r=>setTimeout(r,2300)); document.getElementById("play").click()`, true);
  for (const [f, n] of [["x-push.png", "Push Up"], ["x-pull.png", "Pull Up"], ["x-dip.png", "Chest Dip"], ["x-incline.png", "Incline"]]) await shot(f, 1440, 900, `document.getElementById("more").click(); ${pickLift(n)}; scrollTo(0,0)`);
}
ws.close(); chrome.kill(); await new Promise((ok) => chrome.once("exit", ok)); await rm(dir, { recursive: true, force: true });
