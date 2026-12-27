import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rm, statfs } from "node:fs/promises";
import path from "node:path";
import { writeAtomic, writeSafely } from "./atomic";
import { clipsDir } from "./clip-files";
import { getCourt } from "./courts";
import { forgetReel, keepFilm, keptReel, partOf, pictureOf, recordedReel, type Part, type Reel } from "./game-film";
import { AFTER_MS, allPoints, BEFORE_MS, PART_MAX_MS, PART_MIN_MS, type GamePoint, type GameVideos, type Span } from "./game-moments";
import { FIRST_READ_MS, knownOffsets } from "./offsets";
import { ffmpegBin } from "./thumbs";

/**
 * THE VIDEOS OF A GAME, for the people who played it (2026-12-26, the founder: "when the game finishes it asks the
 * player if they want to get the clips; scan and download"). When they say yes on the court's screen, the court PC
 * (padel_analytics court_web/game_videos.py) tells this site the game: from when to when, the points, the score. From
 * then on the page /game/<token> has every point as a video, and any part they choose; the token is the only key to it.
 *
 * The recordings are deleted after about four hours, so the pictures of that one game are copied out of them, camera by
 * camera (lib/game-film.ts), and stay GAME_KEEP_DAYS days. Until a camera's copy is there the videos come from the
 * recordings themselves: the page works from the first second.
 *
 * CLIPS_DIR/_games/<token>/ holds game.json, <camera>.film + <camera>.film.json, and the stills people looked at.
 */
const DAY_MS = 86_400_000;
const setting = (name: string, usual: number) => (Number(process.env[name]) > 0 ? Number(process.env[name]) : usual);
const keepDays = () => setting("GAME_KEEP_DAYS", 7);
/** All kept games together; beyond it the oldest go before their day (the page says "at the latest"). */
const keepBytes = () => setting("GAME_KEEP_GB", 40) * 1e9;
/** The disk keeps this much free: the recordings of the games being played need it more. */
const FREE_BYTES = setting("GAME_LEAVE_GB", 15) * 1e9;
/** A game is copied when its last seconds are recorded. */
const SETTLE_MS = 15_000;
const GAME_MAX_MS = 6 * 3600_000;
const POINTS_MAX = 1500;

export const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;

type Camera = {
  path: string;
  label: string;
  /** The court's clock minus this camera's own (Align), ms. */
  own: number;
  state: "waiting" | "kept" | "none";
  bytes: number;
  tries?: number;
};
export type KeptGame = {
  v: 1;
  token: string;
  court: string;
  run: string;
  made: number;
  until: number;
  start: number;
  end: number;
  names: { A: string; B: string };
  sets: [number, number][];
  points: GamePoint[];
  cameras: Camera[];
};

const root = () => path.join(clipsDir(), "_games");
const folder = (token: string) => path.join(root(), token);
const filmFile = (g: KeptGame, camera: string) => path.join(folder(g.token), `${camera}.film`);
const save = (g: KeptGame) => writeSafely(path.join(folder(g.token), "game.json"), JSON.stringify(g));

export async function gameByToken(token: string): Promise<KeptGame | null> {
  if (!TOKEN_RE.test(token)) return null;
  try {
    const g = JSON.parse(await readFile(path.join(folder(token), "game.json"), "utf8")) as KeptGame;
    return g.token === token && g.until > Date.now() ? g : null;
  } catch {
    return null;
  }
}

async function everyGame(): Promise<KeptGame[]> {
  const names = (await readdir(root()).catch(() => [] as string[])).filter((n) => TOKEN_RE.test(n));
  return (await Promise.all(names.map(gameByToken))).filter((g) => g !== null);
}

export async function gameOf(court: string, run: string): Promise<KeptGame | null> {
  return (await everyGame()).find((g) => g.court === court && g.run === run) ?? null;
}

/** Taken off the disk, now. (Only ever a folder of this list, named by its token.) */
export async function dropGame(g: { token: string; cameras?: Camera[] }): Promise<void> {
  if (!TOKEN_RE.test(g.token)) return;
  for (const c of g.cameras ?? []) forgetReel(path.join(folder(g.token), `${c.path}.film`));
  await rm(folder(g.token), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

// ---------------------------------------------------------------- what the court PC says

class Bad extends Error {}
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const time = (v: unknown, where: string): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 1e12 || v > 1e14) throw new Bad(`${where}: not a time in ms`);
  return Math.round(v);
};
const word = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\p{Cc}/gu, " ").trim().slice(0, max) : "");
const count = (v: unknown, where: string) => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 999) throw new Bad(`${where}: not a number`);
  return v;
};

