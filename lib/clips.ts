import { randomBytes } from "node:crypto";
import { lstat, mkdir, rmdir, unlink } from "node:fs/promises";
import path from "node:path";
import { ObjectId } from "mongodb";
import { describeTakes, type Take } from "./clip-clock";
import { cutFilm } from "./clip-film";
import { clipKeepDays, clubMode } from "./club-mode";
import { CLIP_STILL, clipsDir, clipsGrew, deleteClipFiles, describeClip, dropUnfinished, listClipFiles, readClip, readClipByToken, screenSavesSince } from "./clip-files";
import { getDb } from "./mongodb";
import { getCourt, getCourts } from "./courts";
import type { Lang } from "./i18n/langs";
import { camLabel, translateKnown } from "./i18n/translate";
import { FIRST_READ_MS, knownOffsets } from "./offsets";
import { byClubClock, fmtDateTime } from "./time";
import type { ClipDoc, SerializedClip, SessionRole } from "./types";

/** The videos of a clip are files under CLIPS_DIR/<id>/ everywhere. What describes it (the label, the time, the share
 *  link) is a document of the database, or on a court's own computer the clip.json beside the videos
 *  (lib/club-mode.ts, lib/clip-files.ts). */
export { clipsDir };

/** Absolute path of one camera's file inside a clip, or undefined if that
 *  camera is not part of the clip. Only doc data is used to build the path,
 *  so a request cannot escape the clips directory. */
export function clipFilePath(clip: ClipDoc, cameraPath: string): string | undefined {
  const cam = clip.cameras.find((c) => c.path === cameraPath);
  if (!cam || !clip._id) return undefined;
  return path.join(clipsDir(), clip._id.toHexString(), cam.file);
}

/** What one of its videos is called on the phone it is downloaded to: what the clip is, the court, when, and the camera
 *  when there are several. With the club's own letters; only the signs no file name may have are left out, and half an
 *  emoji (a label is cut at 80 letters), which no header can carry. */
export async function clipFileName(clip: ClipDoc, camera: string, lang: Lang): Promise<string> {
  const court = (await getCourt(clip.courtSlug))?.name ?? clip.courtSlug;
  const when = fmtDateTime(byClubClock(clip.start.getTime(), clubMode())).slice(0, 16).replace(":", "-");
  const cam = clip.cameras.length > 1 ? camLabel(lang, clip.cameras.find((c) => c.path === camera)?.label ?? camera) : "";
  return videoName([translateKnown(lang, clip.label), court, when, cam]);
}

/** A video's file name out of its parts. */
export function videoName(parts: (string | null | undefined)[]): string {
  const name = parts.filter(Boolean).join(", ");
  return `${name.replace(/[\p{Cc}\p{Cf}\p{Cs}"*/:<>?\\|]+/gu, " ").replace(/\s+(?=,|$)/g, "").replace(/\s+/g, " ").trim()}.mp4`;
}

/** A share link works this many days from the save, as the court website's player links do (court_web/players.py
 *  LINK_DAYS). The clip itself stays for the staff, under Clips. */
const SHARE_DAYS = 30;
const DAY_MS = 86_400_000;

/** When a clip goes by itself at the latest (club mode with CLIP_KEEP_DAYS; earlier when the clips' room is full,
 *  CLIP_KEEP_GB: the pages say "at the latest"), or null. */
function goesAt(c: ClipDoc): Date | null {
  const days = clipKeepDays();
  return days === null ? null : new Date(c.createdAt.getTime() + days * DAY_MS);
}

function shareUntil(c: ClipDoc): Date {
  const link = c.createdAt.getTime() + SHARE_DAYS * DAY_MS;
  return new Date(Math.min(link, goesAt(c)?.getTime() ?? link));
}

export type CreateClipInput = {
  courtSlug: string;
  start: Date;
  durationSec: number;
  /** The moment it is for, when the one who saves says it: was that not recorded, the clip says so. */
  at?: Date;
  label: string;
  createdBy: string;
  /** from the court's own touch screen (club mode) */
  screen?: boolean;
};

/** Cut the same time range out of every camera of the court and keep it: what each of them recorded of it, without
 *  the sound (lib/clip-film.ts). The rolling buffer deletes itself after a few hours; a saved clip does not. */
export async function createClip(input: CreateClipInput): Promise<ClipDoc> {
  const _id = new ObjectId();
  try {
    return await cut(input, _id);
  } catch (e) {
    // A save that failed leaves nothing behind: in the club the files are the only record, on our server nobody would ever find
    // them again. (There the database may have taken the clip and only its answer was lost.)
    if (!clubMode()) void getDb().then((db) => db.collection<ClipDoc>("clips").deleteOne({ _id })).catch(() => {});
    await dropUnfinished(_id.toHexString());
    throw new Error(plain(e));
  }
}

