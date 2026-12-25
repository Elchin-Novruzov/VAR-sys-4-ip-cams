import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { clipsDir } from "./clips";

/**
 * DRAWN REPLAY: the in/out detector cameras' recent minutes drawn as the
 * labeling site's clips are (the wall, the box, the ball's trail, every IN /
 * OUT with its reason), drawn by the detector PC on request.
 *
 * The replay page asks (POST /api/drawn); the detector PC -- which connects
 * OUT to this site, it is behind the club's router -- asks for requests every
 * 2 s (/api/drawn/agent/next, signed with the camera publish password the
 * two already share, PUBLISH_PASS), draws the span from its own lossless
 * recording and sends 5-second pieces as it draws them; the page plays each
 * piece as it arrives. padel_analytics/inout/drawn_replay.py draws,
 * court_web/drawn_agent.py fetches and sends.
 *
 * Requests live in memory (a restart forgets them; nothing in them needs to
 * outlive a few hours); the pieces are files under CLIPS_DIR/drawn/<id>/,
 * deleted with their request after KEEP_MS.
 *
 * THE 120 FPS VIEW (2026-12-07, kind "plain"): a maximized detector camera
 * asks for the seconds around the moment on screen as the camera really
 * recorded them -- every frame (120 a second), full size (1280x800), nothing
 * drawn -- because the live copy the site records is 25-60 fps and 960 px
 * (components/hifps-layer.tsx plays them over the picture, on the console's
 * clock). Same agent, its own queue (`next?kind=plain`, a second worker on the
 * court PC: a two-minute drawing never holds it up). Its times are the
 * camera's own recording clock (before Align), like the overlays; the court
 * PC puts its frames on that clock with the offset it measured for the
 * overlays (court_web/overlay_agent.py). A newer request for the same camera
 * supersedes an unfinished one (the agent stops on the 410).
 */

export type DrawnChunk = { cam: string; start: number; end: number; file: string; bytes: number };
export type DrawnState = "waiting" | "drawing" | "done" | "error";
export type DrawnKind = "drawn" | "plain";
export type DrawnRequest = {
  id: string;
  kind: DrawnKind;
  /** plain: the moment it was asked for (camera clock, ms): the court PC sends that piece first */
  at?: number;
  superseded?: boolean;
  /** kind "drawn": who wants it (a drawing given again has several). Only for whose turn it is; it is not sent out. */
  by?: string[];
  court: string;
  from: number;
  to: number;
  cams: string[] | null;
  created: number;
  state: DrawnState;
  message?: string;
  takenAt?: number;
  chunks: DrawnChunk[];
};

const KEEP_MS = 3 * 3600_000;
/** A drawing of the same court asked this recently is given again when it covers the span asked (below), instead of
 *  drawing the same minutes twice: x264 on the court PC that records the game (74-76 % busy on 8 Dec) and ~50 MB up
 *  the club's line (readers 2026-12-10). It was 20 s. */
const REUSE_MS = 150_000;
/** Covers = starts at most 5 s after the asked start and ends at most this much before the asked end: the newest
 *  seconds are what the referee came for. The replay page opening asks for the last minutes up to now (the owner's
 *  rule: Replay opened = drawn), so its drawing serves a reload or a second viewer within 20 s, as the 20 s rule
 *  did, and no later opening: any drawing of the last 150 s was given to it (instant replay -> live -> instant
 *  replay a minute later got the minutes before the new incident; a page opened after "Around the replay's moment"
 *  got that older moment; review 2026-12-11). */
const REUSE_END_MS = 20_000;
const AGENT_ONLINE_MS = 15_000;
/** So many drawings of a court one person may have waiting: with more, his oldest waiting one is given up. */
const WAITING_MAX = 6;
const MAX_SPAN_MS = 10 * 60_000;
const MAX_CHUNK_BYTES = 40 * 1024 * 1024;
const PLAIN_MAX_SPAN_MS = 20_000;

type Store = { reqs: Map<string, DrawnRequest>; agents: Map<string, number> };
const g = globalThis as unknown as { __drawn?: Store };
function store(): Store {
  if (!g.__drawn) g.__drawn = { reqs: new Map(), agents: new Map() };
  return g.__drawn;
}

