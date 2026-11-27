import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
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
 */

export type DrawnChunk = { cam: string; start: number; end: number; file: string; bytes: number };
export type DrawnState = "waiting" | "drawing" | "done" | "error";
export type DrawnRequest = {
  id: string;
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
const REUSE_MS = 20_000;            // a second viewer within 20 s gets the same drawing
const AGENT_ONLINE_MS = 15_000;
const MAX_SPAN_MS = 10 * 60_000;
const MAX_CHUNK_BYTES = 40 * 1024 * 1024;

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

export function agentOnline(court: string) {
  const at = store().agents.get(court);
  return at !== undefined && Date.now() - at < AGENT_ONLINE_MS;
}

export async function createRequest(court: string, seconds: number, toMs?: number): Promise<DrawnRequest> {
  await cleanup();
  const to = toMs ?? Date.now();
  const span = Math.min(MAX_SPAN_MS, Math.max(5_000, seconds * 1000));
  const from = to - span;
  for (const r of store().reqs.values()) {
    if (r.court === court && r.state !== "error" && Date.now() - r.created < REUSE_MS && r.from <= from + 5_000) return r;
  }
  const r: DrawnRequest = {
    id: randomBytes(9).toString("base64url"),
    court,
    from,
    to,
    cams: null,
    created: Date.now(),
    state: "waiting",
    chunks: [],
  };
  store().reqs.set(r.id, r);
  return r;
}

export function getRequest(id: string) {
  return store().reqs.get(id);
}

/** The detector PC's next request for a court (and its heartbeat). A request taken but silent for 2 minutes
 *  (the PC restarted mid-way) is offered again. */
export function nextRequest(court: string): DrawnRequest | undefined {
  store().agents.set(court, Date.now());
  const now = Date.now();
  const open = [...store().reqs.values()]
    .filter((r) => r.court === court && (r.state === "waiting" || (r.state === "drawing" && now - (r.takenAt ?? 0) > 120_000 && r.chunks.length === 0)))
    .sort((a, b) => a.created - b.created);
  const r = open[0];
  if (r) {
    r.state = "drawing";
    r.takenAt = now;
  }
  return r;
}

const CAM_RE = /^[a-z0-9][a-z0-9_-]{0,23}-det-[a-z0-9][a-z0-9_-]{0,23}$/;

export async function addChunk(id: string, cam: string, start: number, end: number, data: Buffer) {
  const r = getRequest(id);
  if (!r) return "gone";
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
    court: r.court,
    from: r.from,
    to: r.to,
    state: r.state,
    message: r.message ?? null,
    agentOnline: agentOnline(r.court),
    chunks: r.chunks.map((c) => ({ ...c, url: `/api/drawn/${r.id}/file?name=${encodeURIComponent(c.file)}` })),
  };
}

