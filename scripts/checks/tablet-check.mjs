// Tablets (2026-12-07: the referees use the site on tablets). On eight tablet profiles, either way up, with
// Drawings on and an incident marked (the tallest the replay console gets): every control on the replay
// and live pages at least 44 x 44 px, the replay console within the screen (no scrolling, both rows of the
// control deck visible), and screenshots of replay, replay full screen and live. Prints OK / FAIL per line.
// Run from a folder with playwright-core installed (README.md); BASE, OUT, TABLETS="iPad Mini,..." narrow it.
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/");
const { chromium, devices } = require("playwright-core");

const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = process.env.OUT ?? ".";
const TABLETS = (
  process.env.TABLETS ??
  "iPad Mini,iPad Mini landscape,iPad (gen 7),iPad (gen 7) landscape,iPad Pro 11,iPad Pro 11 landscape,Galaxy Tab S4,Galaxy Tab S4 landscape"
).split(",");

let failed = 0;
const ok = (c, what) => {
  console.log(`${c ? "OK  " : "FAIL"} ${what}`);
  if (!c) failed++;
};
const smallControls = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("button, select, a.btn")]
      .filter((b) => b.offsetParent !== null && !b.closest(".app-header"))
      .map((b) => {
        const r = b.getBoundingClientRect();
        return { t: (b.getAttribute("aria-label") || b.textContent || "").trim().slice(0, 20), w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter((x) => x.w < 44 || x.h < 44)
      .map((x) => `${x.t} ${x.w}x${x.h}`),
  );

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const name of TABLETS) {
    const { defaultBrowserType, ...opts } = devices[name];
    void defaultBrowserType;
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const f = `${OUT}/tab_${name.replace(/[ ()]/g, "_")}`;
    const size = `${opts.viewport.width}x${opts.viewport.height}`;
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', "dev@local");
    await page.fill('input[name="password"]', "dev");
    await Promise.all([page.waitForURL(/\/courts/), page.click('button[type="submit"]')]);
    await page.evaluate(() => {
      localStorage.setItem("var.overlays", JSON.stringify({ drawings: true, analytics: false }));
      localStorage.removeItem("var.marks.court1");
    });
    await page.goto(`${BASE}/courts/court1`);
    await page.waitForFunction(() => [...document.querySelectorAll("video")].some((v) => v.videoWidth > 0), null, { timeout: 60000 });
    await page.waitForTimeout(5000);
    await page.keyboard.press("m");
    await page.waitForTimeout(800);
    const small = await smallControls(page);
    ok(small.length === 0, `${name} ${size} replay: every control 44 px or more${small.length ? ": " + small.join(", ") : ""}`);
    const fit = await page.evaluate(() => {
      const c = document.querySelector(".console");
      const deck = document.querySelector(".control-deck").getBoundingClientRect();
      return { over: c.scrollHeight - c.clientHeight, bottom: Math.round(deck.bottom), vh: innerHeight, pics: Math.round(document.querySelector(".tiles").getBoundingClientRect().height) };
    });
    ok(fit.over <= 0 && fit.bottom <= fit.vh, `${name} ${size} replay fits the screen (deck bottom ${fit.bottom}/${fit.vh}, pictures ${fit.pics} px)`);
    await page.screenshot({ path: `${f}_replay.png` });
    await page.locator('button[aria-label$=" full screen"]').first().tap();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${f}_replay_full.png` });
    await page.goto(`${BASE}/courts/court1/live`);
    await page.waitForTimeout(5000);
    const smallLive = await smallControls(page);
    ok(smallLive.length === 0, `${name} ${size} live: every control 44 px or more${smallLive.length ? ": " + smallLive.join(", ") : ""}`);
    await page.screenshot({ path: `${f}_live.png` });
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `${failed} FAILED` : "ALL OK");
process.exit(failed ? 1 : 0);
