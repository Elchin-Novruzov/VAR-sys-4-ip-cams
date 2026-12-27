import { execFile } from "node:child_process";
import { rename, stat, unlink } from "node:fs/promises";
import { constants, setPriority } from "node:os";
import path from "node:path";
import { CLIP_STILL } from "./clip-files";
import { clipFilePath } from "./clips";
import { ffmpegBin } from "./thumbs";
import type { ClipDoc } from "./types";

/**
 * One picture of a saved clip, for its card in the list (2026-12-26: a page of clips showed the same sign twelve times). Made when somebody first
 * looks, kept beside the clip's videos, and gone with them (lib/clips.ts deleteClip; in the club the whole folder goes). One ffmpeg at a
 * time and at the lowest priority: a list of two hundred is no reason to disturb a recording.
 */
const WIDTH = 480;
/** Where in the clip: a rally is saved for its end. */
const PART = 0.7;
const MAX_MS = 8000;

const G = globalThis as unknown as { __padelClipStills?: { last: Promise<unknown>; work: Map<string, Promise<string | null>> } };
const line = (G.__padelClipStills ??= { last: Promise.resolve(), work: new Map() });

/** The picture's file, or null when none can be made. */
export async function clipStill(clip: ClipDoc): Promise<string | null> {
  const cam = clip.cameras.find((c) => c.bytes > 0) ?? clip.cameras[0];
  const film = cam && clipFilePath(clip, cam.path);
  if (!film) return null;
  const file = path.join(path.dirname(film), CLIP_STILL);
  if (await stat(file).catch(() => null)) return file;
  const had = line.work.get(file);
  if (had) return had;
  const work = line.last.then(() => make(film, file, clip.durationSec * PART));
  line.last = work;
  line.work.set(file, work);
  void work.then((made) => (made ? line.work.delete(file) : setTimeout(() => line.work.delete(file), 60_000).unref()));
  return work;
}

async function make(film: string, file: string, at: number): Promise<string | null> {
  const part = `${file}.part`;
  const ok = await new Promise<boolean>((done) => {
    const p = execFile(
      ffmpegBin(),
      ["-hide_banner", "-loglevel", "error", "-nostdin", "-threads", "1", "-ss", at.toFixed(2), "-i", film, "-frames:v", "1", "-vf", `scale=${WIDTH}:-2`, "-q:v", "5", "-f", "mjpeg", "-y", part],
      { timeout: MAX_MS, windowsHide: true },
      (e) => done(!e),
    );
    try {
      if (p.pid) setPriority(p.pid, constants.priority.PRIORITY_LOW);
    } catch {
      // (gone already)
    }
  });
  try {
    if (!ok || !(await stat(part)).size) throw new Error("no picture");
    await rename(part, file);
    return file;
  } catch {
    await unlink(part).catch(() => {});
    return null;
  }
}