function read(body: unknown, skewOf: (now: number) => number): Pick<KeptGame, "start" | "end" | "names" | "sets" | "points"> {
  if (!isObj(body)) throw new Bad("not an object");
  // its clock and ours need not agree: a point is ten seconds long
  const skew = skewOf(time(body.now, "now"));
  const start = time(body.start, "start") + skew;
  const end = time(body.end, "end") + skew;
  if (end - start < PART_MIN_MS || end - start > GAME_MAX_MS) throw new Bad("end: no game is that long");
  const names = isObj(body.names) ? body.names : {};
  const list = Array.isArray(body.points) ? body.points : [];
  if (list.length > POINTS_MAX) throw new Bad(`points: more than ${POINTS_MAX}`);
  const points = list.map((p: unknown, i): GamePoint => {
    if (!isObj(p)) throw new Bad(`points[${i}]`);
    return {
      t: time(p.t, `points[${i}].t`) + skew,
      team: p.team === "B" ? "B" : "A",
      set: count(p.set, `points[${i}].set`),
      game: count(p.game, `points[${i}].game`),
      score: word(p.score, 16),
      ended: p.ended === "game" || p.ended === "set" || p.ended === "match" ? p.ended : null,
      ...(p.tap === true ? { tap: true as const } : null),
    };
  });
  return {
    start,
    end,
    names: { A: word(names.A, 40), B: word(names.B, 40) },
    sets: (Array.isArray(body.sets) ? body.sets.slice(0, 9) : []).map((s: unknown, i) => {
      if (!Array.isArray(s)) throw new Bad(`sets[${i}]`);
      return [count(s[0], `sets[${i}]`), count(s[1], `sets[${i}]`)];
    }),
    points: points.filter((p) => p.t > start - AFTER_MS && p.t < end + AFTER_MS).sort((a, b) => a.t - b.t),
  };
}

/** The players want the videos of this game. Said again, it is the same page (and the newer score). */
export async function keepGame(court: string, run: string, body: unknown): Promise<{ game: KeptGame } | { status: number; error: string }> {
  let said: ReturnType<typeof read>;
  try {
    said = read(body, (now) => Date.now() - now);
  } catch (e) {
    if (e instanceof Bad) return { status: 400, error: e.message };
    throw e;
  }
  const config = await getCourt(court);
  if (!config) return { status: 404, error: "unknown court" };
  const before = await gameOf(court, run);
  if (before) {
    // (its span stays: a camera may be copied already)
    const game = { ...before, names: said.names, sets: said.sets, points: said.points };
    await save(game);
    void tend();
    return { game };
  }
  // the security cameras; the line cameras see one wall each, and count only where there is nothing else
  const offsets = (await knownOffsets(FIRST_READ_MS)) ?? {};
  const seen: Camera[] = [];
  for (const group of ["var", "detector"]) {
    if (seen.length) break;
    for (const c of config.cameras) {
      if ((c.group === "detector") !== (group === "detector")) continue;
      const own = offsets[c.path] ?? 0;
      if (partOf(await recordedReel(c.path), [[said.start - own, said.end - own]])) seen.push({ path: c.path, label: c.label, own, state: "waiting", bytes: 0 });
    }
  }
  if (!seen.length) return { status: 409, error: "nothing recorded" };
  const now = Date.now();
  const game: KeptGame = { v: 1, token: randomBytes(16).toString("base64url"), court, run, made: now, until: now + keepDays() * DAY_MS, ...said, cameras: seen };
  await mkdir(folder(game.token), { recursive: true });
  await save(game);
  void tend();
  return { game };
}

// ---------------------------------------------------------------- keeping

type Work = { busy: Promise<void> | null; again: boolean; timer?: NodeJS.Timeout; stills: Map<string, Promise<Buffer | null>>; making: number; waiting: (() => void)[] };
const G = globalThis as unknown as { __padelGamesV1?: Work };
const work = (): Work => (G.__padelGamesV1 ??= { busy: null, again: false, stills: new Map(), making: 0, waiting: [] });

