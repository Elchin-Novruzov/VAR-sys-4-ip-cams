// Random evenings at the replay: one or two people with their keys, holes, late cameras, slow computers, lost questions. Every number is always the same evening.
// stories.mts <from> <to> [1: tell everything of it]   (started by evenings-check.ts, which says what may not happen)
import { asked, BASE, begin, court, later, Page, say, setTell, tellCourt, time, until, what } from "./page.mts";
const [from, to, one] = process.argv.slice(2).map(Number);
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const QUIET = 60_000;
const bad: Record<string, string[]> = {}, flag = (k: string, s: string) => (bad[k] ??= []).push(s);
let sumPosts = 0, sumGets = 0, sumS = 0, most = { n: 0, seed: 0 }, mostGets = { n: 0, seed: 0 }, holds: [number, number][] = [], t0 = Number(process.hrtime.bigint() / 1_000_000n);
for (let seed = from; seed <= to; seed++) {
  const r = rng(seed * 7919 + 13), u = (a: number, b: number) => a + r() * (b - a), yes = (p: number) => r() < p, pick = <T,>(x: T[]) => x[Math.floor(r() * x.length)];
  const T = yes(0.35) ? -u(4, 45) : -u(90, 800), story: string[] = [];
  const say2 = (s: string) => { story.push(`${(time() / 1000).toFixed(2)} ${s}`); if (one) say("*** " + s); };
  // what the cameras have
  const holes = (k: number) => { let a = BASE - 5000; const out: number[][] = []; const hs = Array.from({ length: k }, () => { const at = T + u(-14, 26); return [at, at + (yes(0.6) ? u(0.5, 3) : u(3, 14))]; }).sort((x, y) => x[0] - y[0]); for (const [x, y] of hs) { if (BASE + x > a) out.push([a, BASE + x]); a = Math.max(a, BASE + y); } out.push([a, BASE + 1e5]); return out; };
  const both = yes(0.15), north = holes(pick([0, 1, 1, 2, 3])), have = { "court3-north": north, "court3-south": both ? north : holes(pick([0, 0, 0, 1])) };
  const late = yes(0.3) ? { "court3-north": u(0.5, 15) } : {}, speed = pick([0.7, 1, 1, 1.5, 2.5]), warm = yes(0.15) ? u(4, 16) : 0;
  const p: any = { have, late, knows_late: yes(0.7), speed, warm, room: !yes(0.25), race: yes(0.3), fail_s: u(0.2, 2), zero: BASE };
  if (yes(0.2)) p.read = [BASE + T - u(0, 25), BASE + T + u(3, 40)];
  const old = yes(0.06), down: [number, number][] = yes(0.1) ? [[u(1000, 15_000), 0]] : []; for (const d of down) d[1] = d[0] + u(500, 12_000);
  await begin({ seed, p, old, down, random: r, net: pick([[5, 30], [15, 90], [60, 400]]) as [number, number] });
  setTell(!!one);
  if (one) console.log(JSON.stringify({ T, have: Object.fromEntries(Object.entries(have).map(([k, v]) => [k, v.map(([a, b]) => [+(a - BASE).toFixed(2), +(b - BASE).toFixed(2)])])), late, speed, warm, room: p.room, race: p.race, read: p.read?.map((x: number) => +(x - BASE).toFixed(1)), old, down, knows: p.knows_late, fail: p.fail_s }));
  // what is made for others, or ahead
  if (yes(0.35)) { const a = T + u(-30, 15), b = a + u(6, 30), sig = yes(0.5); tellCourt(u(0, 12_000), { cmd: "prepare", court: "court3", a: BASE + a, b: BASE + b, ...(sig ? { signal: BASE + b } : {}) }); story.push(`a rally ${a.toFixed(1)} .. ${b.toFixed(1)}${sig ? " of an OUT" : ""}`); }
  if (yes(0.08)) { const s = -u(1, 12); tellCourt(u(1000, 15_000), { cmd: "set", skew: s }); story.push(`the court's clock goes back ${(-s).toFixed(1)} s`); }
  if (!p.room && yes(0.5)) tellCourt(u(2000, 25_000), { cmd: "set", room: true });
  // who is there
  const pages = [new Page("a", T * 1000, "a", pick([60, 120, 400]))];
  if (yes(0.35)) pages.push(new Page("b", (T + pick([0, u(-6, 6), u(-60, 60)])) * 1000, yes(0.25) ? "a" : "b"));
  let end = 0;
  for (const pg of pages) {
    let ms = u(50, 2500);
    if (yes(0.35)) later(u(0, 300), () => { say2(`${pg.name} plays`); pg.toggle(); });
    const acts = Math.floor(u(2, 11));
    later(ms, () => { say2(`${pg.name} taps 3D`); pg.tap3d(); });
    for (let k = 0; k < acts; k++) {
      ms += yes(0.5) ? u(80, 700) : u(700, 5000);
      const x = r();
      const [name, f]: [string, () => void] =
        x < 0.3 ? ((s) => [`nudge ${s}`, () => pg.nudge(s)] as [string, () => void])(pick([-1, -1, -1, 1, 1]))
        : x < 0.4 ? ((s) => [`jump ${s}`, () => pg.nudge(s)] as [string, () => void])(pick([-10, 10, -10]))
        : x < 0.46 ? ((s) => [`frames ${s}`, () => pg.step(s)] as [string, () => void])(pick([-5, -1, 1, 5]))
        : x < 0.66 ? ["play / pause", () => pg.toggle()]
        : x < 0.76 ? ["3D key", () => pg.tap3d()]
        : x < 0.81 ? ["try again", () => pg.pane && pg.tap3d(true)]
        : x < 0.92 ? ((d, rest) => [`drags to ${(T + d).toFixed(1)}`, () => pg.drag((T + d) * 1000, rest)] as [string, () => void])(u(-9, 9), u(100, 1500))
        : x < 0.95 ? ((s) => [`speed ${s}`, () => pg.speed(s)] as [string, () => void])(pick([0.5, 2, 1, 1]))
        : x < 0.975 ? ["other court", () => pg.go(pg.slug === "court3" ? "court4" : "court3")]
        : ((s) => [`looks away ${s.toFixed(0)}`, () => pg.away(s)] as [string, () => void])(u(300, 6000));
      later(ms, () => { say2(`${pg.name} ${name} (at ${(pg.now() / 1000).toFixed(1)})`); f(); });
    }
    end = Math.max(end, ms);
  }
  // (so that the end is looked at with the 3D open)
  for (const pg of pages) later(end + 1600, () => { if (pg.hidden) return; if (!pg.pane) { say2(`${pg.name} taps 3D`); pg.tap3d(); } });
  end += 1700;
  // (what the hook itself holds: slots in the order of its useRef, components/review-desk.tsx useCallReview)
  const ways: Record<string, number> = {}, twice = new Set<string>();
  for (let ms = 50; ms < end + QUIET; ms += 100) later(ms, () => { for (const pg of pages) {
    const shelf = pg.host.slots[6].current as any[], busy = shelf.filter((k) => k.ctrl);
    ways[pg.name] = Math.max(ways[pg.name] ?? 0, busy.length);
    if (busy.some((k) => k.ctrl.signal.aborted)) flag("taken for one on its way, and nobody asks for it", `${seed} ${pg.name} at ${(ms / 1000).toFixed(1)}`);
    for (const k of shelf) if (k.scene && shelf.some((x) => x !== k && x.scene?.at === k.scene.at && x.court === k.court)) twice.add(pg.name);
  } });
  try { await until(end + QUIET); } catch (e) { flag("broke", `${seed}: ${(e as Error).message}`); continue; }
  const posts = asked.filter((q) => q.how === "post"), gets = asked.filter((q) => q.how === "get");
  sumPosts += posts.length; sumGets += gets.length; sumS += (end + QUIET) / 1000;
  for (const pg of pages) {
    const mine = posts.filter((q) => q.page === pg.name), ask = (ms: number, list: typeof posts) => { let n = 0; for (let i = 0, j = 0; j < list.length; j++) { while (list[j].t - list[i].t > ms) i++; n = Math.max(n, j - i + 1); } return n; };
    const three = ask(3000, mine), g3 = ask(3000, gets.filter((q) => q.page === pg.name));
    if (three > most.n) most = { n: three, seed }; if (g3 > mostGets.n) mostGets = { n: g3, seed };
    if (ways[pg.name] > 3) flag("more than three questions open at once", `${seed} ${pg.name}: ${ways[pg.name]}`);
    if (twice.has(pg.name)) flag("one 3D twice on the page", `${seed} ${pg.name}`);
    if (three > 6) flag("many questions in 3 s", `${seed} ${pg.name}: ${three}`);
    const quiet = mine.filter((q) => q.t > end + 3000), last = pg.rows.at(-1)!, played = pg.rows.filter((x) => x.t > end);
    const stands = !last.want;
    if (stands && quiet.filter((q) => q.t > end + 20_000).length > 2) flag("a standing picture goes on asking", `${seed} ${pg.name}: ${quiet.length} after the end (${quiet.slice(-4).map((q) => `${(q.t / 1000).toFixed(1)}:${q.at}`).join(" ")})`);
    if (!stands && quiet.length > 8) flag("a playing picture asks often", `${seed} ${pg.name}: ${quiet.length} in ${QUIET / 1000} s`);
    // how long it was held, in one piece
    let run = 0, longest = 0, when = 0; for (const x of pg.rows) { run = x.held ? run + 0.1 : 0; if (run > longest) { longest = run; when = x.t; } }
    holds.push([longest, seed]);
    if (longest > 29) flag("held to the end of its patience", `${seed} ${pg.name}: ${longest.toFixed(1)} s until ${(when / 1000).toFixed(1)}`);
    // where it ends
    if (stands && last.pane) {
      const at = last.at, now = time() / 1000, can = pg.slug && Object.entries(have).some(([c, v]) => v.some(([a, b]) => { const e = Math.min(b - BASE, now - 1 - ((late as any)[c] ?? 0)), s = a - BASE; return s - 0.2 <= at && at <= e + 0.2 && Math.min(e, at + 2) - Math.max(s, at - 1) >= 1.3; }));
      let since = pg.rows.length - 1; while (since > 0 && pg.rows[since - 1].is === last.is) since--;
      if (last.is !== "shows") flag(can ? `stands for ever without its 3D: ${last.is}` : `(no camera has it: ${last.is})`, `${seed} ${pg.name}: at ${at.toFixed(1)}, since ${((pg.rows.at(-1)!.t - pg.rows[since].t) / 1000).toFixed(0)} s${old ? " (an older court computer)" : ""}`);
      let w = 0, lw = 0; for (const x of pg.rows) { w = x.is.startsWith("waits") && !x.want ? w + 0.1 : 0; lw = Math.max(lw, w); } if (lw > 25) flag("a standing picture waits long", `${seed} ${pg.name}: ${lw.toFixed(0)} s`);
    }
  }
  if (one) { console.log(`pages: ${pages.map((x) => `${x.name} is ${x.ip}`).join(", ")}`); console.log(story.join("\n")); for (const pg of pages) { let was = ""; console.log("--- " + pg.name); for (const x of pg.rows) { const s = `${x.want && !x.held ? "" : x.at.toFixed(1)} ${x.want ? "plays" : "stands"}${x.held ? " held" : ""} ${x.is}`; if (s !== was) console.log((x.t / 1000).toFixed(1).padStart(6), x.at.toFixed(1), s); was = s; } } const w = await what(); console.log(w.sent.map((s: any) => [(s[0] - BASE).toFixed(2), s[1], (s[2] - BASE).toFixed(1), (s[3] - BASE).toFixed(1), s[4], s[5].join()].join(" ")).join("\n")); console.log(JSON.stringify(w.jobs)); }
}
holds.sort((a, b) => b[0] - a[0]);
console.log(`${to - from + 1} stories, ${(sumS / 60).toFixed(0)} min of made-up time in ${((Number(process.hrtime.bigint() / 1_000_000n) - t0) / 1000).toFixed(1)} s: ${sumPosts} questions (${(sumPosts / sumS).toFixed(2)} a second), ${sumGets} times listened (${(sumGets / sumS).toFixed(2)}); most in 3 s: ${most.n} (story ${most.seed}), listened ${mostGets.n} (${mostGets.seed}); longest held ${holds.slice(0, 6).map(([s, k]) => `${s.toFixed(1)} s (${k})`).join(", ")}; trips ${court.trips}`);
for (const [k, v] of Object.entries(bad).sort((a, b) => b[1].length - a[1].length)) console.log(`\n${k}: ${v.length}\n  ${v.slice(0, 14).join("\n  ")}`);
console.log("RESULT " + JSON.stringify({ stories: to - from + 1, hours: sumS / 3600, a_second: sumPosts / sumS, most: most.n, bad }));
court.end();
