import { lstat, readdir, readFile, rm, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { ObjectId } from "mongodb";
import { writeSafely } from "./atomic";
import type { ClipMissing, Stretches } from "./clip-clock";
import type { ClipDoc } from "./types";

/**
 * SAVED CLIPS AS FILES (club mode, lib/club-mode.ts: a court's own computer has no database). A clip is the folder
 * CLIPS_DIR/<id>/ it always was, one MP4 per camera, plus clip.json: the description our server keeps in its
 * database. clip.json is written last, so a folder with one is a whole clip and a folder without one is a save that
 * is still running or that a crash cut off.
 *
 * CLIPS_DIR holds other things too (thumbs, overlay, drawn). Only folders named like a clip's id -- 24 hex digits,
 * no link -- are ever read or removed here. The id begins with the second it was made in, so names in falling order
 * are the clips newest first, without opening any.
 */
export function clipsDir() {
  const d = process.env.CLIPS_DIR ?? "clips";
  return path.isAbsolute(d) ? d : path.join(/* turbopackIgnore: true */ process.cwd(), d);
}

const ID_RE = /^[0-9a-f]{24}$/;
const DESCRIPTION = "clip.json";
/** A save takes seconds; a folder still without its description after this long is a crash's. */
const UNFINISHED_MS = 60 * 60_000;
/** A crash leaves one such folder, two at most. This many are not a crash's: a folder of our server's site (its
 *  clips have no clip.json) somebody pointed CLIPS_DIR at. Nothing is removed then. */
const TOO_MANY_UNFINISHED = 20;
const DAY_MS = 86_400_000;

const folder = (id: string) => path.join(clipsDir(), id);

/** Share token -> clip id, of the clips seen so far (a share link is opened far more often than a clip is made), and whose
 *  each of them is. */
type Known = { tokens: Map<string, string>; seen: Map<string, string>; timer?: NodeJS.Timeout; soon?: NodeJS.Timeout; keep?: [number | null, number | null] };
const G = globalThis as unknown as { __padelClipFilesV1?: Known };
const known = (): Known => (G.__padelClipFilesV1 ??= { tokens: new Map(), seen: new Map() });
const forget = (id: string) => {
  const k = known();
  k.seen.delete(id);
  for (const [token, of] of k.tokens) if (of === id) k.tokens.delete(token);
};

/** The clip folders, newest first (their ids). */
async function ids(): Promise<string[]> {
  const names = await readdir(clipsDir()).catch(() => [] as string[]);
  return names.filter((n) => ID_RE.test(n)).sort().reverse();
}

/** The last step of a save: from here on the clip is in the list and its link works. */
export async function describeClip(doc: ClipDoc): Promise<void> {
  const { _id, ...rest } = doc;
  await writeSafely(path.join(folder(_id!.toHexString()), DESCRIPTION), JSON.stringify({ id: _id!.toHexString(), ...rest }, null, 1));
}

/** A folder of our own with a clip's name. Not a link to another folder: what lies behind one is somebody else's,
 *  neither shown nor removed. */
async function isFolder(id: string): Promise<boolean> {
  return ID_RE.test(id) && ((await lstat(folder(id)).catch(() => null))?.isDirectory() ?? false);
}

/** One clip; null when there is none with that id, or its description cannot be read. */
export async function readClip(id: string): Promise<ClipDoc | null> {
  if (!(await isFolder(id))) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(path.join(folder(id), DESCRIPTION), "utf8"));
  } catch (e) {
    const gone = ["ENOENT", "ENOTDIR"].includes((e as NodeJS.ErrnoException).code ?? "");
    if (!gone) console.error(`clips: ${id}/${DESCRIPTION} cannot be read:`, (e as Error).message);
    return null;
  }
  const doc = parse(id, raw);
  if (doc) {
    known().seen.set(id, doc.createdBy);
    known().tokens.set(doc.shareToken, id);
  }
  return doc;
}

/** The description as it was written, or null: a file changed by hand must not take the page down, nor lead
 *  outside the clip's own folder. */
