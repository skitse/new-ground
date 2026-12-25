// Local server with the stand-in Hevy. LOG=full|empty|cardio|first|huge  UNIT=kg|lbs  FAIL=429|401|500  FAIL_PAGE=5  WAIT=250  PORT=8787
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, normalize } from "node:path";
import worker from "../src/worker.js";
import { mockHevy, ENV } from "./mock.js";
const port = +(process.env.PORT || 8787), root = new URL("../public", import.meta.url).pathname;
const TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const hevy = await mockHevy({ log: process.env.LOG, unit: process.env.UNIT, fail: process.env.FAIL ? { "/v1/workouts": +process.env.FAIL } : {}, failPage: +process.env.FAIL_PAGE || 0, wait: +process.env.WAIT || 0 });
const headers = Object.fromEntries((await readFile(root + "/_headers", "utf8")).split("\n").filter((l) => l.startsWith("  ")).map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const ASSETS = { async fetch(q) {
  const p = normalize(new URL(q.url).pathname); 
  try { const f = root + (p === "/" ? "/index.html" : p); return new Response(await readFile(f), { headers: { ...headers, "content-type": TYPE[extname(f)] || "application/octet-stream" } }); }
  catch { return new Response("Not found", { status: 404 }); }
} };
http.createServer(async (q, r) => {
  const a = await worker.fetch(new Request(`http://localhost:${port}${q.url}`, { method: q.method, headers: q.headers }), { ...ENV(hevy), ASSETS });
  const h = {}; a.headers.forEach((v, k) => { if (k !== "set-cookie") h[k] = v; }); const c = a.headers.getSetCookie(); if (c.length) h["set-cookie"] = c;
  r.writeHead(a.status, h); r.end(Buffer.from(await a.arrayBuffer()));
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}`));
