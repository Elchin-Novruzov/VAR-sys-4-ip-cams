# Replay and recordings: what is wrong, and what to change (plan, 2026-12-12)

For the owner and for whoever builds it. Inputs:
- the four research notes in this folder: `vod-instant-start-and-seek.md`, `realtime-live-and-multicam-replay.md`,
  `browser-fast-start-and-seek.md`, `own-code-trace.md`;
- the project's own measurements: `var-replay/COMMIT_LOG.md` 2026-12-11 (the measurement table),
  `padel_analytics/inout/COMMIT_LOG.md` 2026-12-04 and 2026-12-11 (5), and `ops/court_2026-12-08/USAGE_REPORT.md`;
- a read of the code. Nothing was built, run or changed while writing this.

Labels: **MEASURED** = a number in the project's logs. **EST.** = arithmetic from those numbers, still to be measured.

Repo paths are relative to `c:\Users\Admin\Desktop\padel`.

---------------------------------------------------------------------------------------------------------------

## 0. In one screen

**Why it feels slow.** Four causes. The hard disk is behind only one of them.

1. **Nothing shows until full-quality video arrives.**
   - Every tile waits for a whole full-quality GOP. That is ~0.5 MB per camera; a club camera's keyframe alone is 350 KB.
   - Meanwhile the screen shows the wrong moment: the old picture under a spinner, and nothing new while you drag the bar.
   - YouTube, Apple, Netflix, Roku and Twitch show a small keyframe image at once, then the sharp frame.
   - Video calls and pro replay (EVS, the NFL's Hawk-Eye tablets) never send a full stream to a small tile.
2. **"Instant replay" reloads a page.**
   - It throws away the live players, which hold exactly the seconds you asked for.
   - It then starts six cold players.
   - It lands near the recordings' edge, not at the frame you were looking at.
   - YouTube Live rewinds inside the same player.
3. **The court tablet's replay is drawn after the tap.**
   - A new process re-reads the whole game's CSVs and ~75 MB of 120 fps MJPEG, then encodes.
   - In a busy game it can wait 2 minutes and fail.
   - Platforms encode at ingest: a tap only moves bytes.
4. **The replay console fetches more than it shows.**
   - It fetches lookahead nobody watches, and makes round trips one after another.
   - It rebuilds hidden cameras from scratch, and prefetches nothing.

**Is the hard disk the bottleneck?**
- **The VAR website: no.** The VPS serves it.
  - On the local test rig the disk did cost 0.4–3.4 s per jump (measured 10 Dec).
  - That rig's VAR moved to the C: SSD on 11 Dec.
- **The court PC's one-tap replays, moments and 120 fps view: yes, in part.**
  - A replay takes ~3 s fresh from the D: hard disk, ~1.5 s from memory.
  - A moment reads ~1 GB.
  - A game writes ~64 MB/s to the same disk.
- Step 0 (§2) measures this on a game copied to the SSD. Item #3 takes the disk off the tap path whatever Step 0 shows.

**Top 5 to do now**, ranked by what a tablet or phone user feels, then by effort:

| # | Change | Area | Effort |
|---|---|---|---|
| 1 | Instant replay rewinds the players already on screen; "Replay" opens where you are | VAR live page | medium |
| 2 | A picture at once: keyframe previews on every jump, opening and drag | VAR replay + VPS job | medium |
| 3 | Court-tablet replays ready before the tap (pre-render at the call, a warm worker, GPU encode, push, contact frame first) | court PC | medium |
| 4 | Stop fetching what nobody looks at (lookahead, preload, hidden cameras, prefetch, stuck states, hls.js 1.7.5) | VAR replay console | small |
| 5 | Tile-sized streams in the grid and full quality where someone looks, the club cameras' sub stream first | relay + VPS + console | large; club side needs the owner |

**Targets.** Six cameras on a tablet. "20" and "10" mean 20 Mbit/s and 10 Mbit/s lines with 90 ms RTT, as in the 11 Dec harness.

| Action | Today (MEASURED 11 Dec, 60 fps copies) | After #1–#4 (EST.) | With #5 too (EST.) |
|---|---|---|---|
| Instant replay −10 / −30 s from live | a page change: 0.9 s LAN, 2.3 s on 20, 4–10 s on 10 | ≤ 0.3 s, 0 bytes, counted from the frame on screen | same |
| Dragging the bar | no new picture until release | thumbnail under the finger in ≤ 0.1–0.2 s | same |
| Paused jump / −10 s: first picture on every tile | 0.25 s LAN, 1.5–1.6 s on 20, 2.8–3.3 s on 10 | ≤ 0.2 s (preview) | same |
| Paused jump / −10 s: exact sharp frame | as above; 4.2–5.3 MB moved | ~1.1–1.3 s on 20, ≤ 3.2 MB | ~0.4–0.6 s on 20, ≤ 1 MB |
| Opening the replay | 0.9 s LAN, 2.3 s on 20 (7.5 MB), 4.1–9.7 s on 10 | previews ≤ 0.5 s; sharp ~1.7–1.9 s on 20 | sharp ~0.8–1 s on 20 |
| Playing six cameras | needs 21–25 Mbit/s; a 10 Mbit/s line stalls | same | ~4–6 Mbit/s |
| Court-tablet one-tap replay | 1.5–1.6 s from memory, ~3 s from D:, 3.8–5.6 s in the simulation; can fail at 120 s in a busy game | ≤ 0.5 s when pre-rendered; the contact frame ≤ 0.2 s always | same |
| Moment (17 s, every camera) | ~13.5 s; the QR page must be reloaded by hand | ≥ 2 s faster; the page refreshes itself | same |
| 120 fps view after a pause | EST. 4.5–7 s | EST. 3–4.5 s | same |

Yardsticks from the research:
- 0.1 s feels instant, and 1 s keeps the flow of thought (Nielsen).
- Fire TV requires the first frame within 2 s.
- Viewers start leaving at 2 s, then ~5.8 % more per extra second (Akamai/UMass).

---------------------------------------------------------------------------------------------------------------

## 1. What is really wrong (evidence)

1. **Every tile waits for a full-quality GOP before it shows anything.**
   - Sizes, MEASURED on the 4 Dec recordings:
     - club camera: HEVC 2560×1440, 2 s GOP of 524 KB, of which the keyframe alone is 350 KB (67 %);
     - detector copy at 60 fps / 4 Mbit/s: 1 s GOP of ~500 KB.
   - A six-camera jump needs ~3 MB of pictures and moved 4.2–5.3 MB. MEASURED: 1.5–1.6 s on 20, 2.8–3.3 s on 10,
     0.24–0.25 s on a LAN.
   - On 20 Mbit/s, transfer alone puts a ~1.2 s floor under any full-quality six-camera jump, whatever the page does.
   - No thumbnails, storyboards or smaller streams exist. HANDOVER §10 lists them as open: item 3 (tile renditions)
     and item 6 (thumbnails while scrubbing).
2. **While it waits, the screen is wrong, not just slow.**
   - Dragging the bar leaves every tile on the picture from before the drag. Downloads start only after a 200 ms
     rest, and each new rest aborts the last one (`replay-console.tsx` :1381-1399, `replay-player.ts` :406-422).
   - During a jump the other cameras show the moment BEFORE the jump under a spinner (`replay-console.tsx`
     :966-972). For a referee that is a wrong picture.
   - A jump while playing pauses the whole grid for up to 1.5 s (`GATE_MS`), or up to 8 s if the leader is the slow
     one (`JUMP_MAX_MS`).
3. **Instant replay throws away the video it needs.**
   - `live-grid.tsx:1209-1216` is a `<Link href=/courts/<slug>?back=N prefetch={false}>`.
   - The tap destroys the live tiles. Their buffers hold exactly the last ~10 s (`BACK_BUFFER_S = 10`, :98).
   - Then six cold players start on another URL space. MEASURED: 0.9 s on a LAN, 2.3 s on 20 (7.5 MB), 4.1–9.7 s on 10.
   - It opens at the recordings' newest complete GOP minus N. That is ~8–11 s before the frame on screen.
   - The "Replay" button opens 30 s before the recordings' edge (`OPEN_LEAD_SEC`), already playing.
   - Neither is "where I am".
4. **The console fetches more than it shows, and one request after another.**
   - `AHEAD.first = 0.5 s` (`replay-player.ts:32`) also loads the next segment on ~half of the detector jumps and a
     quarter of the club ones: EST. +1.2 MB per six-camera jump, while the other cameras' first pictures are still
     coming.
   - `AHEAD.paused = 1 s` pulls the next GOP of nearly every detector camera after each paused jump.
   - Opening is ~6 round trips in a row: hydration, playlists, the leader's init and segment, then the others'.
   - Hidden cameras are stopped with `stopLoad()`, which also freezes their playlists. Shown again after the moment
     has moved more than 4 s, they are rebuilt cold: black tile, a new 4 h playlist (`refreshStale` :731-741).
   - Nothing is prefetched. Yet the likely targets are known (line calls, −10 s, saved incidents), and the segments
     are cached as immutable (`lib/http.ts` `immutableBytes`).
5. **Six full streams are more than many lines and decoders can take.**
   - Playing six needs 21–25 Mbit/s. On 10 Mbit/s the other cameras trail 1–5 s.
   - Decoding them is ~430 Mpx/s (two 1440p HEVC + four 800p60), for tiles ~780 device px wide on an iPad 10.
   - What others send per tile:
     - Meet: 0.2–1.5 Mbit/s;
     - Zoom: ~80 kbit/s per gallery tile;
     - EVS: browses angles as proxies;
     - the NFL: at most 4 angles to a referee's tablet.
   - Android guarantees only 6 × 1080p30 hardware decoders.
   - Safari and the iPad were never tested with this player (HANDOVER §10).
6. **The court tablet's replay is drawn after the tap** (`court_web/static/app.js` :645-687, `court_web/clips.py`,
   `drawn_replay.py`):
   - each clip starts a new Python process;
   - that process re-reads and sorts the game's whole `frames.csv` + `live_positions.csv`: ~0.4 M rows for the
     36-min game of 8 Dec, ~1 M for 90 min;
   - it reads ~75 MB of 120 fps MJPEG from D: and encodes with libx264;
   - MEASURED: 1.5–1.6 s with the recording in memory, ~3 s fresh from D:, 3.8–5.6 s in the simulation;
   - then a 700 ms poll, and a modal that shows only text;
   - replays and moments share one worker, so a 13.5 s moment blocks a replay;
   - the side's other camera is drawn again from scratch.
