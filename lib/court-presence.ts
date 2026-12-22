import { opendir, readdir } from "node:fs/promises";
import path from "node:path";
import { mediamtxStatus } from "./mediamtx";
import { recordingsDir } from "./recordings";
import type { CameraConfig, CourtConfig } from "./types";

/** What the site knows of a camera: streaming now; not streaming but with video
 *  still in the buffer; published once, with nothing left in the buffer
 *  (MediaMTX leaves the empty folder behind); or never connected (no folder). */
export type CameraSeen = "live" | "recorded" | "gone" | "never";

async function onDisk(dir: string, rootReadable: boolean): Promise<CameraSeen> {
  try {
    for await (const e of await opendir(dir)) if (e.name.endsWith(".mp4")) return "recorded"; // leaving closes it
    return "gone";
  } catch (e) {
    // no folder = never published. A buffer that cannot be read says nothing about the camera: it is not
    // called "never", so nobody loses a Replay button over a missing mount
    return (e as NodeJS.ErrnoException).code === "ENOENT" && rootReadable ? "never" : "recorded";
  }
}

export async function camerasSeen(cameras: CameraConfig[], publishing: string[]): Promise<Map<string, CameraSeen>> {
  const root = recordingsDir();
  const rootReadable = await readdir(root).then(
    () => true,
    () => false,
  );
  return new Map(
    await Promise.all(
      cameras.map(async (c) => {
        const seen = publishing.includes(c.path) ? "live" : await onDisk(path.join(root, c.path), rootReadable);
        return [c.path, seen] as const;
      }),
    ),
  );
}

/** No camera of the court has ever published: its Live and Replay pages have nothing to show. */
export async function neverConnected(court: CourtConfig): Promise<boolean> {
  const { publishing } = await mediamtxStatus();
  const seen = await camerasSeen(court.cameras, publishing);
  return court.cameras.every((c) => seen.get(c.path) === "never");
}