function parse(id: string, raw: unknown): ClipDoc | null {
  if (typeof raw !== "object" || raw === null) return null;
  const d = raw as Record<string, unknown>;
  const start = new Date(String(d.start));
  const createdAt = new Date(String(d.createdAt));
  if (Number.isNaN(start.getTime()) || Number.isNaN(createdAt.getTime()) || typeof d.shareToken !== "string" || !Array.isArray(d.cameras)) return null;
  const cameras = (d.cameras as Record<string, unknown>[]).filter(
    (c) => typeof c?.path === "string" && typeof c.file === "string" && /^[A-Za-z0-9_-]+\.mp4$/.test(c.file),
  );
  return {
    _id: new ObjectId(id),
    courtSlug: String(d.courtSlug ?? ""),
    label: String(d.label ?? ""),
    start,
    durationSec: Number(d.durationSec) || 0,
    cameras: cameras.map((c) => ({
      path: String(c.path),
      label: String(c.label ?? c.path),
      file: String(c.file),
      bytes: Number(c.bytes) || 0,
      ...(isStretches(c.has) ? { has: c.has } : {}),
    })),
    createdBy: String(d.createdBy ?? ""),
    createdAt,
    shareToken: d.shareToken,
    ...(isMissing(d.missing) ? { missing: d.missing } : {}),
    ...(d.screen === true ? { screen: true } : {}),
  };
}

/** As lib/clip-clock.ts writes them: in order, each with some time in it. */
const isStretches = (v: unknown): v is Stretches =>
  Array.isArray(v) && v.length > 0 && v.every((p) => Array.isArray(p) && p.length === 2) && v.flat().every((t, i, all) => Number.isFinite(t) && t >= (i ? all[i - 1] : 0));
const isMissing = (v: unknown): v is ClipMissing => {
  const m = v as Partial<ClipMissing> | null | undefined;
  return Number.isFinite(m?.of) && (m?.cameras === undefined || (Array.isArray(m.cameras) && m.cameras.every((c) => typeof c?.label === "string" && Number.isFinite(c.sec))));
};

/** The newest clips; with `before` (a clip's id) the newest of those saved before that one, with `of` those people's only. */
export async function listClipFiles(limit: number, before?: string, of: string[] | null = null): Promise<ClipDoc[]> {
  const out: ClipDoc[] = [];
  const his = (by: string | undefined) => !of || by === undefined || of.includes(by);
  // (whose a clip is never changes: another one's is opened once)
  const all = (await ids()).filter((id) => (!before || id < before) && his(known().seen.get(id)));
  // (in handfuls: a folder without a description does not count towards the limit)
  for (let i = 0; i < all.length && out.length < limit; i += 50) {
    for (const doc of await Promise.all(all.slice(i, i + 50).map(readClip))) if (doc && his(doc.createdBy)) out.push(doc);
  }
  return out.slice(0, limit);
}

export async function readClipByToken(token: string): Promise<ClipDoc | null> {
  const k = known();
  const hit = k.tokens.get(token);
  if (hit) {
    const doc = await readClip(hit);
    return doc?.shareToken === token ? doc : null;
  }
  // not seen yet: the clips from before this start (once), or one copied in
  for (const id of await ids()) {
    if (k.seen.has(id)) continue;
    const doc = await readClip(id);
    if (doc?.shareToken === token) return doc;
  }
  return null;
}

/** When the court's own screen saved clips since `after` (ms), for its limit an hour (lib/clips.ts). */
export async function screenSavesSince(court: string, after: number): Promise<number[]> {
  const out: number[] = [];
  for (const id of await ids()) {
    if (parseInt(id.slice(0, 8), 16) * 1000 < after - 600_000) break; // (newest first; a save may take a while)
    const doc = await readClip(id);
    if (doc?.screen && doc.courtSlug === court && doc.createdAt.getTime() > after) out.push(doc.createdAt.getTime());
  }
  return out;
}

