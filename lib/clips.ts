import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ObjectId } from "mongodb";
import { getDb } from "./mongodb";
import { getCourt } from "./courts";
import { fetchRecording } from "./mediamtx";
import { FIRST_READ_MS, knownOffsets } from "./offsets";
import type { ClipDoc, SerializedClip } from "./types";

export function clipsDir() {
  const d = process.env.CLIPS_DIR ?? "clips";
  return path.isAbsolute(d) ? d : path.join(/* turbopackIgnore: true */ process.cwd(), d);
}

/** Absolute path of one camera's file inside a clip, or undefined if that
 *  camera is not part of the clip. Only doc data is used to build the path,
 *  so a request cannot escape the clips directory. */
export function clipFilePath(clip: ClipDoc, cameraPath: string): string | undefined {
  const cam = clip.cameras.find((c) => c.path === cameraPath);
  if (!cam || !clip._id) return undefined;
  return path.join(clipsDir(), clip._id.toHexString(), cam.file);
}

/** A share link works this many days from the save, as the court website's player links do (court_web/players.py
 *  LINK_DAYS). The clip itself stays for the staff, under Clips. */
const SHARE_DAYS = 30;

function shareUntil(c: ClipDoc): Date {
  return new Date(c.createdAt.getTime() + SHARE_DAYS * 86_400_000);
}

export type CreateClipInput = {
  courtSlug: string;
  start: Date;
  durationSec: number;
  label: string;
  createdBy: string;
};

/** Cut the same time range out of every camera of the court and keep it.
 *  The rolling buffer deletes itself after a few hours; a saved clip does not. */
export async function createClip(input: CreateClipInput): Promise<ClipDoc> {
  const court = await getCourt(input.courtSlug);
  if (!court) throw new Error("unknown court");

  const _id = new ObjectId();
  const dir = path.join(clipsDir(), _id.toHexString());
  await mkdir(dir, { recursive: true });

  const cameras: ClipDoc["cameras"] = [];
  // Cut once and kept for good, so with no offsets read yet this waits for the database as long as a first read
  // after a start may take, also after an earlier read failed (a replay poll waits that long only for the very
  // first): a clip cut at offset 0 shows an aligned camera off by its offset for ever. The clip needs the database
  // anyway; only when it does not answer in that time is the clip cut without corrections.
  const offsets = (await knownOffsets(FIRST_READ_MS)) ?? {};
  for (const cam of court.cameras) {
    // The moment is on the court clock; each camera's own recording times are
    // that minus its offset (lib/offsets.ts), so every file shows the same moment.
    const camStart = new Date(input.start.getTime() - (offsets[cam.path] ?? 0));
    // Plain MP4 rather than fMP4: it downloads and shares cleanly from any player.
    const res = await fetchRecording(cam.path, camStart, input.durationSec, "mp4");
    if (!res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0) continue;
    const file = `${cam.path}.mp4`;
    await writeFile(path.join(dir, file), buf);
    cameras.push({ path: cam.path, label: cam.label, file, bytes: buf.byteLength });
  }
  if (cameras.length === 0) throw new Error("nothing recorded at that time");

  const doc: ClipDoc = {
    _id,
    courtSlug: input.courtSlug,
    label: input.label.trim() || "Saved moment",
    start: input.start,
    durationSec: input.durationSec,
    cameras,
    createdBy: input.createdBy,
    createdAt: new Date(),
    shareToken: randomBytes(12).toString("base64url"),
  };
  const db = await getDb();
  await db.collection<ClipDoc>("clips").insertOne(doc);
  return doc;
}

export async function listClips(limit = 200): Promise<ClipDoc[]> {
  const db = await getDb();
  return db.collection<ClipDoc>("clips").find({}, { sort: { createdAt: -1 }, limit }).toArray();
}

export async function countClips(): Promise<number> {
  const db = await getDb();
  return db.collection<ClipDoc>("clips").countDocuments();
}

export async function getClip(id: string): Promise<ClipDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  return db.collection<ClipDoc>("clips").findOne({ _id: new ObjectId(id) });
}

/** The clip of a share link; null when the token is unknown or its time is over. */
export async function getClipByToken(token: string): Promise<ClipDoc | null> {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) return null;
  const db = await getDb();
  const clip = await db.collection<ClipDoc>("clips").findOne({ shareToken: token });
  return clip && shareUntil(clip).getTime() > Date.now() ? clip : null;
}

export function serializeClip(c: ClipDoc): SerializedClip {
  return {
    id: c._id!.toHexString(),
    courtSlug: c.courtSlug,
    label: c.label,
    start: c.start.toISOString(),
    durationSec: c.durationSec,
    cameras: c.cameras.map(({ path: p, label, bytes }) => ({ path: p, label, bytes })),
    createdBy: c.createdBy,
    createdAt: c.createdAt.toISOString(),
    shareToken: c.shareToken,
    shareUntil: shareUntil(c).toISOString(),
  };
}
