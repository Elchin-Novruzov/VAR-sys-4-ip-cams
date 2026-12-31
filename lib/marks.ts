import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { writeAtomic } from "./atomic";
import { TextBody } from "./http";
import { OVERLAY_CAM_RE, overlayDir } from "./overlay";
import type { CourtMarks, Mark, MarkCall, MarkPoint } from "./types";

/**
 * THE GAME'S CALLS AND POINTS ON THE REPLAY BAR (marks). While a game runs with the VAR uplink, the court PC
 * (padel_analytics court_web/overlay_agent.py) sends every line call the court was given (the two-camera
 * decision, with the players' fix) and every point of the padel score (how it ended, who won it, the score
 * after it). The replay console draws them on the bar and steps from point to point (components/points-strip.tsx).
 *
 * One file per game: CLIPS_DIR/overlay/_marks/<court>/<run>.json, replaced whole on each upload (the PC sends
 * the list again when it changes). A game is kept until 24 h after its last mark, as the drawings are.
 *
 * Times are epoch ms on the recording clock of the camera named in each mark (`cam`, a detector camera path
 * of the court): the console adds that camera's Align offset, the same convention as the drawings.
 */

export const MARKS_COURT_RE = /^court[0-9]+$/;
export const MARKS_RUN_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_MARKS = 6000;
/** more line cameras than any court has */
const MAX_GLASS = 12;
const KEEP_MS = (Number(process.env.OVERLAY_KEEP_HOURS) > 0 ? Number(process.env.OVERLAY_KEEP_HOURS) : 24) * 3600_000;

const dirOf = (court: string) => path.join(overlayDir(), "_marks", court);

class Bad extends Error {}
const bad = (where: string, what: string): never => {
  throw new Bad(`${where}: ${what}`);
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v: unknown, where: string) => {
  if (typeof v !== "number" || !Number.isFinite(v)) bad(where, "not a number");
  return Math.round(v as number);
};
const side = (v: unknown) => (v === 1 || v === 2 ? v : null);

function normMark(raw: unknown, i: number, court: string): Mark {
  const w = `marks[${i}]`;
  const v = isObj(raw) ? raw : bad(w, "not an object");
  const t = int(v.t, `${w}.t`);
  const cam = str(v.cam, 80);
  if (!OVERLAY_CAM_RE.test(cam) || !cam.startsWith(`${court}-`)) bad(`${w}.cam`, "not a camera of this court");
  if (v.type === "call") {
    const call = v.call === "IN" || v.call === "OUT" ? v.call : bad(`${w}.call`, "IN or OUT");
    const m: MarkCall = {
      type: "call",
      t,
      cam,
      key: str(v.key, 40),
      side: side(v.side),
      call,
      kind: v.kind === "in" || v.kind === "wall" || v.kind === "double" ? v.kind : call === "IN" ? "in" : "wall",
      how: v.how === "agree" || v.how === "disagree" ? v.how : "single",
      by: typeof v.by === "string" && OVERLAY_CAM_RE.test(v.by) ? v.by : null,
      corrected: v.corrected === true,
    };
    return m;
  }
  if (v.type === "point") {
    const m: MarkPoint = {
      type: "point",
      t,
      cam,
      n: Math.max(0, int(v.n, `${w}.n`)),
      team: v.team === "A" || v.team === "B" ? v.team : bad(`${w}.team`, "A or B"),
      team_name: str(v.team_name, 30) || `Team ${v.team}`,
      why: v.why === "out" || v.why === "double bounce" || v.why === "tap" ? v.why : "tap",
      kind: v.kind === "wall" || v.kind === "double" ? v.kind : null,
      side: side(v.side),
      key: typeof v.key === "string" && v.key ? v.key.slice(0, 40) : null,
      score: str(v.score, 24),
      ended: v.ended === "game" || v.ended === "set" || v.ended === "match" ? v.ended : null,
    };
    return m;
  }
  return bad(`${w}.type`, "call or point");
}