7. **In a real game it can fail.**
   - Games MEASURED 74–90 % CPU (4 and 8 Dec).
   - `wait_for_cpu` waits up to 120 s while the CPU is above 60 % (`drawn_replay.py` :658-671), and the clip
     process is killed at 120 s (`clips.py` `TIMEOUT`). The tap shows "drawing…" for 2 minutes, then fails.
   - The launcher stops ALL cameras at ≥ 85 % CPU for 10 s (`live_multi.py` :655). It stopped game 2 on 8 Dec.
     Anything added during a game must be cheap.
8. **The disk.**
   - D: is a 1 TB 7200 rpm hard disk. MEASURED: 111 MB/s for one reader, ~50 MB/s for four.
   - A four-camera game writes ~64 MB/s to it.
   - 259 GB free ≈ 70 min of four-camera games.
   - It is on the path of one-tap replays, moments (~1 GB read each) and the 120 fps view. It is not on the VAR
     website's path.
   - C: is a 500 GB NVMe with 107 GB free: far too small for recordings (230 GB/h).
9. **The network adds waits that only the owner can change.**
   - The VPS most likely runs Linux defaults (`tcp_slow_start_after_idle=1`, no BBR). Each jump after a pause then
     restarts TCP slow start from ~14 KB windows.
   - Six cameras share one HTTP/2 connection. HTTP/3 is advertised, but UDP 443 is unverified.
   - Club tablets fetch every byte through the club's internet line.
   - That line's upload was full (22–31 Mbit/s) with 60 fps copies on 4 Dec: live froze and replays loaded slowly.