export function drawnDir(id?: string) {
  const base = path.join(clipsDir(), "drawn");
  return id ? path.join(base, id) : base;
}

async function cleanup() {
  const now = Date.now();
  for (const [id, r] of store().reqs) {
    if (now - r.created > KEEP_MS) {
      store().reqs.delete(id);
      await rm(drawnDir(id), { recursive: true, force: true }).catch(() => {});
    }
  }
}

/** The pieces an earlier run left: its requests went with it (memory), so nobody can ask for them any more. Called
 *  once at the start on a court's own computer (instrumentation.ts), whose disk also holds the recordings. */
export async function emptyDrawn() {
  for (const name of await readdir(drawnDir()).catch(() => [] as string[])) {
    if (store().reqs.has(name)) continue;
    await rm(path.join(drawnDir(), name), { recursive: true, force: true, maxRetries: 3 }).catch((e) =>
      console.error(`drawn: ${name} not removed:`, (e as Error).message),
    );
  }
}

export function agentOnline(court: string) {
  const at = store().agents.get(court);
  return at !== undefined && Date.now() - at < AGENT_ONLINE_MS;
}

/** The `seconds` before `toMs` drawn (the detector PC picks it up); without `toMs` -- the replay page opening --
 *  the seconds before now. An earlier drawing of the court asked within REUSE_MS is given instead when it covers
 *  that span: it starts at most 5 s after the asked start and ends at most REUSE_END_MS before the asked end. Of
 *  several, the one reaching furthest (the newest asked can be a panel button's drawing of an older moment). `by`: who
 *  asks (nextRequest). */
export async function createRequest(court: string, seconds: number, toMs?: number, by?: string): Promise<DrawnRequest> {
  await cleanup();
  const now = Date.now();
  const to = toMs ?? now;
  const span = Math.min(MAX_SPAN_MS, Math.max(5_000, seconds * 1000));
  const from = to - span;
  let reuse: DrawnRequest | null = null;
  for (const r of store().reqs.values()) {
    if (r.kind !== "drawn" || r.court !== court || r.state === "error") continue;
    if (now - r.created >= REUSE_MS || r.from > from + 5_000 || r.to < to - REUSE_END_MS) continue;
    if (!reuse || r.to > reuse.to || (r.to === reuse.to && r.created > reuse.created)) reuse = r;
  }
  if (reuse) {
    if (by && reuse.by && !reuse.by.includes(by)) reuse.by.push(by);
    if (by) keepFewWaiting(reuse, by);
    return reuse;
  }
  const r: DrawnRequest = {
    id: randomBytes(9).toString("base64url"),
    kind: "drawn",
    ...(by ? { by: [by] } : {}),
    court,
    from,
    to,
    cams: null,
    created: Date.now(),
    state: "waiting",
    chunks: [],
  };
  store().reqs.set(r.id, r);
  if (by) keepFewWaiting(r, by);
  return r;
}

/** After `by` was given `r`: with more than WAITING_MAX of his waiting for this court, the oldest others are given up
 *  (one somebody else wants too only loses his name). */
function keepFewWaiting(r: DrawnRequest, by: string) {
  if (r.state !== "waiting") return;
  const others = [...store().reqs.values()]
    .filter((x) => x !== r && x.court === r.court && x.state === "waiting" && x.by?.includes(by))
    .sort((a, b) => a.created - b.created);
  for (const x of others.slice(0, Math.max(0, others.length - (WAITING_MAX - 1)))) {
    x.by = x.by!.filter((p) => p !== by);
    if (x.by.length) continue;
    x.superseded = true;
    x.state = "error";
    x.message = "superseded";
  }
}

export function getRequest(id: string) {
  return store().reqs.get(id);
}

/** The 120 fps view: one detector camera, [from, to] on its own recording clock (ms), the piece holding `at`
 *  first. An unfinished one of the same camera that does not hold `at` is superseded; one that does (a second
 *  viewer, the same moment asked again) is returned as it is. */
