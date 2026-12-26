import { clipKeepDays, clipKeepGb, clubMode } from "./lib/club-mode";
import { canFall } from "./lib/node-version";

/** Runs once when the server starts. Keeps the replay index of every camera
 *  (lib/recordings.ts keepIndexWarm) up to date in the background, so the
 *  first person to open a replay page does not wait for recordings to be
 *  read; makes a small JPEG of every recorded keyframe as it comes (lib/thumbs.ts
 *  keepThumbsMade: the replay's previews while the bar is dragged or a jump
 *  downloads; THUMBS=0 turns it off); and reads the Align offsets once
 *  (lib/offsets.ts) so that page does not wait for the database either.
 *
 *  Nothing here is awaited: Next holds every request until register()
 *  returns, and awaiting the first build of a full 4 h buffer (six cameras,
 *  ~5,800 files) blanked the whole site for 5-15 s after each deploy, login
 *  and live included. The replay routes wait for their own camera's build. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  void (async () => {
    const [{ getCourts }, { keepIndexWarm }, { getOffsets }, { keepThumbsMade }] = await Promise.all([
      import("./lib/courts"),
      import("./lib/recordings"),
      import("./lib/offsets"),
      import("./lib/thumbs"),
    ]);
    keepIndexWarm(async () => (await getCourts()).flatMap((c) => c.cameras.map((cam) => cam.path)));
    // its first pass waits 10 s, for the index's first build; then a pass every 5 s at the lowest priority
    keepThumbsMade();
    // the videos of finished games that their players asked for: what a restart broke off goes on, what is over goes
    (await import("./lib/games")).keepGames();
    await getOffsets();
  })().catch((e) => console.error("[replay] start-up warm-up failed:", e));

  // On a court's own computer (club mode, lib/club-mode.ts) this site also looks after its files: what a crash or an
  // earlier run left goes now, clips older than CLIP_KEEP_DAYS, and the
  // oldest beyond CLIP_KEEP_GB, now and once a day.
  if (clubMode()) {
    // Such an end leaves nothing in this log, so the reason is said beforehand. (`process` as a whole: the build also
    // reads this file for a runtime without a version, and would warn.)
    const node = process;
    if (canFall(node)) console.warn(`[node] ${node.version} can end by itself on Windows: this site needs Node 24.16 or newer`);
    void (async () => {
      const [{ keepClipsClean }, { emptyDrawn }] = await Promise.all([import("./lib/clip-files"), import("./lib/drawn")]);
      keepClipsClean(clipKeepDays(), clipKeepGb());
      await emptyDrawn();
    })().catch((e) => console.error("[clips] start-up clean-up failed:", e));
  }
}