function normMarks(body: unknown, court: string, run: string): CourtMarks {
  if (!isObj(body)) bad("body", "not an object");
  const b = body as Record<string, unknown>;
  if (b.run !== undefined && b.run !== run) bad("run", "does not match the path");
  if (!Array.isArray(b.marks)) bad("marks", "not an array");
  const list = b.marks as unknown[];
  if (list.length > MAX_MARKS) bad("marks", `more than ${MAX_MARKS}`);
  const sides: Record<string, string> = {};
  if (isObj(b.sides)) for (const k of ["1", "2"]) sides[k] = str(b.sides[k], 30);
  const marks = list.map((m, i) => normMark(m, i, court)).sort((a, z) => a.t - z.t);
  const left = side(b.left);
  const glass: Record<string, 1 | 2> = {};
  if (isObj(b.glass)) {
    for (const [cam, n] of Object.entries(b.glass).slice(0, MAX_GLASS)) {
      const at = side(n);
      if (at && OVERLAY_CAM_RE.test(cam) && cam.startsWith(`${court}-`)) glass[cam] = at;
    }
  }
  const doc: CourtMarks = { run, sides, ...(left ? { left } : {}), ...(Object.keys(glass).length ? { glass } : {}), marks };
  const start = b.start;
  if (isObj(start) && typeof start.t === "number" && Number.isSafeInteger(start.t) &&
      typeof start.cam === "string" && OVERLAY_CAM_RE.test(start.cam) && start.cam.startsWith(court + "-")) {
    return { ...doc, start: { t: start.t, cam: start.cam } };
  }
  return doc;
}

export async function saveMarks(
  court: string,
  run: string,
  body: unknown,
): Promise<{ ok: true; count: number } | { ok: false; status: number; error: string }> {
  let doc: CourtMarks;
  try {
    doc = normMarks(body, court, run);
  } catch (e) {
    if (e instanceof Bad) return { ok: false, status: 400, error: e.message };
    throw e;
  }
  const dir = dirOf(court);
  await mkdir(dir, { recursive: true });
  // (whole, also on Windows where a rename over a file being read fails: lib/atomic.ts)
  await writeAtomic(path.join(dir, `${run}.json`), JSON.stringify(doc));
  await cleanup(court);
  return { ok: true, count: doc.marks.length };
}

/** Games whose newest mark is older than the keep time go (checked on each upload). */
async function cleanup(court: string) {
  const dir = dirOf(court);
  const names = await readdir(dir).catch(() => [] as string[]);
  const now = Date.now();
  for (const n of names) {
    if (!n.endsWith(".json")) continue;
    const st = await stat(path.join(dir, n)).catch(() => null);
    if (st && now - st.mtimeMs > KEEP_MS) await unlink(path.join(dir, n)).catch(() => {});
  }
}

const cache = new Map<string, { mtimeMs: number; doc: CourtMarks }>();

/** The kept games, and a signature of the files they came from (name, size, time of each). */
async function readGames(court: string): Promise<{ games: CourtMarks[]; sig: string }> {
  if (!MARKS_COURT_RE.test(court)) return { games: [], sig: "" };
  const dir = dirOf(court);
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith(".json")).sort();
  const now = Date.now();
  const games: CourtMarks[] = [];
  const sig: string[] = [];
  for (const n of names) {
    const file = path.join(dir, n);
    const st = await stat(file).catch(() => null);
    if (!st || now - st.mtimeMs > KEEP_MS) continue;
    const hit = cache.get(file);
    if (hit && hit.mtimeMs === st.mtimeMs) {
      games.push(hit.doc);
      sig.push(`${n}:${st.size}:${st.mtimeMs}`);
      continue;
    }
    try {
      const doc = JSON.parse(await readFile(file, "utf8")) as CourtMarks;
      cache.set(file, { mtimeMs: st.mtimeMs, doc });
      games.push(doc);
      sig.push(`${n}:${st.size}:${st.mtimeMs}`);
    } catch {
      // half written by another process: the next read gets it
    }
  }
  return { games, sig: sig.join("|") };
}

/** Every game the court PC sent for this court and still kept, oldest first. */
export async function readMarks(court: string): Promise<CourtMarks[]> {
  return (await readGames(court)).games;
}

const replies = new Map<string, { sig: string; body: TextBody; etag: string }>();

/** GET /api/overlay/marks's answer: the JSON text of { games } (its gzip made
 *  once, lib/http.ts TextBody) and an ETag, a hash of that text. Built again
 *  only when a game file changed: the replay page asks every 10 s, and the
 *  whole list (32 KB for the simulation's three games on 10 Dec, an
 *  estimated 100-300 KB on a busy day) was serialised, sent and parsed by
 *  the page each time, almost always unchanged. With the ETag the page can
 *  ask If-None-Match and get a 304 with no body. */
export async function marksReply(court: string): Promise<{ body: TextBody; etag: string }> {
  const { games, sig } = await readGames(court);
  const hit = replies.get(court);
  if (hit && hit.sig === sig) return hit;
  const text = JSON.stringify({ games });
  const reply = { sig, body: new TextBody(text), etag: `W/"${createHash("sha1").update(text).digest("base64url").slice(0, 22)}"` };
  replies.set(court, reply);
  return reply;
}
