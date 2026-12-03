// Takes the README screenshots (docs/screenshots/) from a running app, using headless
// Chrome or Edge over the DevTools protocol (no extra packages). Also records a short
// phone clip of building a receipt as a GIF (needs ffmpeg on PATH; skipped otherwise).
// It never submits anything, so the database is not changed.
//
//   npm run dev                                   (in another terminal)
//   npm run screenshots
//
// Env: BASE_URL (default http://localhost:3000), CHROME (path to chrome/msedge),
//      CDP_PORT (use a browser you started yourself with --remote-debugging-port).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient, type Role } from "@prisma/client";
import { SESSION_COOKIE, signSession } from "../src/lib/session";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = path.join(process.cwd(), "docs", "screenshots");
// CDP_PORT: attach to a browser already started with --remote-debugging-port (instead of starting one).
const PORT = Number(process.env.CDP_PORT ?? 9333);
const ATTACH = !!process.env.CDP_PORT;
const db = new PrismaClient();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
  const list = [
    process.env.CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  const found = list.find((p) => p && existsSync(p));
  if (!found) throw new Error("No Chrome or Edge found: set CHROME=<path>");
  return found;
}

/** Minimal DevTools-protocol client for one page. */
class Page {
  private id = 0;
  private waiting = new Map<number, (v: { result?: unknown; error?: { message: string } }) => void>();
  private listeners: ((m: { method: string; params: unknown }) => void)[] = [];
  constructor(private ws: WebSocket) {
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id) this.waiting.get(m.id)?.(m);
      else for (const l of this.listeners) l(m);
    };
  }
  static async open(): Promise<Page> {
    for (let i = 0; i < 50; i++) {
      try {
        const targets = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
        const page = targets.find((t) => t.type === "page");
        if (page) {
          const ws = new WebSocket(page.webSocketDebuggerUrl);
          await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
          return new Page(ws);
        }
      } catch {}
      await sleep(200);
    }
    throw new Error("browser did not start");
  }
  send<T = Record<string, unknown>>(method: string, params: object = {}): Promise<T> {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) =>
      this.waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result as T))),
    );
  }
  once(method: string, timeout = 30000) {
    return new Promise<void>((resolve) => {
      const t = setTimeout(resolve, timeout);
      this.listeners.push((m) => m.method === method && (clearTimeout(t), resolve()));
    });
  }
  async eval<T>(expression: string): Promise<T> {
    const r = await this.send<{ result: { value: T } }>("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    return r.result.value;
  }
  /** Opens a page; retries when the dev server shows an error instead of the page. */
  async goto(p: string) {
    for (let attempt = 1; ; attempt++) {
      const loaded = this.once("Page.loadEventFired", 90000);
      await this.send("Page.navigate", { url: BASE + p });
      await loaded;
      await this.eval("document.fonts.ready.then(() => true)");
      await sleep(400);
      const ok = await this.eval<boolean>(`!!document.querySelector("h1, form, table")`);
      if (ok || attempt === 3) break;
      console.log(`  retrying ${p}`);
      await sleep(3000);
    }
    // Hide the Next.js dev-mode badge.
    await this.eval(`(() => { const st = document.createElement("style"); st.textContent = "nextjs-portal{display:none!important}"; document.head.append(st); return true; })()`);
  }
  async size(width: number, height: number, mobile: boolean) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  }
  async shot(file: string, fullPage = false) {
    let clip;
    if (fullPage) {
      const { cssContentSize: s } = await this.send<{ cssContentSize: { width: number; height: number } }>("Page.getLayoutMetrics");
      clip = { x: 0, y: 0, width: s.width, height: Math.min(s.height, 2400), scale: 1 };
    }
    const { data } = await this.send<{ data: string }>("Page.captureScreenshot", { format: "png", captureBeyondViewport: fullPage, clip });
    writeFileSync(file, Buffer.from(data, "base64"));
  }
  async click(selector: string) {
    const box = await this.eval<{ x: number; y: number } | null>(
      `(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({block:"center"}); const r = e.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`,
    );
    if (!box) throw new Error(`not found: ${selector}`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await this.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: "left", clickCount: 1 });
    }
  }
  async type(text: string) {
    for (const ch of text) {
      await this.send("Input.insertText", { text: ch });
      await sleep(60);
    }
  }
  async signInAs(role: Role) {
    const u = await db.user.findFirst({ where: { role, active: true }, orderBy: { id: "asc" } });
    if (!u) throw new Error(`no active ${role} user in the database`);
    const value = await signSession({ uid: u.id, role: u.role, name: u.name });
    await this.send("Network.clearBrowserCookies");
    await this.send("Network.setCookie", { name: SESSION_COOKIE, value, url: BASE, path: "/" });
  }
  close() {
    this.ws.close();
  }
}

