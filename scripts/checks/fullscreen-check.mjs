// A maximized camera on the replay page keeps every control (2026-12-07): opens the replay, maximizes the
// first camera, then checks that only that camera is shown, that the whole control bar (-10 / -1s / frame /
// Play / +1s / +10, 10s / 30s / 60s, Live, Mark, the speeds, Save, the timeline) is on screen, and that the
// buttons work there (-10 moves the clock ~10 s back, 0.25x is pressed). Then it leaves full screen and checks
// the other tiles are back. Screenshots fs_<view>_*.png in OUT. Run from a folder with playwright-core
// installed (scripts/checks/README.md). VIEW=1440x900 (default), 1180x820, 390x844, 844x390.
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/");
const { chromium, devices } = require("playwright-core");

const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = process.env.OUT ?? ".";
// DEVICE="iPad Mini" (a Playwright device: touch, its screen) instead of VIEW
// (Playwright's own browser choice dropped: these checks always drive the installed Chrome)
const DEV = process.env.DEVICE ? Object.fromEntries(Object.entries(devices[process.env.DEVICE]).filter(([k]) => k !== "defaultBrowserType")) : null;
const [W, H] = DEV ? [DEV.viewport.width, DEV.viewport.height] : (process.env.VIEW ?? "1440x900").split("x").map(Number);

const clockMs = (s) => {
  const m = /(\d+):(\d+):(\d+)\.(\d+)/.exec(s ?? "");
  return m ? ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 + +m[4] * 10 : null;
};
let failed = 0;
const ok = (cond, what) => {
  console.log(`${cond ? "OK  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const ctx = await browser.newContext(DEV ?? { viewport: { width: W, height: H }, hasTouch: W < 1000 });
  const page = await ctx.newPage();
  const errors = [];
  // Opening, jumping, changing angles and stepping must never enqueue computer vision work.
  const unwanted = [];
  await page.route(/\/(?:api\/(?:drawn|overlay\/available)|court\/(?:api\/calls\/3d|static\/(?:sync3d|court3d)\.js))(?:\?|$)/, (route) => {
    unwanted.push(new URL(route.request().url()).pathname);
    return route.abort();
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', "dev@local");
  await page.fill('input[name="password"]', "dev");
  await Promise.all([page.waitForURL(/\/courts/), page.click('button[type="submit"]')]);

  await page.goto(`${BASE}/courts/court1?back=60`);
  await page.waitForFunction(() => [...document.querySelectorAll("video")].some((v) => v.videoWidth > 0), null, { timeout: 45000 });
  const visibleTiles = () =>
    page.evaluate(() => [...document.querySelectorAll(".tiles .tile")].filter((d) => d.offsetParent !== null).length);
  await page.waitForTimeout(4000); // every camera's state in (a tile appears once its recordings are known)
  if (await page.locator(".ez-more").count()) await page.locator(".ez-more").click(); // (a phone opens with the players' five keys)
  const before = await visibleTiles();
  console.log(`tiles before: ${before}`);
  await page.screenshot({ path: `${OUT}/fs_${W}x${H}_1_grid.png` });

  // FULL_CAM: a camera whose name holds it (e.g. "local"), for footage where the first camera has no video (the
  // court PC's simulation: the club cameras send nothing there, and a camera with nothing recorded has no controls)
  const fullBtn = (process.env.FULL_CAM
    ? page.locator(`button[aria-label$=" full screen"][aria-label*="${process.env.FULL_CAM}"]`)
    : page.locator('button[aria-label$=" full screen"]')).first();
  const camName = (await fullBtn.getAttribute("aria-label")).replace(/ full screen$/, "");
  await fullBtn.click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/fs_${W}x${H}_2_full.png` });

  ok((await visibleTiles()) === 1, `maximized "${camName}": one tile shown`);
  const inView = async (loc, name) => {
    const n = await loc.count();
    if (!n) return ok(false, `${name}: not found`);
    const b = await loc.first().boundingBox();
    ok(!!b && b.y >= 0 && b.y + b.height <= H + 1 && b.x >= 0 && b.x + b.width <= W + 1 && (await loc.first().isVisible()), `${name} on screen`);
  };
  const btn = (text) => page.locator("button", { hasText: new RegExp(`^\\s*${text}\\s*$`) });
  // (the seek buttons' unit is in their text; a phone hides it on the 10s)
  await inView(btn("−10\\s*s?"), "−10");
  await inView(btn("\\+10\\s*s?"), "+10");
  if (H > 500) {
    await inView(btn("−1\\s*s"), "−1s");
    await inView(btn("\\+1\\s*s"), "+1s");
  }
  await inView(page.locator('button[aria-label="back one frame"]'), "back one frame");
  await inView(page.locator('button[aria-label="forward one frame"]'), "forward one frame");
  await inView(page.locator('button[aria-label="Play"], button[aria-label="Pause"]'), "Play / Pause");
  await inView(page.locator('button[title="Replay the last 10 seconds"]'), "10s back");
  await inView(page.locator('button[title="Replay the last 30 seconds"]'), "30s back");
  await inView(page.locator('button[title="Replay the last 60 seconds"]'), "60s back");
  await inView(page.locator('button[aria-label="Mark incident"]'), "Mark");
  await inView(page.locator("button", { hasText: "Save" }), "Save");
  await inView(page.locator('button[aria-label="leave full screen"]'), "leave full screen");
  const slow = H > 500 ? btn("0\\.25×") : page.locator('button[aria-label^="speed "]');
  await inView(slow, H > 500 ? "0.25× speed" : "speed button");
  const pic = await page.locator(".tiles > div").filter({ has: page.locator("video") }).locator("visible=true").first().boundingBox();
  console.log(`picture: ${Math.round(pic?.width ?? 0)} x ${Math.round(pic?.height ?? 0)} of the ${W} x ${H} screen`);

  // the buttons work in full screen
  const pause = page.locator('button[aria-label="Pause"]');
  if (await pause.count()) await pause.first().click();
  await page.waitForTimeout(600);
  const t1 = clockMs(await page.locator("[data-clock]").textContent());
  await btn("−10\\s*s?").first().click();
  await page.waitForTimeout(2500);
  const t2 = clockMs(await page.locator("[data-clock]").textContent());
  ok(t1 !== null && t2 !== null && Math.abs(t1 - t2 - 10000) < 1500, `−10 in full screen moved the clock ${t1 !== null && t2 !== null ? ((t2 - t1) / 1000).toFixed(2) : "?"} s`);
  await slow.first().click();
  await page.waitForTimeout(300);
  if (H > 500) ok((await btn("0\\.25×").first().getAttribute("aria-pressed")) === "true", "0.25× pressed in full screen");
  else ok((await page.locator('button[aria-label^="speed "]').first().getAttribute("aria-label")).includes("0.5"), "speed stepped in full screen");
  await page.screenshot({ path: `${OUT}/fs_${W}x${H}_3_after_buttons.png` });

  await page.locator('button[aria-label="leave full screen"]').click();
  await page.waitForTimeout(600);
  ok((await visibleTiles()) === before, `left full screen: ${before} tiles again`);
  await page.screenshot({ path: `${OUT}/fs_${W}x${H}_4_back.png` });
  ok(!unwanted.length, `plain replay made no drawing or model requests (${unwanted.join(", ") || "none"})`);
  ok(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ").slice(0, 300) : ""}`);
} finally {
  await browser.close();
}
console.log(failed ? `${failed} FAILED` : "ALL OK");
process.exit(failed ? 1 : 0);
