// The 120 fps view of a maximized detector camera (2026-12-07), driven end to end: maximize the detector
// camera, pause -> the pill turns to "<n> fps" and a sharp 1280x800 picture shows over the camera's; 12 frame
// steps move the clock 100 ms (1/120 s each) and the sharp picture with it; the pill turns it off and on;
// 0.25x plays it on the console's clock. Screenshots of the same moment with and without it in OUT.
// Needs: a dev site whose court has a detector camera recorded in the last hours AND a court PC agent answering
// its 120 fps requests (padel_analytics court_web/drawn_agent.py pointed at this site: COMMIT_LOG 2026-12-07).
// CAM=court1-det-local (default), VIEW=1440x900 or DEVICE="iPad Mini", BACK=10 (seconds back from the newest).
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/");
const { chromium, devices } = require("playwright-core");
const BASE = process.env.BASE ?? "http://localhost:3000", OUT = process.env.OUT ?? ".";
const CAM = process.env.CAM ?? "court1-det-local";
const DEV = process.env.DEVICE ? Object.fromEntries(Object.entries(devices[process.env.DEVICE]).filter(([k]) => k !== "defaultBrowserType")) : null;
const [W, H] = DEV ? [DEV.viewport.width, DEV.viewport.height] : (process.env.VIEW ?? "1440x900").split("x").map(Number);
let failed = 0;
const ok = (c, what) => { console.log(`${c ? "OK  " : "FAIL"} ${what}`); if (!c) failed++; };
const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext(DEV ?? { viewport: { width: W, height: H } });
const page = await ctx.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
await page.fill('input[name="email"]', "dev@local"); await page.fill('input[name="password"]', "dev");
await Promise.all([page.waitForURL(/\/courts/), page.click('button[type="submit"]')]);
await page.evaluate(() => localStorage.removeItem("var.hifps"));
await page.goto(`${BASE}/courts/court1?back=${process.env.BACK ?? 10}`);
await page.waitForFunction((cam) => window.__replay?.[cam]?.video?.videoWidth > 0, CAM, { timeout: 60000 });
// maximize the detector camera (its tile's full-screen button, whatever the camera is called), then pause
const label = await page.evaluate((cam) => {
  const b = window.__replay[cam].video.closest(".tile")?.querySelector('button[aria-label$=" full screen"]');
  return b?.getAttribute("aria-label") ?? null;
}, CAM);
const full = page.locator(`button[aria-label="${label}"]`);
ok(!!label && (await full.count()) === 1, `the detector camera's full-screen button ("${label}")`);
await full.click();
await page.waitForTimeout(1500);
await page.locator('button[aria-label="Pause"], button:has-text("Pause")').first().click().catch(() => {});
await page.waitForTimeout(500);
const pill = page.locator('button[aria-label^="120 fps view"]');
ok((await pill.count()) === 1, "the 120 fps pill on the maximized detector camera");
const t0 = Date.now();
await page.waitForFunction(() => /^\d+ fps$/.test(document.querySelector('button[aria-label^="120 fps view"]')?.textContent?.trim() ?? ""), null, { timeout: 60000 }).catch(() => {});
const pillText = (await pill.textContent())?.trim();
ok(/^\d+ fps$/.test(pillText ?? ""), `the pill says "${pillText}" after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const state = () => page.evaluate((cam) => {
  const p = window.__replay[cam];
  // the sharp picture: a video in the SAME tile as the camera's own, shown (other tiles are hidden by display)
  const sharp = [...p.video.closest(".tile").querySelectorAll("video")].find((v) => v !== p.video && getComputedStyle(v).visibility === "visible");
  return { wall: p.wallNow(), hifps: p.hifpsWall, sharp: sharp ? { t: sharp.currentTime, w: sharp.videoWidth, h: sharp.videoHeight, d: sharp.duration, ready: sharp.readyState } : null };
}, CAM);
await page.waitForTimeout(800);
const a = await state();
ok(!!a.sharp && a.sharp.w === 1280 && a.sharp.h === 800, `a sharp picture shows: ${a.sharp ? `${a.sharp.w}x${a.sharp.h}, ${a.sharp.d?.toFixed(2)} s piece` : "none"}`);
ok(a.hifps !== null && Math.abs(a.hifps - a.wall) < 10, `its frame is the console's moment (${a.hifps !== null ? (a.hifps - a.wall).toFixed(1) : "?"} ms apart)`);
await page.screenshot({ path: `${OUT}/hifps_${W}_on.png` });
for (let i = 0; i < 12; i++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(120); }
await page.waitForTimeout(600);
const b = await state();
ok(Math.abs(b.wall - a.wall - 100) < 9, `12 frame steps: the clock moved ${(b.wall - a.wall).toFixed(1)} ms (100 = 12 x 1/120 s)`);
ok(!!b.sharp && !!a.sharp && Math.abs((b.sharp.t - a.sharp.t) - 0.1) < 0.012 || (!!b.sharp && b.sharp.t < 0.15),
  `... and the sharp picture ${b.sharp && a.sharp ? ((b.sharp.t - a.sharp.t) * 1000).toFixed(1) : "?"} ms (or the next piece)`);
await pill.click();
await page.waitForTimeout(800);
const c = await state();
ok(!c.sharp && c.hifps === null && (await pill.textContent())?.trim() === "120 fps off", "the pill turns it off: the plain picture");
await page.screenshot({ path: `${OUT}/hifps_${W}_off.png` });
await pill.click();
await page.waitForFunction(() => /^\d+ fps$/.test(document.querySelector('button[aria-label^="120 fps view"]')?.textContent?.trim() ?? ""), null, { timeout: 30000 }).catch(() => {});
ok(/^\d+ fps$/.test((await pill.textContent())?.trim() ?? ""), "and on again");
// slow play on the console's clock
await page.locator('button:has-text("0.25×")').first().click();
await page.locator('button:has-text("Play")').first().click();
const p0 = await state();
await page.waitForTimeout(4000);
const p1 = await state();
ok(p1.sharp !== null && p1.hifps !== null && Math.abs(p1.hifps - p1.wall) < 60, `0.25x: the sharp picture keeps up (${p1.hifps !== null ? (p1.hifps - p1.wall).toFixed(0) : "?"} ms from the console's moment)`);
ok(p1.wall - p0.wall > 700 && p1.wall - p0.wall < 1300, `0.25x: 4 s moved the clock ${(p1.wall - p0.wall).toFixed(0)} ms`);
await page.screenshot({ path: `${OUT}/hifps_${W}_play.png` });
ok(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
console.log(failed ? `${failed} FAILED` : "ALL OK");
process.exit(failed ? 1 : 0);