/** Remove a clip's folder, whole. A link is never followed, and nothing but a clip's folder is taken. */
async function removeFolder(id: string): Promise<void> {
  if (!(await isFolder(id))) return;
  // (Windows: a video somebody is watching lets go within a moment)
  await rm(folder(id), { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
}

/** A save that failed leaves nothing behind. */
export async function dropUnfinished(id: string): Promise<void> {
  await removeFolder(id).catch((e) => console.error(`clips: the unfinished folder ${id} stays until the next start:`, (e as Error).message));
}

/** Delete a clip: its description first, so it is gone from the list and its link is dead at once, then the
 *  videos. Were one of them held open for longer, its folder goes at the next start (it has no description). */
export async function deleteClipFiles(id: string): Promise<boolean> {
  if (!(await readClip(id))) return false;
  await unlink(path.join(folder(id), DESCRIPTION));
  forget(id);
  await dropUnfinished(id);
  return true;
}

/** Its picture for the list, beside its videos (lib/clip-still.ts). */
export const CLIP_STILL = "still.jpg";

/** A clip that stays: whose it is and what it takes. */
type Held = { id: string; by: string; bytes: number };

/** Take clips away until all that are left fit into `room` bytes: each time the oldest of whoever holds the most. By age
 *  alone one account that saves and saves pushed out everybody else's too, a referee's clip of an incident among them
 *  (2026-12-24); this way it loses its own as soon as it holds the most. With one person's clips it is the oldest of all.
 *  `held`: the newest first. */
async function makeRoom(held: Held[], room: number): Promise<number> {
  let gone = 0;
  while (held.reduce((sum, c) => sum + c.bytes, 0) > room) {
    const share = new Map<string, number>();
    for (const c of held) share.set(c.by, (share.get(c.by) ?? 0) + c.bytes);
    const most = Math.max(...share.values());
    const [oldest] = held.splice(held.findLastIndex((c) => share.get(c.by) === most), 1);
    // (one that cannot be removed now is left for the next time: nobody else's goes in its place)
    if (await deleteClipFiles(oldest.id).catch((e) => console.error(`clips: ${oldest.id} not removed:`, (e as Error).message))) gone++;
  }
  return gone;
}

/** Take away what a crash left, the clips older than `keepDays`, and what is too much for `keepGb` of all of them
 *  together (null = no such limit). Never throws. */
export async function cleanClips(keepDays: number | null, keepGb: number | null = null): Promise<void> {
  const now = Date.now();
  const unfinished: string[] = [];
  const held: Held[] = [];
  let old = 0;
  for (const id of await ids()) {
    try {
      const doc = await readClip(id);
      if (doc) {
        if (keepDays !== null && now - doc.createdAt.getTime() > keepDays * DAY_MS) {
          if (await deleteClipFiles(id)) old++;
        } else held.push({ id, by: doc.createdBy, bytes: doc.cameras.reduce((sum, c) => sum + c.bytes, 0) });
        continue;
      }
      // (a description that is there but cannot be read is somebody's to look at, not a crash's leftover)
      if (await stat(path.join(folder(id), DESCRIPTION)).catch(() => null)) continue;
      const st = await lstat(folder(id));
      if (st.isDirectory() && now - st.mtimeMs > UNFINISHED_MS) unfinished.push(id);
    } catch (e) {
      console.error(`clips: ${id} not looked at:`, (e as Error).message);
    }
  }
  if (unfinished.length > TOO_MANY_UNFINISHED) {
    console.error(`clips: ${unfinished.length} folders in ${clipsDir()} have no ${DESCRIPTION}: left as they are (a database site's clips?)`);
  } else {
    for (const id of unfinished) await dropUnfinished(id);
    if (unfinished.length) console.log(`clips: removed ${unfinished.length} unfinished`);
  }
  if (old) console.log(`clips: removed ${old} older than ${keepDays} days`);
  const over = keepGb === null ? 0 : await makeRoom(held, keepGb * 1e9);
  if (over) console.log(`clips: removed ${over}, the oldest of whoever had the most: all of them together may take ${keepGb} GB`);
}

/** After a save: is there still room for all of them? A few seconds later, once for a handful of saves (every
 *  description is read for it). */
export function clipsGrew(): void {
  const k = known();
  if (!k.keep || k.keep[1] === null || k.soon) return;
  k.soon = setTimeout(() => {
    k.soon = undefined;
    void cleanClips(...k.keep!);
  }, 3000);
  k.soon.unref();
}

/** At the start and once a day (instrumentation.ts, club mode only). */
export function keepClipsClean(keepDays: number | null, keepGb: number | null): void {
  const k = known();
  if (k.timer) return;
  k.keep = [keepDays, keepGb];
  k.timer = setInterval(() => void cleanClips(keepDays, keepGb), DAY_MS);
  k.timer.unref();
  void cleanClips(keepDays, keepGb);
}