10. **Small stuck states.**
    - The restart backoff (2, 4, 8, 16, 30 s) never resets (`replay-console.tsx` :682-686).
    - A 410 waits 2 s, although its body holds the new epoch.
    - When iOS refuses autoplay (Low Power Mode), the replay sits paused with no prompt (:817-820).
    - The 120 fps view takes EST. 4.5–7 s: two 1 s polls, a new process, the CSV re-parse, the CPU gate and an upload.

**What is NOT wrong (keep it):**
- One-GOP segments of 1–2 s: finer than Apple's 6 s and YouTube's and Netflix's 2–4 s.
- Immutable segment caching.
- Small buffer budgets, within Shaka, Media3 and hls.js norms.
- A live delay of 2.5–4 s: Apple's own LL-HLS recommendation, inside YouTube's "ultra-low".
- The transmuxing worker, and the club tiles loading first.

More buffer tuning, shorter GOPs or lower live latency would not change what the owner feels.

---------------------------------------------------------------------------------------------------------------

## 2. Step 0: the SSD test the owner asked for (tonight, before any change, ~45 min)

**Purpose:** put a number on how much the D: hard disk slows the court PC's replays, moments and 120 fps view, and how
much an SSD would win.

**Rules** (CLAUDE.md and memory):
- One heavy job at a time, PC under 60 % CPU.
- No game, simulation or other session's job running: check first.
- Never delete through a junction.

**Steps:**
1. **Copy.**
   - Game: `padel_analytics/inout/output/live/multi_20261204-222651`. It is the 4 Dec club game: four cameras,
     28 calls, ~25 GB (cam1 7.2 G, cam2 6.5 G, local 6.4 G, pi3cam1 4.7 G).
   - Destination: a plain folder on the NVMe, `C:\padel_ssd_test\multi_20261204-222651`. C: has 107 GB free.
   - Command: `robocopy <src> <dst> /E /J`. `/J` is unbuffered, so the copy does not leave the files in memory.
   - About 4 min.
2. **Replays.** Take 14 calls from `decisions_live.csv`, spread over the game and both sides. Run exactly what
   `clips.py` runs, and time it:
   `python -u drawn_replay.py render --cam <cam>=<dir> --from <t-3> --to <t+1.5> --out <tmp> --chunk 5.5 --fps 60 --width 960`
   - (a) calls 1–7 from D:, cold (not read since the 11 Dec reboot);
   - (b) the same calls from the C: copy, cold;
   - (c) the same calls from C: again, warm (in memory);
   - (d) calls 8–14 from D: while a writer puts ~64 MB/s onto D: (four files at 16 MB/s, the load a game puts
     there; deleted afterwards);
   - (e) calls 8–14 from C:, with the same writer running on D:.
3. **Moments and the 120 fps view.**
   - One moment (`drawn_replay.py grid`, all four cameras, 17 s, 30 fps, 1280 px).
   - One 120 fps piece (`drawn_replay.py plain`, 2 s).
   - Each from D: and from C:, idle and with the writer running.
4. **Report** for each case: wall time (median and worst), MB read, CPU %.
5. **Expected** from 11 Dec:
   - a replay takes ~3 s from D: cold and ~1.5 s from C: or memory;
   - D: is slower still under the writes;
   - moments show the biggest gap, since each reads ~1 GB.
6. **Decision.**
   - If (d) is ≥ 2× (b), the recordings belong on an SSD. That is owner item 5: a 2 TB NVMe, with the
     `output/live` junction pointed at it.
   - Either way, #3 takes the disk off the tap path. A pre-render right after the call reads frames written seconds
     earlier; they are still in the file cache of this 32 GB PC.
   - Remove `C:\padel_ssd_test` afterwards. It is a plain folder, not a junction.

The VAR website's replay is not on this disk: the VPS serves it, and the local rig's VAR has been on C: since 11 Dec.
Do not expect an SSD to speed up the VAR pages.

---------------------------------------------------------------------------------------------------------------

## 3. The top 5 (ranked by what a tablet or phone user feels, then by effort)

### #1. Instant replay rewinds the players already on screen; "Replay" opens where you are

**Area.** VAR live page (`var-replay/components/live-grid.tsx`). The hand-off goes to the console
(`components/replay-console.tsx`, `app/(dashboard)/courts/[slug]/page.tsx`).

**Change.**
- **Keep more behind the playhead.** `BACK_BUFFER_S` 10 → 35 s (live-grid.tsx:98), so every tile keeps the last
  ~35 s it showed.
- **Keep the live edge loading.** Set hls.js `maxBufferLength: 40` explicitly on the live tiles, so a tile rewound
  30 s keeps appending the live edge.
  - MediaMTX's live playlist holds only 7 segments: ~7 s on a detector, ~14 s on a club camera.
  - A tile that stops loading for longer than that falls behind the window, and hls.js resets it to live.
- **In-place rewind.** The three `<Link …?back=N>` (live-grid.tsx:1209-1216) become buttons. "−10 s" and "−30 s":
  - every shown tile does `video.currentTime -= N`, by the same amount (they already sit within 120–320 ms of each
    other);
  - the live steering stops: no 0.9–1.1× nudges, no jumps back to the common delay;
  - the tiles play at 1×;
  - a small DVR strip (−35 s … LIVE) shows where you are;
  - **LIVE** seeks every tile back to its live-sync position and resumes the steering;
  - pause and frame steps work on the rewound tiles (they are the same videos).
- **"Replay", and anything older than the buffer** (−60 s, or `video.buffered.start(0) > target`):
  - open the console at that exact court-clock moment with `?ago=<N + the leading tile's latency>`;
  - resolve it in replay-console.tsx (:412-426) against the server's clock (`initialState.now`), not the tablet's.
    Live frames are dated with the client clock (live-grid.tsx:187-190);
  - "Replay" opens PAUSED on the frame that was on screen;
  - start the console's first downloads on pointerdown (the preload of #4).
