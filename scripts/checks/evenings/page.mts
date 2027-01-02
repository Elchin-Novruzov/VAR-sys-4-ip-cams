// The page's own code (components/review-desk.tsx useCallReview, lib/scene-shelf.ts) against the court computer's (court_web/quick3d.py, through court.py beside this), in made-up time.
// Written by hand here, after components/replay-console.tsx: the clock of ten ticks a second, when the picture is held, when followNow is called, the keys. Where that differs from the page:
//  - one camera, no seeks that take time, no jumps over holes of both cameras, no calls of a game, no drawings; the 3D stands on the page 120 ms after it came (`drew`)
//  - React renders at once after every event (on the page: some ms later)
import { spawn, type ChildProcess } from "node:child_process";
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), SITE = path.resolve(HERE, "../../..");
const PYTHON = process.env.PYTHON ?? [path.join(SITE, "../padel_analytics/venv/Scripts/python.exe")].find((f) => existsSync(f)) ?? "python";
const realImmediate = setImmediate, realTimeout = setTimeout, realClear = clearTimeout;
const settle = () => new Promise<void>((r) => realImmediate(r));
export const BASE = 1_800_000_000; // (s: when everything begins)
const who = new AsyncLocalStorage<Page | null>();

// ── made-up time ──
type Ev = { at: number; n: number; f?: () => void; send?: Record<string, unknown>; page: Page | null; off?: boolean };
class Queue { a: Ev[] = []; n = 0;
  push(e: Omit<Ev, "n">) { const x = { ...e, n: ++this.n } as Ev; let i = this.a.length; while (i && (this.a[i - 1].at < x.at || (this.a[i - 1].at === x.at && this.a[i - 1].n < x.n))) i--; this.a.splice(i, 0, x); return x; }
  peek() { while (this.a.length && this.a.at(-1)!.off) this.a.pop(); return this.a.at(-1); }
  pop() { this.peek(); return this.a.pop(); } }
let V = 0, Q = new Queue();
const at = (ms: number, f: () => void, page = who.getStore() ?? null) => Q.push({ at: V + Math.max(0, ms || 0), f, page });
let ids = 1; const timers = new Map<number, Ev>();
const g = globalThis as any;
g.setTimeout = (f: () => void, ms: number) => { const id = ids++; timers.set(id, at(ms, () => { timers.delete(id); f(); })); return id; };
g.clearTimeout = (id: number) => { const e = timers.get(id); if (e) { e.off = true; timers.delete(id); } };
Object.defineProperty(performance, "now", { value: () => V + 5000, configurable: true });
Date.now = () => BASE * 1000 + V;
g.window = g; g.Image = class {}; g.localStorage = { getItem: () => null }; g.requestIdleCallback = () => 0; g.document = { hidden: false }; g.addEventListener = () => {}; g.removeEventListener = () => {};

