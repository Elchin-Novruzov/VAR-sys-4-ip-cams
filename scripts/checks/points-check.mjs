// The court PC's calls and points on the replay (2026-12-08): a made-up game of 10 points is sent as the court PC
// sends it (PUT /api/overlay/agent/marks/<court>/<run>, Bearer token) inside the recording's last minutes, then
// driven in the console: the points strip and its count, the marks on the bar, next / previous point (each
// replayed from 4 s before its contact, playing), "Contact" stops on the call's frame with its verdict in the strip
// and over the pictures, the keys N / P / C, no sideways scroll, no page errors. Screenshots in OUT.
// Needs: a dev site over recordings of the court (any age: the site reads the files) started with
// DRAWN_AGENT_TOKEN=<TOKEN>. COURT=court1, CAM=court1-north (a camera whose clock the check reads),
// TOKEN=marks-test, VIEW=1440x900 or DEVICE="iPad Mini".
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/");
const { chromium, devices } = require("playwright-core");
const BASE = process.env.BASE ?? "http://localhost:3000", OUT = process.env.OUT ?? ".";
const COURT = process.env.COURT ?? "court1", CAM = process.env.CAM ?? "court1-north";
const TOKEN = process.env.TOKEN ?? "marks-test";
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

// where the recording ends: the made-up game is its last six minutes but one
await page.goto(`${BASE}/courts/${COURT}?back=420`);
await page.waitForFunction((cam) => window.__replay?.[cam]?.video?.videoWidth > 0, CAM, { timeout: 60000 });
const until = await page.evaluate((cam) => { const r = window.__replay[cam].ranges(); return r[r.length - 1][1]; }, CAM);
const s0 = Math.round(until - 6 * 60_000);
const marks = [];
const scores = ["15-0", "15-15", "30-15", "30-30", "40-30", "GAME 1-0", "0-15", "15-15", "30-15", "40-15"];
for (let i = 0; i < 10; i++) {
  const t = s0 + i * 30_000;
  const team = i % 2 ? "B" : "A";
  const out = { type: "call", t: t + 9_000, cam: `${COURT}-det-local`, key: `${i % 2 + 1}:${i}`, side: (i % 2) + 1, call: "OUT",
    kind: i % 3 === 2 ? "double" : "wall", how: i % 2 ? "disagree" : "agree", by: `${COURT}-det-local`, corrected: i === 4 };
  marks.push({ type: "call", t: t + 4_000, cam: `${COURT}-det-local`, key: `${i % 2 + 1}:in${i}`, side: (i % 2) + 1, call: "IN",
    kind: "in", how: "single", by: null, corrected: false });
  marks.push(out);
  marks.push({ type: "point", t: out.t, cam: out.cam, n: i + 1, team, team_name: team === "A" ? "Reds" : "Blues",
    why: out.kind === "double" ? "double bounce" : "out", kind: out.kind, side: out.side, key: out.key, score: scores[i],
    ended: i === 5 ? "game" : null });
}
const put = await page.request.put(`${BASE}/api/overlay/agent/marks/${COURT}/check_points`, {
  headers: { Authorization: `Bearer ${TOKEN}` }, data: { run: "check_points", sides: { 1: "n", 2: "south" }, marks } });
ok(put.status() === 200, `the court PC's marks accepted (${put.status()} ${(await put.text()).slice(0, 80)})`);
const refused = await page.request.put(`${BASE}/api/overlay/agent/marks/${COURT}/check_points`, { headers: { Authorization: "Bearer nope" }, data: { marks } });
ok(refused.status() === 401, `a wrong token is refused (${refused.status()})`);

await page.reload();
await page.waitForFunction((cam) => window.__replay?.[cam]?.video?.videoWidth > 0, CAM, { timeout: 60000 });
await page.waitForSelector('[role="group"][aria-label="points"]', { timeout: 20000 });
const strip = page.locator('[role="group"][aria-label="points"]');
const wall = () => page.evaluate((cam) => window.__replay[cam].wallNow(), CAM);
const playing = () => page.evaluate((cam) => !window.__replay[cam].video.paused, CAM);
ok((await strip.textContent()).includes("/10"), `the points strip: "${(await strip.textContent()).replace(/\s+/g, " ").slice(0, 60)}"`);
ok((await page.locator(".bar-event.is-point").count()) === 10, `10 points on the bar (${await page.locator(".bar-event.is-point").count()})`);
ok((await page.locator(".bar-event.is-in, .bar-event.is-out").count()) === 20, `20 calls on the bar (${await page.locator(".bar-event.is-in, .bar-event.is-out").count()})`);