- **Drawings on rewound tiles** follow each tile's own media time, not "now − latency".

**What the user sees.**
- A tap on −10 or −30 shows the moment just watched on every tile in ~0.1–0.3 s (decode from the nearest keyframe,
  0 bytes).
- Today it takes 0.9 s on a LAN, 2.3 s on 20 Mbit/s and 4–10 s on 10 Mbit/s.
- It starts exactly N s before the frame on screen, instead of ~8–11 s before.
- "Replay" shows the frame you were on. This is the owner's "show me wherever I am".

**Risk.**
- **iPad memory.** 35 s × six tiles ≈ 90 MB with 60 fps / 4 Mbit/s copies, ~35 MB with the club's 'col' copies
  (25 fps / 1 Mbit/s). That is under Safari's 165 MB per SourceBuffer. But ManagedMediaSource may evict at any time
  (`bufferedchange`); on eviction, fall back to the hand-off.
- **hls.js far behind a 7-segment live window.** A hole in the buffer can make hls.js jump to live. Test it.
- **Older iPhones on the native HLS engine** have only MediaMTX's ~7 s window: hand off there.
- **The live-sync code must not fight the rewind.** Re-run live-sync-check, fullscreen-check, drawings-live-check
  and tablet-check.

**Needs.** Nothing outside the code. The owner's OK to deploy.

**Measure.**
- A new `scripts/checks/instant-replay-check.mjs`, built like `live-sync-check.mjs`: a scratch MediaMTX publishing
  six cameras, a 820×1180 viewport, 20 Mbit/s + 90 ms and LAN.
- Tap → first `requestVideoFrameCallback` frame at the target on every tile: target ≤ 0.3 s.
- Bytes downloaded during the rewind: ≈ 0.
- Spread between tiles while rewound: ≤ 320 ms, as on live.
- LIVE is back within 1 s.
- On the iPad: no eviction within 35 s.

### #2. A picture at once: keyframe previews on every jump, opening and drag (the YouTube storyboard)

**Area.** The VAR server on the VPS, the replay console, the scrubber, and (optionally) the live tiles' poster.

**Change.**
- **Server.** A new `lib/thumbs.ts`, started in `instrumentation.ts` next to `keepIndexWarm`.
  - Every ~3 s, for each camera, it takes the GOPs that are new since its last pass. The index already knows each
    keyframe, and `segment(name, g, g+1)` already cuts the keyframe alone.
  - It decodes them with one `ffmpeg` per camera per batch: `-skip_frame nokey`, `scale=400:-2`, mjpeg `-q:v 5`.
  - It writes `thumbs/<camera>/<file>/<g>.jpg` (~15–25 KB each) on the recordings volume, deleted with its recording.
  - Load: one per 2 s per club camera, one per second per detector camera, ≈ 5 keyframes a second for six cameras.
  - A GOP with no thumbnail yet (older recordings after the deploy) is made on request and kept.
  - ffmpeg is not in the web image (`node:22-alpine`). Either `apk add ffmpeg` in the run stage, or a small sidecar
    container with a CPU cap (`cpus: 0.5`).
- **Route.** `app/api/replay/[camera]/thumb/[file]/[g]/route.ts`:
  - `immutableBytes` (`private, max-age=86400, immutable`);
  - `mediaAuthorized` first;
  - outside `proxy.ts`'s matcher, like the segment route.
- **Console.**
  - `CameraPlayer.thumbAt(wall)` maps a wall time to its fragment (= one GOP), and its segment URL
    `seg/<file>/<g>-<h>.m4s` to `thumb/<file>/<g>.jpg`.
  - From the moment a jump or the opening is committed, every tile shows its target keyframe as an `<img>` over the
    video.
  - The `<img>` carries a small "≈ −0.6 s" badge, and drawings are hidden under it.
  - It goes away when that tile's rVFC presents the target frame.
  - This replaces the old moment under a spinner (replay-console.tsx:966-972).
- **Scrubber** (`components/scrubber.tsx` :97-127, :200-213).
  - While dragging, the time bubble shows the focused camera's thumbnail, and every tile shows its own.
  - Each is ~20 KB per GOP under the finger, and the browser caches it.
  - No video seek happens until release, or until the finger rests ~250 ms.
- **Live (optional).** Each live tile shows its camera's newest thumbnail, dimmed, while its player starts. Today
  the tile is black for 1.5–3 s on 20 Mbit/s.
- **Later.** 160 px sprite sheets per camera-minute for the "All" zoom.

**What the user sees.**
- Dragging shows the right moment on every camera within ~0.1 s.
- After a jump or the opening, all six tiles show the right second at once.
  - That is ~0.1 MB for six cameras instead of ~3 MB: ≈ 0.1–0.2 s on 20 Mbit/s instead of 1.5 s.
  - The tiles then sharpen as the GOP arrives: +~0.25 s on a LAN, +~1 s on 20 Mbit/s today, less with #4 and #5.
- Waiting becomes blurry-then-sharp instead of frozen-then-jump.

**Risk.**
- **VPS CPU.** The VPS is shared (4 cores). EST. 5–10 % of one core: a 1440p HEVC keyframe takes ~15–30 ms to
  decode. Measure with `docker stats`, and cap it.
- **Disk.** ~1.5 GB for six cameras × 4 h.
- **Image size.** ffmpeg adds ~30–60 MB to the image.
- **A keyframe is up to 1 s (detector) or 2 s (club) before the target.** It must be labelled, must never show
  during frame steps, and must never be used to judge a call.

**Needs.** CPU headroom on the VPS. The owner's OK to deploy (`up -d --build web`).

**Measure.**
- `replay-audit.mjs` and the 11 Dec harness, with new steps.
- Tap or release → a preview on every tile: target ≤ 0.2 s median on 20 Mbit/s.
- Tap or release → the exact frame: no worse than today.
- KB moved per drag.
- The thumbnail job's CPU: ≤ 10 % of one core on average.
- Live: a picture on every tile ≤ 0.3 s after opening.