export async function createPlainRequest(court: string, camera: string, from: number, to: number, at: number) {
  await cleanup();
  for (const r of store().reqs.values()) {
    if (r.kind !== "plain" || r.court !== court || r.cams?.[0] !== camera || r.state === "error" || r.superseded) continue;
    if (r.from <= at - 500 && at + 500 <= r.to) return r;
    if (r.state !== "done") {
      r.superseded = true;
      r.state = "error";
      r.message = "superseded";
    }
  }
  const span = Math.min(PLAIN_MAX_SPAN_MS, Math.max(1_000, to - from));
  const r: DrawnRequest = {
    id: randomBytes(9).toString("base64url"),
    kind: "plain",
    at,
    court,
    from,
    to: from + span,
    cams: [camera],
    created: Date.now(),
    state: "waiting",
    chunks: [],
  };
  store().reqs.set(r.id, r);
  return r;
}

/** The detector PC's next request for a court (and its heartbeat). A request taken but silent for 2 minutes
 *  (the PC restarted mid-way) is offered again. Whose turn it is: the oldest of whoever has the fewest waiting, so that
 *  a referee's drawing does not wait behind all that somebody else asked for (2026-12-24); with one person asking, the
 *  oldest. */
export function nextRequest(court: string, kind: DrawnKind = "drawn"): DrawnRequest | undefined {
  store().agents.set(court, Date.now());
  const now = Date.now();
  const open = [...store().reqs.values()]
    .filter((r) => r.kind === kind && r.court === court && (r.state === "waiting" || (r.state === "drawing" && now - (r.takenAt ?? 0) > 120_000 && r.chunks.length === 0)))
    .sort((a, b) => a.created - b.created);
  const waiting = new Map<string, number>();
  for (const r of open) for (const p of r.by ?? [""]) waiting.set(p, (waiting.get(p) ?? 0) + 1);
  const ahead = (r: DrawnRequest) => Math.min(...(r.by ?? [""]).map((p) => waiting.get(p)!));
  const r = open.sort((a, b) => ahead(a) - ahead(b))[0]; // (of the same number the oldest: the order stays)
  if (r) {
    r.state = "drawing";
    r.takenAt = now;
  }
  return r;
}

const CAM_RE = /^[a-z0-9][a-z0-9_-]{0,23}-det-[a-z0-9][a-z0-9_-]{0,23}$/;

export async function addChunk(id: string, cam: string, start: number, end: number, data: Buffer) {
  const r = getRequest(id);
  if (!r || r.superseded) return "gone";
  if (!CAM_RE.test(cam) || !(end > start) || !Number.isFinite(start) || data.length === 0 || data.length > MAX_CHUNK_BYTES) {
    return "bad";
  }
  const file = `${cam}_${Math.round(start)}.mp4`;
  await mkdir(drawnDir(id), { recursive: true });
  await writeFile(path.join(drawnDir(id), file), data);
  r.chunks = r.chunks.filter((c) => c.file !== file);
  r.chunks.push({ cam, start, end, file, bytes: data.length });
  r.chunks.sort((a, b) => a.start - b.start || a.cam.localeCompare(b.cam));
  r.takenAt = Date.now();
  if (r.state === "waiting") r.state = "drawing";
  return "ok";
}

export function setState(id: string, state: DrawnState, message?: string) {
  const r = getRequest(id);
  if (!r) return false;
  if (r.superseded) return true;
  r.state = state;
  r.message = message || undefined;
  r.takenAt = Date.now();
  return true;
}

export function chunkPath(id: string, file: string): string | undefined {
  const r = getRequest(id);
  const c = r?.chunks.find((x) => x.file === file);
  return c ? path.join(drawnDir(id), c.file) : undefined;
}

/** The detector PC signs its calls with the camera publish password (the site's PUBLISH_PASS). */
export function agentAuthorized(req: Request) {
  const want = process.env.DRAWN_AGENT_TOKEN || process.env.PUBLISH_PASS || "";
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!want || !got) return false;
  const a = Buffer.from(want);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function serialize(r: DrawnRequest) {
  return {
    id: r.id,
    kind: r.kind,
    at: r.at ?? null,
    court: r.court,
    from: r.from,
    to: r.to,
    state: r.state,
    message: r.message ?? null,
    agentOnline: agentOnline(r.court),
    chunks: r.chunks.map((c) => ({ ...c, url: `/api/drawn/${r.id}/file?name=${encodeURIComponent(c.file)}` })),
  };
}