/** Copy what waits, one camera at a time, and let go of what is over. Asked again while it works, it looks once more. */
export function tend(): Promise<void> {
  const w = work();
  if (w.busy) {
    w.again = true;
    return w.busy;
  }
  return (w.busy = (async () => {
    do {
      w.again = false;
      await sweep();
      await copyAll();
    } while (w.again);
  })()
    .catch((e) => console.error("[games]", e))
    .finally(() => {
      w.busy = null;
    }));
}

/** Started once with the site (instrumentation.ts). */
export function keepGames(): void {
  const w = work();
  clearInterval(w.timer);
  w.timer = setInterval(() => void tend(), 60_000);
  w.timer.unref?.();
  void tend();
}

async function sweep() {
  const names = (await readdir(root()).catch(() => [] as string[])).filter((n) => TOKEN_RE.test(n));
  const games: KeptGame[] = [];
  for (const token of names) {
    const g = await gameByToken(token);
    if (g) games.push(g);
    // (no game.json yet: it is being written this very moment, or a crash's; its folder is empty then)
    else if (await readFile(path.join(folder(token), "game.json")).then(() => true, () => false)) await dropGame({ token });
  }
  games.sort((a, b) => a.made - b.made);
  let all = games.reduce((sum, g) => sum + g.cameras.reduce((s, c) => s + c.bytes, 0), 0);
  for (const g of games) {
    if (all <= keepBytes()) break;
    all -= g.cameras.reduce((s, c) => s + c.bytes, 0);
    console.log(`[games] ${g.court}/${g.run} goes before its day: the kept games are over ${keepBytes() / 1e9} GB`);
    await dropGame(g);
  }
}

async function copyAll() {
  for (const token of (await everyGame()).sort((a, b) => a.made - b.made).map((g) => g.token)) {
    for (;;) {
      const g = await gameByToken(token); // (read again each time: the score may have been said anew meanwhile)
      const c = g?.cameras.find((x) => x.state === "waiting");
      if (!g || !c) break;
      if (Date.now() < g.end + AFTER_MS + SETTLE_MS) {
        setTimeout(() => void tend(), g.end + AFTER_MS + SETTLE_MS - Date.now() + 100).unref?.();
        break;
      }
      const done = await copy(g, c);
      const now = await gameByToken(token);
      const mine = now?.cameras.find((x) => x.path === c.path);
      if (!now || !mine) break;
      Object.assign(mine, done);
      await save(now);
      if (done.state === "waiting") break;
    }
  }
}

async function copy(g: KeptGame, c: Camera): Promise<Partial<Camera>> {
  const [from, to] = [g.start - BEFORE_MS - c.own, g.end + AFTER_MS - c.own];
  try {
    const disk = await statfs(folder(g.token));
    const need = partOf(await recordedReel(c.path), [[from, to]])?.bytes ?? 0;
    if (disk.bavail * disk.bsize - need < FREE_BYTES) {
      console.error(`[games] ${g.court}/${g.run}: no room for ${c.path} (${Math.round(need / 1e6)} MB); its videos end with the recordings`);
      return { state: "none" };
    }
    const began = Date.now();
    const film = await keepFilm(c.path, from, to, filmFile(g, c.path));
    if (!film) return { state: "none" };
    console.log(`[games] ${g.court}/${g.run}: ${c.path} kept, ${Math.round(film.bytes / 1e6)} MB in ${Math.round((Date.now() - began) / 1000)} s`);
    return { state: "kept", bytes: film.bytes };
  } catch (e) {
    const tries = (c.tries ?? 0) + 1;
    console.error(`[games] ${g.court}/${g.run}: ${c.path} not kept (try ${tries}): ${(e as Error).message}`);
    return { state: tries < 5 ? "waiting" : "none", tries };
  }
}

// ---------------------------------------------------------------- what the page shows

async function reelOf(g: KeptGame, c: Camera): Promise<Reel> {
  return (c.state === "kept" ? await keptReel(filmFile(g, c.path)) : null) ?? (await recordedReel(c.path));
}