### #3. Court-tablet replays ready before the tap (and faster moments and 120 fps view)

**Area.** Court website on the court PC: `court_web/events.py`, `court_web/clips.py`, `drawn_replay.py`,
`court_web/static/app.js`, `court_web/server.py` and `court_web/drawn_agent.py`.

**Change.**
- **Pre-render at the call.**
  - `Feed._tick` (events.py:125-160) already publishes every new call within ~50 ms.
  - For each call, queue `clips.replay(root, key)` as a pre-render: the deciding camera first, then the side's
    other camera.
  - Lowest priority, newest first. Keep only the newest 5 pre-renders queued.
  - Pre-renders run only while the PC is under the 60 % gate, one at a time. When the PC is busy they are skipped,
    not waited for.
  - A person's tap jumps the queue.
  - The client needs no change: a file that already exists answers "ready" at once (clips.py:87-88).
- **One warm worker instead of a process per clip.**
  - `drawn_replay.py serve`: JSON lines on stdin and stdout, below-normal priority, restarted for each game.
  - It keeps a `CameraRun` for each (game, camera), and reads the CSVs on from where it stopped (`_Lines` already
    can).
  - That removes the start of the interpreter with cv2 and numpy (~0.3–0.5 s), and the re-parse and sort of
    ~0.4 M rows per 36 min of game for every clip (EST. 0.5–1 s, growing with the game).
  - The 120 fps view (`drawn_agent.py`) and the drawn video use the same worker.
- **Two lanes:** replays and blind clips in one, moments in the other. A running moment no longer blocks a replay.
- **Encode on the graphics card.**
  - `h264_nvenc` (`-preset p4 -bf 0 -g 60 -cq 23`) instead of libx264 veryfast CRF 25 on 2 threads
    (drawn_replay.py:647-655). That frees EST. 1–1.5 CPU-seconds per clip.
  - Sessions: 4 uplinks + 1 clip = 5 NVENC sessions on the RTX 3060. Check the driver's limit (8 on current
    GeForce drivers) in `nvidia-smi` during a game.
  - The UHD 750's Quick Sync (`h264_qsv`, prototyped in `gpu_proto/qsv_writer.py`) is the fallback.
- **Fix the 2-minute trap.**
  - A person's tap waits at most ~10 s for the CPU.
  - After that, the modal shows the contact frame with "the PC is busy, the replay follows". The job stays queued,
    and nothing fails at 120 s.
- **The contact frame first.**
  - `GET /api/clips/<id>/poster.jpg` is the contact frame's JPEG, read straight from the MJPEG recording (no
    encode). It shows the moment the modal opens.
  - "Ready" is pushed on the existing `/api/events` stream instead of the 700 ms poll (app.js:670-674).
- **Moments.**
  - `psutil.cpu_percent(interval=None)` instead of a blocking 0.1 s sample every 30 output frames
    (drawn_replay.py:917-918): ~1.7 s of pure waiting per moment.
  - Decode ahead on 3 threads, as `Drawer.piece` already does.
  - `/m/<token>` refreshes itself until the clip is made (server.py:683-705).

**What the user sees.**
- **Calls already pre-rendered** (the LAST CALL card, the point log, the results): tap → slow-motion replay in
  ~0.2–0.5 s.
  - Today: 1.5–1.6 s from memory, ~3–5 s from D:, plus up to 0.7 s of polling.
- The side's other camera is instant.
- The contact frame shows within ~0.2 s in every case.
- No more 2-minute failures.
- Moments are ≥ 2 s faster, and the QR page updates by itself.
- The 120 fps view is sooner by the process start and the CSV re-parse.

**Risk.**
- **CPU during a game.**
  - MEASURED 74–90 %, and the launcher stops all cameras at ≥ 85 % for 10 s.
  - Under the owner's 60 % rule, most pre-renders DURING a busy game wait for the CPU to come down.
  - The win is full between games and on the results page.
  - In a game it depends on owner item 6 and on the GPU uplink work in §4.3.
- **NVENC session count.**
- **The warm worker's memory across games:** restart it for each game.
- **Disk:** ~1–3 MB per clip.

**Needs.** No purchase. The owner's call on whether a person's tap may run above 60 % (below 85 %) during a game.

**Measure.**
- In the simulation (`court_web.rehearse --sim <run>`) and on the 4 Dec club game, over 20 calls in a row:
  - call → "ready": ≤ 3 s after its span is on disk;
  - tap → first frame: ≤ 0.5 s at the 90th percentile, and the contact frame ≤ 0.2 s;
  - CPU sampled every second: pre-renders only under 60 %;
  - NVENC sessions in `nvidia-smi`.
- A moment's cut time, before and after.

### #4. Stop fetching what nobody looks at (replay console)

**Area.** `var-replay/lib/replay-player.ts`, `components/replay-console.tsx`, `app/(dashboard)/courts/[slug]/page.tsx`,
`package.json`.

**Change.**
- **`AHEAD.first` 0.5 → 0.05 s** (replay-player.ts:32). The jump phase loads only the segment that holds the target.
- **Paused lookahead (`AHEAD.paused`, 1 s) only where it pays:**
  - the camera the clock follows, and a maximized camera;
  - any camera whose frame step reaches the last ~0.3 s of its segment;
  - the other cameras get ≈ 0.05 s while paused, not 0 (hls.js loads nothing with a budget of 0).
- **Hidden cameras.**
  - Use `hls.pauseBuffering()` / `resumeBuffering()` (hls.js 1.7.1 `hls.ts` :641-660) instead of `stopLoad()` in
    `setLoading(false)` (replay-player.ts:447-456; console `setFocus` :1295-1316 and visibility :1462-1476).
  - Their playlists then stay current.
  - A camera switch, a flip in full screen or leaving full screen then costs one segment, not a black rebuild.
  - Keep `stopLoad()` only for the cameras held back during a jump.
