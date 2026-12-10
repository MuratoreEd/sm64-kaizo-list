#!/usr/bin/env node
// Screenshot each finding's element from a running site with headless Chrome/Edge over CDP.
// Usage: node shoot.mjs <findings.json> <outDir>
// findings.json: { "base": "http://localhost:5173", "viewport": [1440, 900],
//   "findings": [{ "id": "K1-star-card", "path": "/stars/x", "selector": ".card",
//     "pad": 16, "viewport": [390, 844], "index": 0, "full": false, "wait": 1500,
//     "theme": "light", "script": "document.body.classList.add('x')" }] }
// A top-level "script" runs on every finding that has none of its own.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [, , specPath, outDir] = process.argv;
if (!specPath || !outDir) {
  console.error("Usage: node shoot.mjs <findings.json> <outDir>");
  process.exit(1);
}
const spec = JSON.parse(readFileSync(specPath, "utf8"));
mkdirSync(outDir, { recursive: true });

const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const exe = candidates.find((p) => existsSync(p));
if (!exe) throw new Error("No Chrome or Edge found; set CHROME_PATH");

const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), "slop-shot-"));
const browser = spawn(exe, [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) {
  await sleep(200);
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    wsUrl = list.find((t) => t.type === "page")?.webSocketDebuggerUrl;
  } catch {}
}
if (!wsUrl) throw new Error("Browser did not start");

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0;
const pending = new Map();
ws.addEventListener("message", (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)); }, 30_000);
  pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) =>
  (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;

await send("Page.enable");
await send("Runtime.enable");
const results = [];
for (const f of spec.findings) {
  const [w, h] = f.viewport ?? spec.viewport ?? [1440, 900];
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: w < 600 });
  if (f.theme) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: f.theme }] });
  await send("Page.navigate", { url: new URL(f.path, spec.base).href });
  await sleep(f.wait ?? 2500);
  // Optional page script, e.g. to stand in a picture that local test data lacks. Runs before the crop.
  const script = f.script ?? spec.script;
  if (script) { await evaluate(`(async () => { ${script} })()`); await sleep(800); }
  let clip;
  if (f.selector && !f.full) {
    const box = await evaluate(`(() => {
      const el = document.querySelectorAll(${JSON.stringify(f.selector)})[${f.index ?? 0}];
      if (!el) return null;
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
    })()`);
    if (!box) { console.warn(`! ${f.id}: selector not found: ${f.selector}`); results.push({ id: f.id, ok: false }); continue; }
    await sleep(600);
    const pad = f.pad ?? 16;
    const x = Math.max(0, box.x - pad), y = Math.max(0, box.y - pad);
    clip = { x, y, width: Math.min(box.w + pad * 2, w - x), height: Math.min(box.h + pad * 2, f.maxHeight ?? 1400), scale: 1 };
  } else {
    clip = { x: 0, y: f.scrollY ?? 0, width: w, height: f.height ?? h, scale: 1 };
  }
  const shot = await send("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true });
  const file = join(outDir, `${f.id}.png`);
  writeFileSync(file, Buffer.from(shot.data, "base64"));
  console.log(`ok ${f.id} -> ${file}`);
  results.push({ id: f.id, ok: true, file });
}
ws.close();
browser.kill();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
if (results.some((r) => !r.ok)) process.exitCode = 2;