// ── the court's computer ──
export class Court {
  p: ChildProcess; buf = ""; wait: ((s: string) => void)[] = []; next = Infinity; trips = 0;
  constructor() {
    this.p = spawn(PYTHON, ["-X", "utf8", "-B", path.join(HERE, "court.py")], { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
    this.p.stdout!.setEncoding("utf8").on("data", (d: string) => { this.buf += d; for (let i; (i = this.buf.indexOf("\n")) >= 0; ) { const s = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1); this.wait.shift()!(s); } });
    this.p.on("exit", (c) => { if (this.wait.length) { console.error("the court computer ended", c); process.exit(1); } });
  }
  async say(c: Record<string, unknown>) { this.trips++; const s = new Promise<string>((r) => this.wait.push(r)); this.p.stdin!.write(JSON.stringify(c) + "\n"); const d = JSON.parse(await s); this.next = (d.next - BASE) * 1000; return d; }
  end() { this.p.stdin!.end(); }
}
export const court = new Court();

// ── the line between them ──
type Asked = { t: number; page: string; how: "post" | "get"; at: number; soon?: string; next?: boolean; on?: boolean; after?: string; state?: string; about?: string };
let net = { lo: 15, hi: 90 }, rnd = Math.random, n = 0;
const open = new Map<number, { res: (r: unknown) => void; page: Page | null; row: Asked }>();
export let asked: Asked[] = [];
/** what an older court computer does not say */
let old = false, down: [number, number][] = [];
/** how long one certain question is on its way (ms), where a script says so */
let slower: ((q: Asked) => number | undefined) | undefined; export const setSlower = (f?: typeof slower) => { slower = f; };
g.fetch = (url: string, init: any) => new Promise((res, rej) => {
  if (url.startsWith("/court/static/")) return;                                 // (the 3D's own program, fetched at the tap: nothing is drawn in here)
  const s: AbortSignal = init.signal, page = who.getStore() ?? null;
  const no = () => rej(new DOMException("aborted", "AbortError"));
  if (s.aborted) return no();
  s.addEventListener("abort", no);
  if (url.includes("/3d/seen")) return at(30, () => res({ status: 200, json: async () => ({}) }));
  const i = ++n, late = net.lo + rnd() * (net.hi - net.lo);
  if (down.some(([a, b]) => V >= a && V < b)) return at(20, () => rej(new TypeError("failed to fetch")));
  const body = init.method === "POST" ? JSON.parse(init.body) : null, q = body ?? Object.fromEntries(new URL(url, "http://x").searchParams);
  const row: Asked = { t: V, page: page?.name ?? "?", how: body ? "post" : "get", at: Math.round((Number(q.at) - BASE) * 10) / 10, soon: q.soon, next: q.next, on: q.on, after: q.after };
  asked.push(row); const late2 = slower?.(row) ?? late;
  open.set(i, { res, page, row });
  Q.push({ at: V + late2, page: null, send: body ? { cmd: "post", i, body, page: page?.ip ?? "x" } : { cmd: "get", i, q } });
});
function heard(d: any) {
  for (const a of d.answers ?? []) {
    const o = open.get(a.i)!; open.delete(a.i);
    if (old) delete a.d.from;
    const sc = a.d.scene, r = (x?: number) => (x === undefined ? "-" : (x - BASE).toFixed(1));
    Q.push({ at: Math.max(V, (d.now - BASE) * 1000) + net.lo + rnd() * (net.hi - net.lo), page: o.page, f: () => {
      o.row.state = a.d.state ?? a.d.error; o.row.about = sc ? `at ${r(sc.at)} [${r(sc.t0)}, ${r(sc.t1)}] v${a.d.version}${a.d.more ? ` more, from ${r(a.d.from)} until ${r(a.d.until)}` : " whole"}` : a.d.state ?? a.d.error;
      if (tell) say(`${o.page?.name ?? "?"}  <- ${o.row.how} ${o.row.at}${o.row.after ? ` after ${o.row.after}` : ""}: ${o.row.state} ${o.row.about}`);
      o.res({ status: a.status, json: async () => a.d });
    } });
  }
}

// ── the page ──
const desk = await import(pathToFileURL(path.join(SITE, "components/review-desk.tsx")).href);
const react = await import("./stub/react.ts");
type Track = ReturnType<typeof desk.useCallReview>;
export let tell = false;
export const setTell = (v: boolean) => { tell = v; };
export const say = (s: string) => console.log(`${(V / 1000).toFixed(2).padStart(7)}  ${s}`);
const SOON_AFTER_MS = 350, FOLLOW_MS = 250, TOUCHED_MS = 120_000, EDGE_S = 0.5;
export type Row = { t: number; at: number; want: boolean; held: boolean; pane: boolean; is: string };
export class Page {
  host = react.host(); t!: Track; r!: { wall: number; drawWanted: boolean; pane: boolean; rate: number; court: string };
  want = false; rate = 1; pane = false; slug = "court3"; listed = 0; scrub: { was: boolean } | null = null; touched = V; hidden = false;
  lastWall: number; waits = false; running = false; last = V; ui: { wall: number; stands: boolean; waits: boolean }; deps?: unknown[]; timer?: number; on = true;
  mounted: unknown = null; mounting: unknown = null; rows: Row[] = [];
  constructor(public name: string, public wall: number, public ip: string, public mountMs = 120) { // (wall: ms after BASE)
    this.lastWall = wall; this.ui = { wall, stands: true, waits: false };
    who.run(this, () => { this.render(); const go = () => { if (!this.on) return; this.tick(); at(100, go); }; at(rnd() * 100, go); });
  }
  moment(wall: number) { return desk.momentOf(this.r.court, BASE * 1000 + wall, 0); }
  edge() { return V - 2500; }
  now() { return Math.min(this.edge(), this.running ? this.wall + (V - this.last) * this.rate : this.wall); }
  put(w: number) { this.wall = w; this.last = V; }
  render() {
    for (let k = 0; ; k++) {
      if (k > 40) throw Error("the page renders again and again");
      this.t = react.render(this.host, () => desk.useCallReview());
      this.r = { wall: this.ui.wall, drawWanted: this.pane, pane: this.pane, rate: this.rate, court: this.slug };
      const runs = !this.ui.stands, from = runs ? -Math.floor((BASE * 1000 + this.ui.wall) / FOLLOW_MS) : Math.round((BASE * 1000 + this.ui.wall) / 100), deps = [from, this.pane, this.rate, this.listed, this.slug];
      const rv = this.t.review;
      if (this.pane && rv && this.mounting !== rv) { this.mounting = rv; at(this.mountMs, () => { if (this.mounting === rv && this.pane) { this.mounted = rv; this.t.drew(rv); } }, this); }
      if (!this.pane) this.mounting = this.mounted = null;
      if (!this.deps || deps.some((d, i) => !Object.is(d, this.deps![i]))) {
        this.deps = deps; clearTimeout(this.timer);
        if (from < 0) this.followNow(); else this.timer = setTimeout(() => { this.followNow(); this.again(); }, SOON_AFTER_MS) as unknown as number;
      }
      if (!this.host.dirty) break;
    }
  }
  again() { if (this.host.dirty) this.render(); }
  followNow() {
    if (this.hidden || this.scrub) return;
    if (!this.r.drawWanted && V - this.touched > TOUCHED_MS) return;
    this.t.follow(this.moment(this.r.wall), { playing: this.want, rate: this.r.rate, wanted: this.r.drawWanted });
  }
  tick() {
    const w = this.now();
    this.put(w);
    if (!this.hidden) {
      this.waits = this.want && !this.scrub && !!(this.r.drawWanted && this.t.holds(this.moment(this.lastWall), this.r.rate, this.r.pane));
      this.running = this.want && !this.scrub && !this.waits;
    }
    this.lastWall = w;
    this.publish();
    this.rows.push({ t: V, at: w / 1000, want: this.want, held: this.waits, pane: this.pane, is: this.is() });
  }
  publish() { const ui = { wall: this.lastWall, stands: !this.want, waits: this.waits }, was = this.ui; this.ui = ui; if (was.wall !== ui.wall || was.stands !== ui.stands || was.waits !== ui.waits || this.host.dirty) this.render(); }
  /** what the place of the 3D shows (CourtModel, the staff's view) */
  is(): string {
    if (!this.pane) return "closed";
    const rv = this.t.review, said = this.t.said, mounted = !!rv && this.mounted === rv, waiting = said.making || (!!rv && !mounted);
    const t = rv ? Number(rv.call.key.split(":").at(-1)) + (BASE * 1000 + this.lastWall - rv.call.at) / 1000 : 0, side = !rv ? "" : t < rv.scene.t0 - EDGE_S ? "before" : t > rv.scene.t1 + EDGE_S ? "after" : "in";
    if (waiting) return `waits:${said.making ? said.step : 3}`;
    if (mounted && side === "in") return "shows";
    if (said.text) return said.text;
    return !rv ? "choose" : this.ui.stands ? side : "notHere";
  }
  // ── the keys ──
  act(f: () => void) { who.run(this, () => { this.touched = V; f(); this.render(); }); }
  seek(w: number, play?: boolean) { this.put(Math.min(w, this.edge())); this.lastWall = this.wall; if (play !== undefined) { this.want = play; if (!play) this.running = false; } this.ui = { ...this.ui, wall: this.wall }; }
  tap3d(anew = !this.pane) { this.act(() => { if (this.pane && !anew) { this.pane = false; this.t.clear(); return; } this.t.tapped(this.slug); const plays = this.want; if (!plays) this.pause(); this.pane = true; this.t.follow(this.moment(this.r.wall), { playing: plays, rate: this.rate, wanted: true, again: true }); }); }
  pause() { this.put(this.now()); this.want = false; this.running = false; }
  play() { this.put(this.now()); this.want = true; if (this.edge() - this.wall < 1500) this.seek(this.edge() - 3500); }
  toggle() { this.act(() => (this.want ? this.pause() : this.play())); }
  nudge(s: number) { this.act(() => this.seek(this.now() + s * 1000)); }
  step(k: number) { this.act(() => { this.pause(); this.seek(this.wall + k * 40, false); }); }
  speed(r: number) { this.act(() => { this.put(this.now()); this.rate = r; }); }
  drag(to: number, ms: number) { this.act(() => { this.put(this.now()); this.scrub = { was: this.want }; this.running = false; }); at(ms, () => this.act(() => { const s = this.scrub; if (!s) return; this.scrub = null; this.seek(to, s.was); this.listed++; }), this); }
  /** another court is another page (app/courts/[slug]: Next builds it anew): its questions end, its shelf is empty, its picture stands, the 3D is closed */
  go(slug: string) { who.run(this, () => { this.put(this.now()); clearTimeout(this.timer); for (const e of this.host.fx) e.end?.(); this.host = react.host(); this.deps = undefined; this.pane = this.want = this.running = this.waits = false; this.scrub = null; this.mounted = this.mounting = null; this.ui = { wall: this.wall, stands: true, waits: false }; this.slug = slug; }); this.act(() => {}); }
  away(ms: number) { who.run(this, () => { this.put(this.now()); this.hidden = true; this.running = false; at(ms, () => { this.hidden = false; this.put(this.wall); this.act(() => { this.listed++; }); }); }); }
  leave() { this.on = false; clearTimeout(this.timer); who.run(this, () => { for (const e of this.host.fx) e.end?.(); }); }
}

export type Setup = { seed?: number; p: Record<string, unknown>; net?: [number, number]; old?: boolean; down?: [number, number][]; random?: () => number };
/** everything from the beginning */
export async function begin(s: Setup) {
  V = 0; Q = new Queue(); timers.clear(); open.clear(); asked = []; n = 0; old = !!s.old; down = s.down ?? []; net = { lo: s.net?.[0] ?? 15, hi: s.net?.[1] ?? 90 }; rnd = s.random ?? Math.random;
  await court.say({ cmd: "new", now: BASE, p: { seed: s.seed ?? 1, zero: BASE, ...s.p } });
}
export const later = (ms: number, f: () => void) => Q.push({ at: ms, f, page: null });
export const tellCourt = (ms: number, c: Record<string, unknown>) => Q.push({ at: ms, send: c, page: null });
export async function until(end: number) {
  for (;;) {
    const e = Q.peek(), to = Math.min(e?.at ?? Infinity, end);
    if (court.next <= to) { const d = await court.say({ cmd: "run", until: BASE + to / 1000 }); heard(d); if (d.answers.length || court.next <= to) continue; }
    const x = Q.peek();
    if (!x || x.at > end) { V = end; return; }
    Q.pop(); V = Math.max(V, x.at);
    if (x.send) { if (tell && x.send.cmd === "post") { const q = x.send.body as any; say(`   the court computer hears ${x.send.page}: ${(q.at - BASE).toFixed(1)}${q.soon ? " soon" : ""}${q.next ? " next" : ""}`); } heard(await court.say({ ...x.send, now: BASE + V / 1000 })); }
    else { who.run(x.page, x.f!); await settle(); if (x.page?.on) who.run(x.page, () => x.page!.again()); }
  }
}
export const what = () => court.say({ cmd: "what", now: BASE + V / 1000 });
export const time = () => V;