export async function describeGame(g: KeptGame): Promise<GameVideos> {
  const cameras = [];
  for (const c of g.cameras) {
    const span: Span = [g.start - c.own, g.end - c.own];
    const part = c.state === "kept" ? { bytes: c.bytes, ms: g.end - g.start + BEFORE_MS + AFTER_MS } : partOf(await reelOf(g, c), [span]);
    if (part) cameras.push({ path: c.path, label: c.label, rate: Math.round(part.bytes / Math.max(1, part.ms / 1000)) });
  }
  const { token, start, end, names, sets, points, until } = g;
  return { token, court: (await getCourt(g.court))?.name ?? g.court, start, end, names, sets, points, until, cameras };
}

/** The part somebody asked for: "from there to there", or all points. */
export async function partOfGame(g: KeptGame, camera: string, ask: { from: number; to: number } | "points"): Promise<Part | { status: number; error: string }> {
  const c = g.cameras.find((x) => x.path === camera);
  if (!c) return { status: 404, error: "no such camera" };
  let spans: Span[];
  if (ask === "points") spans = allPoints(g.points, g.start);
  else {
    const [from, to] = [Math.max(ask.from, g.start - BEFORE_MS), Math.min(ask.to, g.end + AFTER_MS)];
    if (!(to - from >= PART_MIN_MS - 2000) || to - from > PART_MAX_MS + 1000) return { status: 400, error: "no such part" };
    spans = [[from, to]];
  }
  if (!spans.length) return { status: 404, error: "no points" };
  const part = partOf(await reelOf(g, c), spans.map(([a, b]) => [a - c.own, b - c.own]));
  return part ?? { status: 404, error: "nothing recorded then" };
}

/** Stills at a time: each is a process of a fifth of a second. */
const STILLS_AT_ONCE = 2;
const STILL_WIDTH = 640;
const STILL_STEP_MS = 2000;

/** The picture of a moment (the key picture before it: one every two seconds), small. */
export async function stillOfGame(g: KeptGame, camera: string, at: number): Promise<Buffer | null> {
  const c = g.cameras.find((x) => x.path === camera);
  if (!c || !(at >= g.start - BEFORE_MS - 1000 && at <= g.end + AFTER_MS + 1000)) return null;
  const near = Math.round(at / STILL_STEP_MS) * STILL_STEP_MS;
  const file = path.join(folder(g.token), "stills", `${c.path}-${near}.jpg`);
  const have = await readFile(file).catch(() => null);
  if (have) return have;
  const w = work();
  let made = w.stills.get(file);
  if (!made) {
    made = (async () => {
      if (w.making >= STILLS_AT_ONCE) await new Promise<void>((go) => w.waiting.push(go));
      w.making++;
      try {
        const one = pictureOf(await reelOf(g, c), near - c.own);
        const jpg = one && (await jpegOf(one));
        if (jpg) {
          await mkdir(path.dirname(file), { recursive: true });
          await writeAtomic(file, jpg);
        }
        return jpg;
      } catch (e) {
        console.error(`[games] still of ${c.path}: ${(e as Error).message}`);
        return null;
      } finally {
        w.making--;
        w.waiting.shift()?.();
        w.stills.delete(file);
      }
    })();
    w.stills.set(file, made);
  }
  return made;
}

async function jpegOf(one: Part): Promise<Buffer | null> {
  const pieces: Buffer[] = [];
  for await (const b of one.read(0, one.bytes - 1)) pieces.push(b as Buffer);
  return new Promise((resolve) => {
    const p = spawn(ffmpegBin(), ["-v", "error", "-threads", "1", "-f", "mp4", "-i", "pipe:0", "-frames:v", "1", "-vf", `scale=${STILL_WIDTH}:-2`, "-q:v", "5", "-f", "mjpeg", "pipe:1"], {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    const timer = setTimeout(() => p.kill(), 8000);
    const out: Buffer[] = [];
    p.stdout.on("data", (b: Buffer) => out.push(b));
    p.once("error", () => resolve(null));
    p.once("close", () => {
      clearTimeout(timer);
      resolve(out.length ? Buffer.concat(out) : null);
    });
    p.stdin.on("error", () => {});
    p.stdin.end(Buffer.concat(pieces));
  });
}