async function cut(input: CreateClipInput, _id: ObjectId): Promise<ClipDoc> {
  const court = await getCourt(input.courtSlug);
  if (!court) throw new Error("unknown court");

  const dir = path.join(clipsDir(), _id.toHexString());
  await mkdir(dir, { recursive: true });

  // Cut once and kept for good, so with no offsets read yet this waits for the database as long as a first read
  // after a start may take, also after an earlier read failed (a replay poll waits that long only for the very
  // first): a clip cut at offset 0 shows an aligned camera off by its offset for ever. The clip needs the database
  // anyway; only when it does not answer in that time is the clip cut without corrections.
  const offsets = (await knownOffsets(FIRST_READ_MS)) ?? {};
  const from = input.start.getTime();
  const to = from + input.durationSec * 1000;
  const cameras: ClipDoc["cameras"] = [];
  const takes: Take[] = [];
  for (const cam of court.cameras) {
    // The moment is on the court clock; each camera's own recording times are
    // that minus its offset (lib/offsets.ts), so every file shows the same moment.
    const own = offsets[cam.path] ?? 0;
    const file = `${cam.path}.mp4`;
    const film = await cutFilm(cam.path, from - own, to - own, (input.at?.getTime() ?? (from + to) / 2) - own, path.join(dir, file));
    cameras.push({ path: cam.path, label: cam.label, file, bytes: film?.bytes ?? 0 });
    takes.push({
      label: cam.label,
      line: cam.group === "detector",
      has: (film?.has ?? []).map(([a, b]) => [a + own, b + own]),
      until: film ? film.until + own : to,
    });
  }
  const clip = describeTakes({ from, to, at: input.at?.getTime() }, takes);
  if (!clip) throw new Error("nothing recorded at that time");

  const doc: ClipDoc = {
    _id,
    courtSlug: input.courtSlug,
    label: input.label.trim() || "Saved moment",
    // (what it really shows: with a hole at its beginning it starts later, with one in it it is shorter)
    start: new Date(clip.start),
    durationSec: clip.durationSec,
    cameras: cameras.map((c, i) => ({ ...c, ...(clip.has[i] ? { has: clip.has[i] } : {}) })).filter((c) => c.bytes > 0),
    createdBy: input.createdBy,
    createdAt: new Date(),
    shareToken: randomBytes(12).toString("base64url"),
    ...(clip.missing ? { missing: clip.missing } : {}),
    ...(input.screen ? { screen: true } : {}),
  };
  if (clubMode()) {
    await describeClip(doc);
    clipsGrew();
    return doc;
  }
  const db = await getDb();
  await db.collection<ClipDoc>("clips").insertOne(doc);
  return doc;
}

/** Why a save failed, in words a person at the court can use (translated by their English text, `err.` in
 *  lib/i18n/dict/shell.ts); the rest goes to the log. */
function plain(e: unknown): string {
  const err = e as NodeJS.ErrnoException;
  const message = err?.message ?? String(e);
  if (message === "nothing recorded at that time") return message;
  console.error("clips: not saved:", e);
  if (err?.code === "ENOSPC") return "the disk is full";
  return "the clip could not be saved";
}

/** Whose clips somebody sees: staff and admins all of them (null), a player his own, as `createdBy` names him. */
export type Owner = string[] | null;
export function clipsOf(user: { id?: string | null; email?: string | null; role?: SessionRole } | undefined): Owner {
  return user?.role === "admin" || user?.role === "staff" ? null : [user?.email, user?.id].filter((x): x is string => !!x);
}

/** How long clips stay on a court's own screen when nobody knows when the game began. */
const SCREEN_CLIPS_MS = 3 * 3_600_000;

/** What the list on a court's own screen may show at all: this court's clips of the last hours, never the ones of the groups before
 *  (components/screen-clips.tsx takes the running game's out of them). */
export async function screenClips(court: string, of: Owner): Promise<ClipDoc[]> {
  const from = Date.now() - SCREEN_CLIPS_MS;
  return (await listClips(60, undefined, of)).filter((c) => c.courtSlug === court && c.createdAt.getTime() > from);
}

/** The newest clips of `of`; with `before` (the id of the last one shown) the ones that come after it in this list. */
export async function listClips(limit = 200, before?: string, of: Owner = null): Promise<ClipDoc[]> {
  if (clubMode()) return listClipFiles(limit, before, of);
  const clips = (await getDb()).collection<ClipDoc>("clips");
  const last = before ? new ObjectId(before) : null;
  // (one that was deleted meanwhile: the time in its id)
  const at = last && ((await clips.findOne({ _id: last }))?.createdAt ?? last.getTimestamp());
  return clips.find({ ...(at ? { createdAt: { $lt: at } } : {}), ...(of ? { createdBy: { $in: of } } : {}) }, { sort: { createdAt: -1 }, limit }).toArray();
}

export async function countClips(): Promise<number> {
  const db = await getDb();
  return db.collection<ClipDoc>("clips").countDocuments();
}

/** The clip `id` for somebody who sees the clips of `of`: another one's is none. */
export async function getClipFor(id: string, of: Owner): Promise<ClipDoc | null> {
  const clip = await getClip(id);
  return clip && (!of || of.includes(clip.createdBy)) ? clip : null;
}

