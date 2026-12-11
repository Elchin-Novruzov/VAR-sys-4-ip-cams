// The 2026-12-07 replay / live round, driven end to end: the courts page lists no empty camera; the replay's
// Drawings / Analytics / Drawn video buttons carry their names; with Drawings on away from the game the line
// under the strip says where the ball and the calls are drawn and "Go to" moves there (the line then goes and
// the canvases draw); on the club cameras only it offers the high-speed ones; Analytics alone on the
// high-speed cameras is explained; F maximizes, the next-camera button switches, Esc restores the grid; an
// incident survives a reload; on the live page the badge counts the cameras streaming, VAR narrows the grid,
// full screen shows one camera and leaving restores them.
// Needs: a dev site over recordings with high-speed cameras AND drawings within OVERLAY_KEEP_HOURS
// (older footage: set it, see README), and for the live part a scratch MediaMTX with two cameras publishing
// (README "Live tests"). VIEW=1440x900 (default) or 390x844. Screenshots in OUT.
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/");
const { chromium, devices } = require("playwright-core");
const BASE = "http://localhost:3000", OUT = process.env.OUT;
// DEVICE="iPad Mini" (a Playwright device: touch, its screen) instead of VIEW
// (Playwright's own browser choice dropped: these checks always drive the installed Chrome)
const DEV = process.env.DEVICE ? Object.fromEntries(Object.entries(devices[process.env.DEVICE]).filter(([k]) => k !== "defaultBrowserType")) : null;
const [W, H] = DEV ? [DEV.viewport.width, DEV.viewport.height] : (process.env.VIEW ?? "1440x900").split("x").map(Number);
let failed = 0;
const ok = (c, what) => { console.log(`${c ? "OK  " : "FAIL"} ${what}`); if (!c) failed++; };
const clockMs = (s) => { const m = /(\d+):(\d+):(\d+)\.(\d+)/.exec(s ?? ""); return m ? ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 + +m[4] * 10 : null; };
const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext(DEV ?? { viewport: { width: W, height: H }, hasTouch: W < 1000 });
const page = await ctx.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
await page.fill('input[name="email"]', "dev@local"); await page.fill('input[name="password"]', "dev");
await Promise.all([page.waitForURL(/\/courts/), page.click('button[type="submit"]')]);
await page.waitForTimeout(2500);
ok(!(await page.getByText("local1", { exact: true }).count()), "courts page: no empty 'local1' camera");
await page.screenshot({ path: `${OUT}/${W}_courts.png` });

// ---------------- replay
await page.evaluate(() => { localStorage.removeItem("var.overlays"); localStorage.removeItem("var.marks.court1"); });
await page.goto(`${BASE}/courts/court1`);
await page.waitForFunction(() => [...document.querySelectorAll("video")].some((v) => v.videoWidth > 0), null, { timeout: 60000 });
await page.waitForTimeout(12000); // overlay availability is asked right away, then every 10 s
const dBtn = page.locator('button[aria-label="Drawings"]');
ok((await dBtn.count()) === 1 && (await dBtn.getAttribute("aria-label")) === "Drawings", "Drawings button with its name");
ok((await page.locator('button[aria-label="Analytics"]').count()) === 1, "Analytics button with its name");
if (H > 500 && W >= 360) ok(/Drawings/.test(await dBtn.innerText()), "the name Drawings shows on the button");
// a phone on its side or 320 px wide: Drawn video (a desk task) steps aside by design
if (H > 500 && W >= 360) ok(await page.getByRole("button", { name: "Drawn video" }).isVisible(), "Drawn video button");
else ok(!(await page.getByRole("button", { name: "Drawn video" }).isVisible()), "Drawn video stepped aside on this small screen");
await dBtn.click();
await page.locator("body").click({ position: { x: 5, y: H - 5 } });
await page.keyboard.press("End"); // the newest moment: after the drawn stretch
await page.waitForTimeout(5000);
const note = page.locator('[role="status"]').filter({ hasText: /drawn|Drawings|wall/ });
const noteText = (await note.count()) ? await note.first().textContent() : "";
console.log("note:", noteText);
ok(/The ball and the calls are drawn/.test(noteText ?? ""), "away from the game: the note says where the drawings are");
await page.screenshot({ path: `${OUT}/${W}_replay_note.png` });
const go = note.locator("button", { hasText: /^Go to/ });
const goLabel = await go.textContent();
await go.click();
await page.waitForTimeout(6000);
const clock = await page.locator("[data-clock]").textContent();
console.log("after", goLabel, "clock", clock);
ok(Math.abs(clockMs(clock) - clockMs(goLabel.replace("Go to ", "") + ".00")) < 15000, "Go to moved the replay to the drawings");
ok(!(await page.locator('[role="status"]').filter({ hasText: /The ball and the calls are drawn/ }).count()), "in the drawings: the note is gone");
await page.waitForTimeout(4000);
await page.screenshot({ path: `${OUT}/${W}_replay_drawings_game.png` });
const ts = await page.locator('canvas[data-overlay="scene"]').evaluateAll((cs) => cs.map((c) => c.dataset.t ?? null));
ok(ts.some((t) => t !== null), `drawings canvases drawing (${ts.filter((t) => t).length} of ${ts.length})`);

