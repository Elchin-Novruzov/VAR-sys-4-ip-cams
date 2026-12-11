/** Runs once when the server starts. Keeps the replay index of every camera
 *  (lib/recordings.ts keepIndexWarm) up to date in the background, so the
 *  first person to open a replay page does not wait for recordings to be
 *  read, and reads the Align offsets once (lib/offsets.ts) so that page does
 *  not wait for the database either.
 *
 *  Nothing here is awaited: Next holds every request until register()
 *  returns, and awaiting the first build of a full 4 h buffer (six cameras,
 *  ~5,800 files) blanked the whole site for 5-15 s after each deploy, login
 *  and live included. The replay routes wait for their own camera's build. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  void (async () => {
    const [{ getCourts }, { keepIndexWarm }, { getOffsets }] = await Promise.all([
      import("./lib/courts"),
      import("./lib/recordings"),
      import("./lib/offsets"),
    ]);
    keepIndexWarm(async () => (await getCourts()).flatMap((c) => c.cameras.map((cam) => cam.path)));
    await getOffsets();
  })().catch((e) => console.error("[replay] start-up warm-up failed:", e));
}