async function getClip(id: string): Promise<ClipDoc | null> {
  if (clubMode()) return readClip(id);
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  return db.collection<ClipDoc>("clips").findOne({ _id: new ObjectId(id) });
}

/** The clip of a share link; null when the token is unknown or its time is over. */
export async function getClipByToken(token: string): Promise<ClipDoc | null> {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) return null;
  const clip = clubMode() ? await readClipByToken(token) : await (await getDb()).collection<ClipDoc>("clips").findOne({ shareToken: token });
  return clip && shareUntil(clip).getTime() > Date.now() ? clip : null;
}

/** Delete a saved clip for good: what describes it first, so it is out of the list and its link is dead at once, then
 *  its videos. False when there is no such clip. Staff and admins only (app/api/clips/[id]). */
export async function deleteClip(id: string): Promise<boolean> {
  if (!/^[0-9a-f]{24}$/.test(id)) return false;
  if (clubMode()) return deleteClipFiles(id);
  const clip = await getClip(id);
  if (!clip) return false;
  const db = await getDb();
  await db.collection<ClipDoc>("clips").deleteOne({ _id: clip._id });
  // only the files this clip names, in its own folder, and then the folder when nothing else is in it
  const dir = path.join(clipsDir(), id);
  try {
    if ((await lstat(dir)).isDirectory()) {
      for (const cam of clip.cameras) await unlink(path.join(dir, path.basename(cam.file)));
      await unlink(path.join(dir, CLIP_STILL)).catch(() => {}); // (nobody has looked at the list yet)
      await rmdir(dir);
    }
  } catch (e) {
    console.error(`clips: ${id} is deleted, but its files are not all gone:`, (e as Error).message);
  }
  return true;
}

/** The longest clip, in seconds: a minute for everybody, two for the club's staff (a save cuts it out of every camera of the
 *  court, up to ten videos). */
export const CLIP_MAX_S = { all: 60, staff: 120 };

/** The court's own touch screen may save this many clips an hour: players use it without a login, and every clip is up to
 *  six videos on the court computer's disk. */
const SCREEN_CLIPS_AN_HOUR = 30;
const HOUR_MS = 3_600_000;
/** When each court's screen saved, the last hour's; read back from the clips after a start. */
const G = globalThis as unknown as { __padelScreenSavesV1?: Map<string, Promise<number[]>>; __padelSavesV1?: Map<string, Promise<ClipDoc>> };

/** One save is one clip, also when its answer was lost on the way: a browser asks again by itself when an old connection
 *  breaks before the answer, and so does the person. The page sends the same number with every try (`key`: whose, and that
 *  number), and what the first one made, or is still making, is the answer to the next ones, for ten minutes. A save that
 *  failed is forgotten: the next try is a new one. */
export function saveOnce(key: string | null, save: () => Promise<ClipDoc>): Promise<ClipDoc> {
  if (!key) return save();
  const all = (G.__padelSavesV1 ??= new Map());
  const had = all.get(key);
  if (had) return had;
  const work = save();
  all.set(key, work);
  const forget = () => all.delete(key);
  work.then(() => setTimeout(forget, 600_000).unref(), forget);
  return work;
}

/** Take one of the screen's saves of this hour: true, or false when they are used up. `giveBack` after a save that
 *  failed. (No await between the count and the note: ten taps at once are ten saves.) */
export async function takeScreenSave(court: string): Promise<{ ok: boolean; giveBack: () => void }> {
  const all = (G.__padelScreenSavesV1 ??= new Map());
  let list = all.get(court);
  if (!list) all.set(court, (list = screenSavesSince(court, Date.now() - HOUR_MS).catch(() => [])));
  const saves = await list;
  const now = Date.now();
  for (let i = saves.length - 1; i >= 0; i--) if (now - saves[i] >= HOUR_MS) saves.splice(i, 1);
  if (saves.length >= SCREEN_CLIPS_AN_HOUR) return { ok: false, giveBack: () => {} };
  saves.push(now);
  return {
    ok: true,
    giveBack: () => {
      const i = saves.indexOf(now);
      if (i >= 0) saves.splice(i, 1);
    },
  };
}

/** The clips as the pages show them, with the names of their courts (of one that is gone, the short name). */
export async function serializeClips(clips: ClipDoc[]): Promise<SerializedClip[]> {
  const courts = await getCourts().catch(() => []);
  return clips.map((c) => {
    const goes = goesAt(c);
    return {
      id: c._id!.toHexString(),
      courtSlug: c.courtSlug,
      court: courts.find((court) => court.slug === c.courtSlug)?.name ?? c.courtSlug,
      label: c.label,
      start: c.start.toISOString(),
      durationSec: c.durationSec,
      cameras: c.cameras.map(({ path: p, label, bytes, has }) => ({ path: p, label, bytes, ...(has ? { has } : {}) })),
      ...(c.missing ? { missing: c.missing } : {}),
      createdBy: c.createdBy,
      createdAt: c.createdAt.toISOString(),
      shareToken: c.shareToken,
      shareUntil: shareUntil(c).toISOString(),
      ...(goes ? { goesAt: goes.toISOString() } : {}),
    };
  });
}