- **Preload hints.**
  - `courts/[slug]/page.tsx` already builds `initialState`. Compute `openingMoment` there.
  - Call React `preload(url, {as: "fetch", crossOrigin: "anonymous"})` for the leader's init and opening segment, and
    for the other cameras' inits and segments.
  - They then download alongside the JavaScript and hydration, instead of ~6 round trips in a row.
  - hls.js finds them in the HTTP cache.
  - The instant-replay hand-off of #1 uses the same hints, started on pointerdown.
- **Prefetch, only while nothing else is loading. Abort on any jump or Play.**
  - After a paused jump has settled: the leader's (or maximized camera's) previous segment. A frame step back across
    the GOP start then no longer costs a six-camera download.
  - The newest 3–5 line calls (`/api/overlay/marks`) and the saved incidents: their thumbnails (#2) for every shown
    camera, and the leader's segment.
- **Stuck states.**
  - Reset the restart counter once a camera shows a frame (replay-console.tsx:682-686).
  - On a 410, restart at once with the epoch from its body.
  - Show "Tap to play" when `play()` is refused (:817-820).
  - Leaving full screen does not pause the maximized camera that is playing (:1534-1541, :1083).
- **hls.js 1.7.1 → 1.7.5, pinned.** It fixes bugs on our code paths:
  - #8125: `stopLoad()` during a load restarted loads;
  - #8097: the backward-seek abort mixed bytes and bits;
  - #8115, #8211 and #8230.

**What the user sees.** EST. from the 11 Dec measurements:
- A paused jump or −10 s on 20 Mbit/s: ~1.1–1.3 s and ~3 MB, instead of 1.5–1.6 s and 4.2–5.3 MB.
- Opening: ~1.7–1.9 s instead of 2.3 s; on a LAN ~0.6 s instead of 0.9 s.
- Camera switches and leaving full screen without a black rebuild.
- A tap on a line call or a saved incident shows from the cache in ~0.1–0.2 s.
- No 30 s "reconnecting…" late in a session.
- No replay sitting silently paused on an iPad.

**Risk.**
- Play right after a paused jump may stall briefly on the other cameras, which fetch their next segment on Play.
  Measure the stalled camera-seconds.
- A preload for an opening moment that moved before hydration wastes ~3 MB once.
- The hls.js upgrade may regress something: run every check.

**Needs.** The owner's OK to deploy.

**Measure.**
- The 11 Dec harness: two production builds side by side; a scratch MediaMTX playing the 4 Dec footage with `-re`;
  Chrome at 820×1180; 20 and 10 Mbit/s + 90 ms, and LAN.
- For opening, jump and −10 s: time and MB.
- Stalled camera-seconds in 15 s of play.
- Targets: jump ≤ 1.3 s and ≤ 3.2 MB on 20 Mbit/s; opening ≤ 1.9 s.
- `replay-audit`, `fullscreen-check`, `review-check` and `tablet-check` all pass.

### #5. Tile-sized streams in the grid, full quality where someone looks (the club cameras' sub stream first)

**Area.**
- The club relay and MediaMTX on the VPS.
- The replay console and the live grid.
- The court PC's uplink, only for courts that send 60 fps / 4 Mbit/s copies.

**Change.**
- **The club cameras first.** With the club's own 'col' settings, their two HEVC 2560×1440 streams are ~2/3 of a
  jump's bytes (2 × 524 KB of ~1.55 MB).
  - The relay also forwards each camera's sub stream (Dahua `subtype=1`) as its own path, e.g.
    `court1-north-sub`, recorded like the main one.
  - Sub stream settings: H.264, ~960×540, 25 fps, 0.6–0.8 Mbit/s, a keyframe every 1–2 s.
  - No CPU anywhere, since the camera encodes it. It adds ~1.4 Mbit/s to the club's upload.
- **Detector cameras.**
  - On a court sending 1280×800 / 60 fps / 4 Mbit/s copies: a second `h264_nvenc` output of the same capture
    (`uplink_args` in `gpu_proto/ffmpeg_dshow_capture.py`).
    - ~960×600, 30 fps, 0.6–0.8 Mbit/s, keyframes on the same instants.
    - Scaled on the GPU (`hwupload_cuda,scale_cuda`).
  - On 'col' (960 px, 25 fps, 1 Mbit/s) the copy already is the small stream. The full picture there is the 120 fps
    view, which #3 makes faster.
- **Console and live grid.**
  - Grid tiles play the small stream.
  - The maximized or zoomed camera, and a paused frame being judged, load the full stream in a second `<video>` over
    the tile.
  - It swaps in when rVFC presents the target frame. The small picture stays until then; never black.
  - Use separate players, not hls.js levels, for two reasons:
    - the NVR's main and sub streams have their keyframes at different instants;
    - a multivariant playlist would turn the 1 / 4 / 10 s budgets into 40 s (`getMaxBufferLength` with a level
      bitrate), unless `maxBufferSize: 0` were set.
- **Size.** A 6-up iPad 10 tile is ~780 device px wide, so a 960 px stream looks the same at tile size. This is not
  the "20 pixels" the owner rejected on 11 Dec: full quality is automatic for the camera being judged.

**What the user sees.** EST.:
- A six-camera jump moves ~0.5–0.9 MB instead of ~3–5 MB: sharp pictures in ~0.4–0.6 s on 20 Mbit/s instead of
  1.5 s.
- Six cameras play on ~4–6 Mbit/s instead of 21–25, so 10 Mbit/s lines and phones work.
- Decoding drops to ~85–95 Mpx/s from ~430: a cooler iPad, inside Android's 6 × 1080p30 guarantee.
- 60 s behind the playhead on six small streams is ~35–40 MB, which makes #1 deeper.

**Risk.**
- **The club's upload.** Sub streams add ~1.4 Mbit/s; four detector proxies on 60 fps copies add another
  ~3.2 Mbit/s. The upload was already full at 22–31 Mbit/s with 60 fps copies on 4 Dec.
- **The court PC.** NVENC sessions (4 + 4 = 8, the GeForce limit) and CPU.
- **The VPS disk:** one more path per camera, ~+25 %.
- **The swap.** It must land on the same frame: test it.

**Needs.**
- The owner and the club: the NVR or camera settings for the sub streams (the passwords are with the owner).
- The club PC or the club box running the relay.
- A MediaMTX restart on the VPS for the new paths.
- The club's upload measured.
- The owner's OK to deploy.

**Measure.**
- The 11 Dec harness with small streams: MB and time per jump and per opening.
- Stalled camera-seconds playing six on 10 Mbit/s: target 0.
- Dropped frames on the iPad (`getVideoPlaybackQuality`), six small streams against six full ones.
- The swap to full quality on maximize: ≤ 0.5 s on 20 Mbit/s.

Why #5 is fifth: it changes the most for viewers on the internet, but half of it waits on the owner and the club. #1–#4
can be built and measured on the local rig tonight.

---------------------------------------------------------------------------------------------------------------

## 4. Everything, by area (the top 5 marked; the rest is later)

### 4.1 VAR replay and live pages
- **#1** Instant replay rewinds the players already on screen; "Replay" opens where you are.
- **#2 (client side)** Keyframe previews in the tiles and under the finger.
- **#4** The console's waste: lookahead, preload, hidden cameras, prefetch, stuck states, hls.js 1.7.5.
- **#5 (client side)** The small stream in the grid, the full stream over the camera being judged.
- **Later:**
  - **One DVR console for live and replay** (large):
    - bring the replay timeline's edge to ~4 s: index each finished 1 s part, blocking playlist reloads, a lower
      `LIVE_LAG_SEC`;
    - LIVE becomes a position, and an instant replay of any depth is a seek.
  - **iPad: let the other cameras load one at a time after a jump.** Safari splits HTTP/2 bandwidth evenly, so
    five cameras started together all finish at the end. Verify on the device.
  - **Chrome suspends paused tiles.** It does so after 15 s, at once with more than 8 idle players (2 on low-end
    devices).
    - Measure it in `chrome://media-internals`.
    - If it costs > 100 ms, wake the players on pointerdown of the bar and Play, or "pause" with
      `playbackRate = 0`.
  - **Decoder budget.**
    - Check `MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L150.90"')` up front. Chrome on Windows and
      Linux has no software HEVC decoder, so club tiles go black there.
    - Use Media Capabilities `decodingInfo` and `capLevelOnFPSDrop`.
    - Above 1×, or when frames drop, keep only the focused camera playing.
    - Show 4 angles by default on phones (the NFL sends 4 to a tablet).
  - **Field telemetry.**
    - Collect: rVFC tap → preview and tap → exact frame per camera, stalls, `droppedVideoFrames`,
      `nextHopProtocol`, `navigator.connection.downlink`.
    - Send them in batches to a small endpoint; report median and 90th percentile per network.
    - All numbers so far come from this PC.
  - **A fetch-based hls.js loader with `priority` high or low** (Chrome 101+, Safari 17.2+). Keep it only if Caddy
    2.6.2 honours priorities.
  - **AutoReload when the page is idle** (HANDOVER §10 item 2).
  - **A shorter playing-jump gate when the leader is the slow camera** (up to 8 s today).
  - **For the owner's UX work:** on a phone the "All" zoom is ~40 s per pixel, so a tap lands tens of seconds away.
    The previews of #2 make that visible.

### 4.2 Court website: one-tap replays, moments, the 120 fps view
- **#3** Pre-render at the call, a warm worker, GPU encode, two lanes, the contact frame first, "ready" pushed, the
  2-minute trap fixed, and the moments fixes.
- **Later:**
  - **Stream the render into the player while it is made**, for taps that beat the pre-render:
    - fragmented MP4 (`-movflags frag_keyframe+empty_moov+default_base_moof`) into MSE (ManagedMediaSource on
      iPhone);
    - Safari will not play a growing MP4 through `<video src>`;
    - EST. first frame < 1 s.
  - **No encode on the click path at all:**
    - tee the already-encoded H.264 VAR copy into an fMP4 on an SSD;
    - cut the span with `-c copy`;
    - draw the wall, BOX, trail and call in the browser, synced by rVFC, as the VAR overlays already are;
    - swap in the 120 fps render when it is ready.
    - On 'col' the copy is 25 fps, so this is only a first look.
  - **On an SSD, moments read only the pictures they encode:** 30 of the 120 a second, one in four.
  - **The 120 fps view:**
    - long-polls instead of the court PC's 1 s poll and the page's 1 s poll;
    - pieces made ahead around each call, the moments most likely to be paused on.
  - **The court tablet must load clips from the court PC's LAN address**, not through the tunnel or `/court`
    (COURT_WEB.md:319-321). Otherwise every clip goes up the club's upload and back down.

### 4.3 Encoding and server
- **#2 (server side)** The keyframe thumbnail job on the VPS.
- **#5 (encoding side)** The club sub streams relayed; a second NVENC output on courts with 60 fps copies.
- **Later:**
  - **Court PC headroom.** Measure where a game's 74–90 % CPU goes.
    - Move the uplink's `fps`, `scale` and `format` steps onto the GPU (`hwupload_cuda,scale_cuda`).
    - The 4 Dec log has ~87–90 % with 60 fps copies against ~50 % without (23 Sep), but those two runs differ in
      more than the copies. Measure on one setup.
    - #3 during games, #5's proxies and the 120 fps view all need this headroom.
  - **Keyframes on the same instants on every detector camera** (`-force_key_frames` on wall-clock seconds, as
    F1 TV and MediaLive align feeds).
    - The same segment instants on every detector camera.
    - Clean switching between a small and a full stream.
  - **Capped VBR for the detector copies** (`-rc vbr -cq <q> -maxrate <kbps> -bufsize <kbps>`, 1 s GOP kept).
    - EST. −20 to −40 % bytes at the same VMAF on a mostly static court.
    - Measure it as the 10 Dec encoder test did.
  - **MediaMTX `hlsSegmentCount` 7 → ~40–70.** Deeper in-place rewinds on live.
    - Costs ~100–180 MB of VPS RAM at full quality; `hlsDirectory` keeps it on disk instead.
    - Only if #1's 35 s is not enough.
  - **Finer random access:** a 0.5 s GOP, or several moof+mdat per GOP. Only if #2 and #5 are not enough; it costs
    bitrate.

### 4.4 Needs the owner (hardware, network, decisions)
1. **The OK to deploy** #1, #2 and #4: export to the public repo, then `up -d --build web`. #2 adds ffmpeg to the
   image.
2. **The VPS's TCP settings** (a shared server).
   - `net.ipv4.tcp_slow_start_after_idle=0`, `net.core.default_qdisc=fq`, `net.ipv4.tcp_congestion_control=bbr`.
   - UDP 443 open, so the HTTP/3 that Caddy already advertises works.
   - EST. −0.2 to −0.5 s on the first jump after a pause at 60–90 ms RTT.
   - Fewer "one camera late" moments on Wi-Fi: YouTube saw −15 to −18 % rebuffers with QUIC.
   - Measure before and after with `replay-audit.mjs`.
3. **The club cameras' sub streams**, for #5:
   - NVR or camera settings: H.264, ~960×540, 25 fps, 0.6–0.8 Mbit/s, a keyframe every 1–2 s;
   - the relay running;
   - a MediaMTX restart.
   - Optionally a 1 s keyframe interval on the main streams: it halves a club camera's bytes per jump, at some
     bitrate.
4. **The club's internet.**
   - Measure the upload and download.
   - Cable the club PC (HANDOVER §10 item 4).
   - Choose the detector copy settings per court:
     - 60 fps / 4 Mbit/s: ~16 Mbit/s up for four cameras, the upload full on 4 Dec, ~37 % more court-PC CPU;
     - 'col', 25 fps / 1 Mbit/s: ~4 Mbit/s up;
     - 30 fps / 2.5 Mbit/s (HANDOVER §10.3): check the ball first.
5. **A 2 TB NVMe SSD for the recordings**, with `inout/output/live`'s junction pointed at it. Sized by Step 0.
   - D: is a 1 TB 7200 rpm hard disk, with ~70 min of four-camera games free.
   - C:'s 107 GB free is no place for 230 GB/h.
6. **The CPU rule during games.**
   - Games already run at 74–90 %.
   - May a person's one-tap replay run above 60 % (below the 85 % watchdog) once it costs ~1 CPU-second (#3)?
   - If not, replays during a game wait for the game's load to come down.
7. **An edge at the club for club tablets**, decided after #1–#5:
   - the court PC already runs the VAR's production build for the simulation; or the club-box Pi with an SSD;
   - LAN numbers (open ~0.7–0.9 s, jump ~0.25 s) whatever the club's internet does.
8. **One session on the club's iPad 10.** Safari and the iPad were never tested with this player.
   - Six tiles' dropped frames.
   - Back-buffer evictions.
   - The ±20 % rate nudges.
   - Tap → picture times.

---------------------------------------------------------------------------------------------------------------

## 5. Not worth doing (the research says it would not help)
- **hls.js `progressive: true`.** It shows nothing earlier with one moof per segment, and multi-moof progressive
  still has an open bug (#5697).
- **A WebCodecs player.** The floor is bytes on the line, not decoding, and six decoded-frame caches do not fit an
  iPad.
- **200 ms LL-HLS parts again.** They meant 5–6 requests a second per camera and more stalls; Apple itself now
  recommends 1 s parts.
- **Shorter GOPs in general.**
- **Buffer tuning beyond #4.**
- **Lower live latency.** 2.5–4 s is already at Apple's and YouTube's low-latency marks.
- **An SSD to speed up the VAR website.** That website is not on the court PC's disk.

---------------------------------------------------------------------------------------------------------------

## 6. Build order and checks
- **Night 1, no owner needed:**
  - Step 0 (§2).
  - #4, in hours. Measure with the 11 Dec harness against today's build.
  - #1. Run `live-sync-check`, `fullscreen-check` and `tablet-check`, plus the new `instant-replay-check`.
- **Day 2:**
  - #2 on the local rig. Measure the thumbnail job's CPU here and scale it to the VPS.
  - #3 in the simulation (`court_web.rehearse --sim`) and on the 4 Dec game.
- **With the owner:**
  - deploy #1, #2 and #4;
  - the VPS TCP settings and UDP 443;
  - the club sub streams;
  - the SSD;
  - the CPU rule.
- **Then:**
  - #5's swap logic on the local rig, with the simulation's prepared copies plus a scaled copy standing in for a
    sub stream;
  - switch it on at the club.
- **After each step:** record before/after numbers in the COMMIT_LOG entry, in the 11 Dec table's format.

## 7. Rules for whoever builds this (from CLAUDE.md and the owner's standing instructions)
- **Commits.**
  - Commit every turn, with an entry in `var-replay/COMMIT_LOG.md` or `padel_analytics/inout/COMMIT_LOG.md`.
  - Never push padel-full.
  - Push the public VAR repo only as plain commits on top of its main, and only for a deploy the owner OKs.
  - `git add` explicit paths only. Another session may be committing in this repo; never stash, reset or `add -A`.
- **PC load.**
  - Keep the PC under 60 % CPU, one heavy job at a time. It shuts down near 90 %.
  - Check that the PC is idle before any measurement.
- **Junctions.** Never delete through a junction (`output/live`, `var-replay/recordings` and others lead to
  `D:\padel_data`).
- **Video that a referee judges.**
  - Previews are labelled and never judged.
  - Every drawn review clip still draws all calls.
- **Tablets.** Check every replay or live change with `tablet-check.mjs`. Keep the 44 px controls and the two-row
  control deck.
- **Keep it plain.** The owner will work on the front end next. Keep the new UI (DVR strip, preview badge, "Tap to
  play", busy line) plain and easy to restyle.