// next point from before the game: point 1, from 4 s before its contact, playing
await page.locator('button[aria-label="Pause"]').first().click().catch(() => {});
await page.locator('button[aria-label="next point"]').click();
await page.waitForTimeout(2500);
let w = await wall();
const p1 = s0 + 9_000 - 4_000;
ok(w !== null && w - p1 > 1500 && w - p1 < 4000, `next point: point 1 from 4 s before its contact (${((w - p1) / 1000).toFixed(2)} s in)`);
ok(await playing(), "... and it plays");
ok(/#1/.test(await strip.textContent()) || /OUT|IN/.test(await strip.textContent()), `the strip names it: "${(await strip.textContent()).replace(/\s+/g, " ").slice(0, 70)}"`);
// Contact: stop on point 1's OUT, its verdict docked in the strip (never over the video where the ball landed)
await page.locator('button[aria-label="go to the contact"]').click();
await page.waitForTimeout(1800);
w = await wall();
ok(Math.abs(w - (s0 + 9_000)) < 60, `Contact: on the call's frame (${(w - (s0 + 9_000)).toFixed(0)} ms off)`);
ok(!(await playing()), "... paused there");
const st = (await strip.textContent()).replace(/\s+/g, " ");
ok(/OUT/.test(st) && /glass first/.test(st), `the verdict in the strip: "${st.slice(0, 80)}"`);
const card = (await page.locator(".verdict-docked").textContent().catch(() => "")) ?? "";
ok(/OUT/.test(card) && /glass first · N/.test(card) && /both cameras agree/.test(card), `the verdict large in the strip while paused: "${card.replace(/\s+/g, " ").slice(0, 70)}"`);
ok((await page.locator(".verdict-card:visible").count()) === 0, "... and no card over the two pictures");
await page.screenshot({ path: `${OUT}/points_${W}_contact.png` });
// keys: N twice -> point 3; P -> back to point 2 (point 3 just begun: P goes to the one before)
await page.keyboard.press("n"); await page.waitForTimeout(600);
await page.keyboard.press("n"); await page.waitForTimeout(500);
w = await wall();
const p3 = s0 + 2 * 30_000 + 5_000;
ok(w - p3 >= 0 && w - p3 < 1400, `N, N: point 3 (${((w - p3) / 1000).toFixed(2)} s in)`);
await page.keyboard.press("p"); await page.waitForTimeout(1500);           // within 1.5 s of its start: the one before
w = await wall();
const p2 = s0 + 30_000 + 5_000;
ok(w - p2 > 0 && w - p2 < 3500, `P: point 2 (${((w - p2) / 1000).toFixed(2)} s in)`);
await page.keyboard.press("c"); await page.waitForTimeout(1500);
w = await wall();
ok(Math.abs(w - (s0 + 30_000 + 9_000)) < 60, `C: point 2's contact (${(w - (s0 + 39_000)).toFixed(0)} ms off)`);
const st2 = (await strip.textContent()).replace(/\s+/g, " ");
ok(/two bounces|glass first/.test(st2) && /SOUTH|south/i.test(st2), `its verdict and side: "${st2.slice(0, 90)}"`);
// the fixed call (point 5) says so
await page.keyboard.press("n"); await page.waitForTimeout(400);
await page.keyboard.press("n"); await page.waitForTimeout(400);
await page.keyboard.press("n"); await page.waitForTimeout(1200);
await page.keyboard.press("c"); await page.waitForTimeout(1500);
const card5 = (await page.locator(".verdict-docked").textContent().catch(() => "")) ?? "";
ok(/fixed by the players/.test(card5), `a call the players fixed says so: "${card5.replace(/\s+/g, " ").slice(0, 80)}"`);
await page.locator('button[aria-label="Play"]').first().click();
await page.waitForTimeout(600);
ok((await page.locator(".verdict-docked, .verdict-card").count()) === 0, "playing: the verdict goes");
await page.locator('button[aria-label="Pause"]').first().click();
await page.keyboard.press("c"); await page.waitForTimeout(1200);
const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok(over <= 0, `no sideways scroll (${over} px)`);
const small = await page.evaluate(() => [...document.querySelectorAll('[aria-label="points"] button')]
  .map((b) => b.getBoundingClientRect().height).filter((h) => h > 0 && h < 36));
ok(small.length === 0, `the strip's buttons are at least 36 px high${small.length ? ": " + small.join(", ") : ""}`);
await page.screenshot({ path: `${OUT}/points_${W}_fixed.png` });
ok(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
console.log(failed ? `${failed} FAILED` : "ALL OK");
process.exit(failed ? 1 : 0);
