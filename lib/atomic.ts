import { open, rename, unlink, writeFile } from "node:fs/promises";

let n = 0;
const besides = (file: string) => `${file}.${process.pid}.${Date.now()}.${n++}.tmp`;

/**
 * Write a file whole: under a temporary name beside it, then a rename, so a reader never sees half a file. On
 * Windows a rename over a file somebody is reading at that moment fails (EPERM, EACCES, EBUSY); then the file is
 * written in place, which a reader may meet half written: the readers of these files (drawings, marks) take that as
 * "not there yet" and look again seconds later.
 */
export async function writeAtomic(file: string, data: string | Uint8Array): Promise<void> {
  const tmp = besides(file);
  try {
    await writeFile(tmp, data);
    try {
      await rename(tmp, file);
      return;
    } catch {
      await writeFile(file, data);
    }
  } catch (e) {
    await unlink(tmp).catch(() => {});
    throw e;
  }
  await unlink(tmp).catch(() => {});
}

/** How long a refused rename is tried again: a reader or the virus scanner lets go within milliseconds. */
const RENAME_TRIES_MS = [10, 25, 50, 100, 200, 400, 800];

/**
 * The same for a file that is written once in a while and must never be half there, not even after a power cut (a
 * clip's description, the cameras' corrections): on the disk before it gets its name, the rename tried again for a
 * second and a half, and then an error rather than a write in place. The old file stays as it was on any failure.
 */
export async function writeSafely(file: string, data: string | Uint8Array): Promise<void> {
  const tmp = besides(file);
  try {
    const h = await open(tmp, "w");
    try {
      await h.writeFile(data);
      await h.sync();
    } finally {
      await h.close();
    }
    for (const wait of [...RENAME_TRIES_MS, -1]) {
      try {
        await rename(tmp, file);
        return;
      } catch (e) {
        if (wait < 0 || !["EPERM", "EACCES", "EBUSY"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e;
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  } catch (e) {
    await unlink(tmp).catch(() => {});
    throw e;
  }
}