/** Records a phone clip of building a receipt (search, pick, raise the quantity). Nothing is submitted. */
async function recordReceiptClip(page: Page) {
  if (spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status !== 0) {
    console.log("ffmpeg not found: skipping the GIF");
    return;
  }
  const frames = mkdtempSync(path.join(os.tmpdir(), "frames-"));
  let n = 0;
  const frame = async (repeat = 1) => {
    const { data } = await page.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
    for (let i = 0; i < repeat; i++) writeFileSync(path.join(frames, `${String(n++).padStart(4, "0")}.png`), Buffer.from(data, "base64"));
  };
  const products = await db.product.findMany({ where: { active: true }, orderBy: { id: "asc" }, take: 2 });

  await page.signInAs("ASSISTANT");
  await page.size(390, 760, true);
  await page.goto("/receipts/new");
  await frame(6);
  for (const p of products) {
    await page.click("#product-search");
    for (const ch of p.code) {
      await page.type(ch);
      await frame();
    }
    await sleep(300);
    await frame(4);
    await page.click('[role="listbox"] button');
    await sleep(300);
    await frame(5);
  }
  for (let i = 0; i < 3; i++) {
    await page.click('button[aria-label][class*="rounded-e-md"]');
    await sleep(200);
    await frame(2);
  }
  await page.eval("window.scrollTo(0, document.body.scrollHeight)");
  await sleep(300);
  await frame(12);

  // Two passes: build a palette from the clip, then use it (sharp, small GIF).
  const gif = path.join(OUT, "phone-new-receipt.gif");
  const r = spawnSync(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-framerate", "5", "-i", path.join(frames, "%04d.png"),
      "-vf", "scale=360:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none", gif],
    { stdio: "inherit" },
  );
  rmSync(frames, { recursive: true, force: true });
  if (r.status === 0) console.log("saved", path.relative(process.cwd(), gif));
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const profile = mkdtempSync(path.join(os.tmpdir(), "shots-profile-"));
  const browser = ATTACH ? null : spawn(findBrowser(), [
    "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    "--hide-scrollbars", "--no-first-run", "--ignore-certificate-errors", "--lang=ar", "about:blank",
  ], { stdio: "ignore" });
  const page = await Page.open();
  await page.send("Page.enable");
  await page.send("Network.enable");

  const receipts = await db.receipt.findMany({ orderBy: { id: "desc" } });
  const mismatch = receipts.find((r) => r.status === "MISMATCH");
  const corrected = receipts.find((r) => r.replacesId);
  const paid = receipts.find((r) => r.status !== "VOIDED" && r.status !== "CANCELLED") ?? receipts[0];

  type Shot = { file: string; path?: string; role?: Role; phone?: boolean; full?: boolean };
  const shots: Shot[] = [
    { file: "login", path: "/login" },
    { file: "phone-login", path: "/login", phone: true },
    { file: "phone-new-receipt", path: "/receipts/new", role: "ASSISTANT", phone: true },
    { file: "cashier-queue", path: "/queue/cashier", role: "CASHIER" },
    { file: "receipts-by-day", path: "/receipts", role: "CASHIER" },
    { file: "daily-summary", path: "/receipts/daily", role: "CASHIER", full: true },
    { file: "warehouse-queue", path: "/queue/warehouse", role: "WAREHOUSE" },
    { file: "loading-queue", path: "/queue/loading", role: "LOADING" },
    ...(paid ? [{ file: "printed-receipt", path: `/print/receipt/${paid.id}`, role: "CASHIER" as Role, full: true }] : []),
    ...(mismatch
      ? [
          { file: "mismatch-receipt", path: `/receipts/${mismatch.id}`, role: "MANAGER" as Role, full: true },
          { file: "corrected-receipt-form", path: `/receipts/${mismatch.id}/correct`, role: "MANAGER" as Role, full: true },
        ]
      : []),
    ...(corrected ? [{ file: "corrected-receipt", path: `/receipts/${corrected.id}`, role: "MANAGER" as Role, full: true }] : []),
    { file: "stock", path: "/stock", role: "MANAGER" },
    { file: "shortages", path: "/shortages", role: "MANAGER" },
    { file: "products", path: "/products", role: "MANAGER" },
    { file: "users", path: "/settings/users", role: "ADMIN" },
  ];

  try {
    // ONLY=stock,shortages retakes just those shots (and GIF=0 skips the clip).
    const only = process.env.ONLY?.split(",");
    for (const s of shots.filter((x) => !only || only.includes(x.file))) {
      if (s.role) await page.signInAs(s.role);
      else await page.send("Network.clearBrowserCookies");
      await page.size(s.phone ? 390 : 1280, s.phone ? 760 : 800, !!s.phone);
      await page.goto(s.path!);
      const file = path.join(OUT, `${s.file}.png`);
      await page.shot(file, s.full);
      console.log("saved", path.relative(process.cwd(), file));
    }
    if (process.env.GIF !== "0") await recordReceiptClip(page);
  } finally {
    page.close();
    browser?.kill();
    await db.$disconnect();
    await sleep(500);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