// focus on the club cameras: the note offers the high-speed ones
await page.getByRole("button", { name: "VAR", exact: true }).click();
await page.waitForTimeout(1200);
const n2 = page.locator('[role="status"]').filter({ hasText: /high-speed cameras/ });
ok((await n2.count()) === 1, "club cameras only: the note says the drawings are on the high-speed cameras");
await page.screenshot({ path: `${OUT}/${W}_replay_note_focus.png` });
await n2.locator("button").first().click();
await page.waitForTimeout(1500);
ok((await page.getByRole("button", { name: "Detector", exact: true }).getAttribute("aria-pressed")) === "true", "Show the high-speed cameras: focus moved");

// analytics alone on the high-speed cameras
await dBtn.click();
await page.locator('button[aria-label="Analytics"]').click();
await page.waitForTimeout(1200);
const n3 = page.locator('[role="status"]').filter({ hasText: /Analytics shows the last call/ });
ok((await n3.count()) === 1, "Analytics alone on the high-speed cameras: the note explains it");
await page.screenshot({ path: `${OUT}/${W}_replay_note_analytics.png` });
await page.locator('button[aria-label="Analytics"]').click();
await page.getByRole("button", { name: /^All$|^Both$/ }).first().click();
await page.waitForTimeout(1500);

// full screen with F, the next camera, Esc
const vis = () => page.evaluate(() => [...document.querySelectorAll(".tiles > div")].filter((d) => d.offsetParent !== null).length);
const before = await vis();
await page.locator("body").click({ position: { x: 5, y: H - 5 } });
await page.keyboard.press("f");
await page.waitForTimeout(1200);
ok((await vis()) === 1, `F: one camera full screen (was ${before})`);
const lab = async () => (await page.locator(".tiles .tile-label").filter({ visible: true }).first().textContent())?.trim();
const l1 = await lab();
await page.locator('button[aria-label="next camera"]').filter({ visible: true }).click();
await page.waitForTimeout(1500);
const l2 = await lab();
ok(l1 !== l2, `next camera in full screen: "${l1}" -> "${l2}"`);
await page.screenshot({ path: `${OUT}/${W}_replay_full_next.png` });
await page.keyboard.press("Escape");
await page.waitForTimeout(1200);
ok((await vis()) === before, `Esc: back to ${before} cameras`);

// marks survive a reload
await page.keyboard.press("m");
await page.waitForTimeout(500);
await page.reload();
await page.waitForFunction(() => [...document.querySelectorAll("video")].some((v) => v.videoWidth > 0), null, { timeout: 60000 });
await page.waitForTimeout(2500);
ok((await page.locator('button[aria-label="next incident"]').count()) === 1, "a marked incident is still there after a reload");
await page.screenshot({ path: `${OUT}/${W}_replay_after_reload.png` });

// ---------------- live
await page.goto(`${BASE}/courts/court1/live`);
await page.waitForTimeout(9000);
const pill = await page.locator(".pill").filter({ hasText: /Live|No signal/ }).first().textContent();
console.log("live pill:", pill);
ok(/Live · \d\/\d|^Live$/.test(pill.trim()), "live pill counts the cameras streaming");
await page.screenshot({ path: `${OUT}/${W}_live.png` });
await page.getByRole("button", { name: "VAR", exact: true }).click();
await page.waitForTimeout(3000);
// Every camera keeps its tile (and its player) on the live page since 2026-12-10; the ones not on screen are
// hidden. Count the ones shown, as `vis` does on the replay page.
const liveTiles = () => page.evaluate(() => [...document.querySelectorAll(".tiles > div")].filter((d) => d.offsetParent !== null).length);
const onVar = await liveTiles();
console.log("live tiles on VAR:", onVar);
await page.getByRole("button", { name: /^All$|^Both$/ }).first().click();
await page.waitForTimeout(3000);
const all = await liveTiles();
// the VAR button is there only with high-speed cameras too, so it shows fewer
ok(onVar > 0 && onVar < all, `live VAR: the club cameras only (${onVar} of ${all})`);
await page.locator('button[aria-label$=" full screen"]').first().click();
await page.waitForTimeout(3000);
ok((await liveTiles()) === 1, `live full screen: one camera (of ${all})`);
await page.screenshot({ path: `${OUT}/${W}_live_full.png` });
await page.locator('button[aria-label="next camera"]').click();
await page.waitForTimeout(3000);
await page.screenshot({ path: `${OUT}/${W}_live_full_next.png` });
await page.locator('button[aria-label="leave full screen"]').click();
await page.waitForTimeout(1500);
ok((await liveTiles()) === all, "live: leaving full screen brings the cameras back");
ok(errors.length === 0, `no page errors ${errors.join(" | ").slice(0, 300)}`);
await browser.close();
console.log(failed ? `${failed} FAILED` : "ALL OK");
