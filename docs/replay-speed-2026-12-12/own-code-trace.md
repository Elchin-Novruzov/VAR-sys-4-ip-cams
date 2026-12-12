# Our replay code read with fresh eyes: what the user waits for (2026-12-12)

Scope: the VAR site's replay (var-replay, Next.js 16.2.10, hls.js 1.7.1 light) and the court website's one-tap
replay and moments (padel_analytics/inout/court_web + drawn_replay.py). Reading only: nothing was built, run or
edited. Legend: CODE = read in the source (file:line); MEASURED = a number from the project's own logs (cited);
ESTIMATE = arithmetic from those numbers, not measured.

Repo root: c:\Users\Admin\Desktop\padel. Paths below are relative to it.

---------------------------------------------------------------------------------------------------------------

## 1. The pieces and the bytes

- Server: `var-replay/lib/recordings.ts` indexes MediaMTX's fMP4 files (moof only), cuts ONE GOP per segment
  (`SEGMENT_TARGET_SEC = 1`, recordings.ts:46): 1 s / ~0.47 MB on a detector copy (H.264 1280x800 60 fps ~4 Mbit/s),
  2 s / ~0.52 MB on a club camera (H.265 2560x1440 25 fps ~2.1 Mbit/s). A segment is cut only once the NEXT keyframe
  is in the file (recordings.ts:716), i.e. the newest moment on the timeline trails arrival by a GOP + MediaMTX's 1 s
  part + the index refresh (background every 3 s, recordings.ts:972; on request if older than 1 s, recordings.ts:59).
- Routes: playlist `app/api/replay/[camera]/index.m3u8/route.ts` (full 4 h playlist on first load, delta
  `_HLS_skip=YES` afterwards, `no-store`, gzip), init `.../init/[key]/route.ts`, segment `.../seg/[file]/[range]/route.ts`
  (read from disk per request, remuxed to one moof+mdat, `private, max-age=86400, immutable`, lib/http.ts
  `immutableBytes`).
- Player: `var-replay/lib/replay-player.ts`, one `CameraPlayer` (= one hls.js + one `<video>` + one MediaSource) per
  camera. `progressive: false` (replay-player.ts:167) -> nothing of a segment is shown before the whole segment is in.
- Console: `var-replay/components/replay-console.tsx`, a 100 ms tick (TICK_MS, :64) keeps followers on the leader.
- Bytes (MEASURED, var-replay COMMIT_LOG 2026-12-11 and recordings.ts:41-44): one six-camera jump needs ~2.9 MB of
  pictures; measured jumps moved 4.2-5.3 MB; opening moved 7.5 MB on 20 Mbit/s; playing six needs ~21-25 Mbit/s.
- ESTIMATE: 2.9 MB at 20 Mbit/s = 1.17 s of pure transfer, so a full-quality six-camera jump can never be faster
  than ~1.2 s on 20 Mbit/s, whatever the page does. Decode at 1x: 2 x 3.69 Mpx x 25 + 4 x 1.02 Mpx x 60 = ~430 Mpx/s
  (two near-4K HEVC decoders + four 60 fps decoders) for tiles that are ~780x490 device px each in a 3x2 grid on an
  iPad 10 (2360x1640). HANDOVER §10: Safari / iPad / the real 2560x1440 cameras were never tested with this player.

---------------------------------------------------------------------------------------------------------------

## 2. Every user action, traced

### 2.1 Opening the replay from the Courts page (`/courts` -> `/courts/<slug>`)

1. Tap the court card (a `Link` with default prefetch, `app/(dashboard)/courts/page.tsx`). `app/(dashboard)/loading.tsx`
   (BallLoader) shows at once if the loading state was prefetched.
2. RSC request for `/courts/<slug>`: `app/(dashboard)/courts/[slug]/page.tsx` runs `getCourt` + `courtState(court)`
   (`lib/replay-state.ts`: every camera's `replayIndex(cam)` refreshed if older than 1 s, offsets from memory; ~20 ms
   MEASURED). The state goes into the page as `initialState`.
3. The console's JS chunk; at module evaluation `replay-player.ts:47` starts `import("hls.js/light")` (371 KB min)
   and `lib/hls-loader.ts:76` fetches `/hls.worker.js` (low priority, force-cache).
4. Effects after hydration: `pickEngine()` awaits hls.js (replay-console.tsx:401-407) -> `setEngine` -> re-render ->
   the player effect (:638-706).
5. Requests fired at mount besides video: `GET /api/overlay/marks?court=` (:541, then every 10 s), `GET
   /api/overlay/available?court=` (:571, then every 10 s), `GET /api/replay/state` every 5 s (:479; the first one at
   once only if `initialState` is older than 10 s, INITIAL_FRESH_MS :96). They share the line with the first video.
6. Where it opens: `openingMoment()` (:227-236) = 30 s (OPEN_LEAD_SEC :55) before the OLDEST `until` among the
   streaming club cameras on screen (else streaming detectors, else the newest any recorded). The page starts
   PLAYING (`wantPlay = true`, :361).
7. Leader = first camera in config order that covers that moment (:653-657, normally a club camera). Every other
   shown camera is created `held` with loading off (:696-699); hidden ones never load (:699).
8. Per camera (all six at once): `GET /api/replay/<cam>/index.m3u8?e=<epoch>` = the FULL 4 h playlist (club ~550 KB
   raw / ~27 KB gzip; detector with 1 s segments ~1 MB raw, HANDOVER §4 item 3 and lib/http.ts:70-77), parsed by
   hls.js on the main thread (14,400 Fragment objects per detector camera; parse cost on an iPad UNMEASURED).
9. Leader only: `GET init/<hash>.mp4`, then `GET seg/<file>/<from>-<to>.m4s` (hls.js loads the init first: two round
   trips in a row). `AHEAD.first = 0.5 s` (replay-player.ts:32) while the jump phase lasts.
10. Leader's FRAG_LOADED (replay-player.ts:202-209) -> `onFragLoaded` (console :1103-1119) releases the followers:
    each `seek` + `setLoading(true)` -> its init, then its segment (again two round trips in a row).
11. Decode from the keyframe to the opening frame on every camera (up to 59 frames detector, 49 frames of
    2560x1440 HEVC club).
12. Gate: a playing replay waits until every shown camera shows the moment, at most GATE_MS = 1.5 s (:80) after the
    leader shows it, at most JUMP_MAX_MS = 8 s (:82) in all (:795-813). `play()` is then called from the next tick
    (up to 100 ms later, :815-821).
13. After the gate: AHEAD rises to 10 s (leader) / 4 s (followers with >2 shown) (applyBudgets :627-635) -> a burst
    of segment requests on every camera at once.
- What the user sees: BallLoader -> six black tiles "Loading..." (:957-961, :2104) -> the leader's picture -> the
  others' pictures -> play. MEASURED: LAN 0.90 s, 20 Mbit/s 2.3 s (7.5 MB), 10 Mbit/s 4.1-9.7 s (COMMIT_LOG 12-11).
- ESTIMATE of the critical path on 20 Mbit/s / 90 ms: navigation 1 RTT + hydration + playlist 1 RTT + leader init 1
  RTT + leader segment (1 RTT + 0.5 MB = 0.2 s) + followers init 1 RTT + followers segments (1 RTT + 2.4 MB = 1 s) +
  decode = ~6 RTTs (0.55 s) + 1.2 s transfer + decode: matches the measured 2.3 s. About a quarter is round trips that
  are serial only because the page starts the video after hydration and hls.js asks init and segment in a row.
- A cold entry (court site menu `ROOT("/replay")`, app.js:208) adds a redirect (`app/(dashboard)/replay/page.tsx`:
  307 to `/courts/<slug>`) and a full page load (HTML, JS, CSS, fonts, hls.js from HTTP cache).

### 2.2 Opening from the live page: "Instant replay 10 s / 30 s / 60 s" and "Replay"

CODE: `components/live-grid.tsx:1209-1216`: `<Link href={/courts/<slug>?back=<s>} prefetch={false}>`. The header's
"Replay" button (:1086) is `/courts/<slug>` (no `back`). 3 s after the first live picture the page calls
`router.prefetch('/courts/<slug>')` (:962-971, REPLAY_PREFETCH_MS :126) - the URL WITHOUT `?back=`. In Next 16.2's
segment cache, static segment prefetches do not vary on search params but the route entry's vary path does
(`node_modules/next/dist/client/components/segment-cache/vary-path.js:66-73, 189-215`): whether the `?back=10` tap
reuses it (loading screen at once) or waits one server round trip first is UNVERIFIED -> check in DevTools.

What happens on the tap:
1. Client navigation; LiveGrid unmounts: every LiveTile disposes its hls.js and `<video>` - their SourceBuffers held
   the last ~10 s behind the live playhead (BACK_BUFFER_S = 10, live-grid.tsx:98) plus what was ahead, i.e. exactly
   the 10 s the user asked to see. All of it is thrown away.
2. Everything of 2.1 from step 2 on, with `?back=` read by the effect at replay-console.tsx:412-426
   (`openLead.current = back`, a "Replay / last 10 s" banner), new players, new playlists (different URL space:
   recordings, not MediaMTX's live HLS, so not even the HTTP cache helps).
3. Where it opens: `until(club, oldest of the streaming ones) - back` (openingMoment). `until` is the end of the
   newest COMPLETE GOP of the recordings, ~2-5 s behind arrival (ESTIMATE from §1); the live picture was 3.9-4.3 s
   behind live (MEASURED, HANDOVER §4 "Live sync"). So "10 s" opens roughly 8-11 s before the picture the user was
   looking at - not "where I am", but within a few seconds of it. The real cost is the cold start (2.1): ~0.9 s on a
   LAN, ~2.3 s on 20 Mbit/s, 4+ s on 10 Mbit/s, while the same video sat in memory a moment earlier.
4. `?at=<epoch ms>` (court clock; within the last 6 h, :413-420) opens exactly at a moment; the live page does not use
   it. The live tiles date their frame with the CLIENT clock (`frameDate = Date.now() - latency`, live-grid.tsx:187-190)
   and the page has no server time, so a direct `?at=` from the live page would carry the tablet's clock error; a
   relative `?ago=` resolved against the server's `initialState.now` would not.
5. If iOS refuses autoplay (Low Power Mode), `wantPlay` silently becomes false (:817-820): the replay opened by
   "Instant replay" sits paused with no "tap to play" prompt (the live page has one; the replay page does not).

### 2.3 Clicking a point on the bar

CODE: scrubber.tsx `down` (:97-105) -> `onScrubStart` pauses EVERY video at once (console :1376-1380) -> `onScrub(ms)`
(:1381-1393): buffered on the leader -> `seekWall(ms, undefined, "settle")`; else a 200 ms timer. `pointerup` -> `end`
(:115-127) -> `onCommit` (:1394-1399) clears the timer and calls `seekWall(ms, wasPlaying)` (a full jump).
`seekWall` (:1012-1098):
- clamps to `[from, until - 300 ms]`; picks the leader (first camera that recorded the moment);
- leader not buffered -> `seek(t, abort)` = `hls.stopLoad(); hls.startLoad(t)` (replay-player.ts:406-422) -> a new
  segment request (startLoad also triggers a playlist delta reload in parallel; hls.js does NOT wait for it:
  `waitForLive` only resets on a new source, hls.js src/controller/base-stream-controller.ts:687-694, 370-385);
- followers that do not have the moment buffered: `held`, loading stopped, paused (:1069-1074);
- if anything must download: `jump` starts and every shown video is paused (:1079-1084);
- followers released on the leader's segment arrival; each downloads its own; the gate as in 2.1.
- Requests: per camera one segment (~0.5 MB) + init if the run changed + a playlist delta; with AHEAD.first = 0.5 s
  hls.js ALSO fetches the next segment whenever the target lies in the last 0.5 s of its segment (half of the
  detector jumps, a quarter of the club ones): ESTIMATE +1.2 MB expected per six-camera jump, during the phase when
  the followers' first pictures are still coming. This is why the measured jumps moved 4.2-5.3 MB for ~2.9 MB of
  pictures (the rest is the 1 s paused lookahead fetched right after).
- What shows: the tiles keep the OLD moment's picture; a spinner after 300 ms (SPINNER_AFTER_MS :67, :966-972). The
  clock already shows the target (:1097). MEASURED paused jump: LAN 0.24 s, 20 Mbit/s 1.5-1.6 s, 10 Mbit/s 2.8-2.9 s.
- At zoom "All" (scrubber.tsx:11-16) a 4 h buffer is ~40 s per pixel on a phone: a tap lands tens of seconds from
  where the finger meant (feels like "it went somewhere else").

### 2.4 Dragging the bar

CODE: every `pointermove` -> `setDrag` (re-render of the bar) + `onScrub(ms)` (scrubber.tsx:106-114):
- inside the leader's buffer: `seekWall(..., "settle")`: the leader seeks on every move (each seek decodes from the
  keyframe); with 3+ cameras the others follow only 250 ms after the finger stops (SETTLE_MS :87, :1087-1089,
  :865-875);
- outside the buffer: nothing until the finger rests 200 ms (:1391), then a full jump; the next move to another
  segment aborts that download (`seek(t, abort)` with a different segment) and starts another.
- What shows while dragging over video not downloaded: the frozen pre-drag picture on every tile + a time bubble
  above the bar (scrubber.tsx:200-213). No thumbnails exist (HANDOVER §10 item 6: "Later: thumbnails while
  scrubbing"). This is the biggest gap against YouTube's feel: the picture does not follow the finger.
- Release -> 2.3.

### 2.5 -10 / +10 (J / L), "10s / 30s / 60s" replay-last, Live / End

CODE: `nudge(±10)` (:1148-1153) -> `seekWall(w ± 10 s)` (no `lazy`: a full jump if anything is missing).
- Playing: kept behind = 30 s leader / 20 s others (BEHIND, replay-player.ts:38) -> -10 is usually in memory on every
  camera (no download; each camera still decodes from its keyframe). Right after a jump nothing is kept behind -> a
  download. +10: ahead = 10 s leader / 4 s others (AHEAD :24-26) -> followers rarely have it -> jump: every video
  pauses, followers download, gate up to 1.5 s.
- Paused: ahead = 1 s (AHEAD.paused :29) -> +10 always downloads; -10 downloads unless played through just before.
  MEASURED -10 paused: LAN 0.25 s, 20 Mbit/s 1.5 s (5.0-5.3 MB), 10 Mbit/s 3.0-3.3 s.
- `replayLast(s)` (:1201-1207) and `goLive` (:1208-1212) = jumps to `until - s` / `until - 6 s` (LIVE_LAG_SEC :62)
  with play; `until` = newest playlist edge among the shown players (`limits()` :996-1003), which is stale for a
  camera whose loading was stopped (hidden, or the tab was in the background, :1462-1476).

### 2.6 +-1 s (Shift+arrows) and frame step (arrows, buttons)

CODE: `step(n)` (:1160-1199): `pause()` (AHEAD drops to 1 s), picks the FASTEST camera that recorded the moment as
leader, computes the next frame from `frameTime` (requestVideoFrameCallback), `seekWall(w, false, "settle")`.
- With 3+ cameras only the leader seeks now; the others 250 ms after the last press (:1016, :1087-1089, :865-875).
- Each seek decodes from the previous keyframe: "~210 Mpx for six cameras, 0.3-0.5 s on an iPad" (comment :83-87,
  MEASURED by the project's readers 2026-12-10).
- Crossing a GOP boundary backwards right after a jump: the previous segment was never fetched (hls.js only loads
  forward; nothing behind exists after a jump) -> a full six-camera jump for ONE frame step (~1.5 s on 20 Mbit/s,
  ESTIMATE from 2.3) plus a whole-GOP decode to its last frame. A referee stepping back from a contact crosses that
  boundary within 0-1 s (detector) / 0-2 s (club) of video: common.
- Forward past the 1 s paused lookahead: a segment download.

### 2.7 Play after pause

CODE: `play()` (:1123-1131): `wantPlay = true`, `applyBudgets()` (ahead 1 s -> 10 s leader / 4 s others); at the
newest moment first jumps 6 s back. The next tick (<= 100 ms) calls `play()` on the leader (:815-821); followers
start when the leader is `running` (readyState >= 3, :828, :893).
- Only ~1 s was buffered ahead while paused, so after ~1 s of play every camera needs its next segment at the same
  moment (six requests, ~3 MB): on 20 Mbit/s the leader can stall ~1 s in (ESTIMATE; MEASURED 7 stalled
  camera-seconds of 90 in 15 s of play on 20 Mbit/s). A follower more than 0.5 s off seeks ahead by its measured
  download time, at most every 1.5 s (CATCH_UP_EVERY_MS :70, :881-887), otherwise +-20 % speed (:889-891).
- On 10 Mbit/s six cameras cannot play at 1x (COMMIT_LOG 12-11: followers trail 1-5 s).

### 2.8 Maximizing a camera (tile button, F)

CODE: `toggleFull` (:1545-1564): `setFullCam`, `setFocus(path)` (:1295-1316): every other camera `setLoading(false)`
(= `hls.stopLoad()`: their in-flight downloads AND their playlist reloads stop) + pause; `master = path`;
`seekWall(currentWall)`; then `requestFullscreen` on the console.
- The same `<video>` and the same stream: nothing new downloads, nothing gets sharper (one rendition only; capped by
  `capLevelToPlayerSize: false`, replay-player.ts:179).
- A detector camera mounts `HiFpsLayer` (hifps-layer.tsx) when paused or below 1x: `POST /api/hifps` -> the court PC
  asks every 1 s (`PLAIN_POLL_S`, court_web/drawn_agent.py:42) -> starts a NEW `drawn_replay.py plain` process
  (CameraRun parses the game's whole CSVs, see 2.10) -> waits under 60 % CPU -> 2 s pieces at 120 fps (MEASURED "4 s
  in 4.9 s" with a game running) -> uploads each (~1 MB) over the club's upload -> the page polls `/api/drawn/<id>`
  every 1 s (hifps-layer.tsx:92-107) -> a new `<video src>` per piece. ESTIMATE ~4.5-7 s from pause to the sharp
  picture; "120 fps..." pill meanwhile. Every pause at a moment outside the pieces starts it again (ASK_EVERY_MS 1.5 s).

### 2.9 Switching cameras (All / VAR / Detector / one camera; ‹ › and , . in full screen); leaving full screen

CODE: `setFocus(f)` (:1295-1316): hidden cameras stop (`stopLoad`), a camera coming back is `held` and aligned by
`seekWall(w)`.
- The camera coming back has the moment buffered (e.g. paused, nothing moved since): instant.
- Otherwise a jump for it. While it loads, its tile shows ITS OLD PICTURE (the moment it was hidden at, possibly
  minutes ago) under a spinner - a wrong moment on screen for ~0.3-2 s.
- If the moment moved more than 4 s past the end of its frozen playlist (stopped players do not reload it), the
  player is destroyed and rebuilt (`refreshStale` :731-741 from the tick :780-788 or `seekWall` :1040): the tile
  goes black "Loading..." (`destroy` clears the element, replay-player.ts:222-231), then a NEW full 4 h playlist,
  a new MediaSource, init, segment = a cold start of that camera.
- `switchFull` (:1566-1573) in full screen = the same, one camera at a time: flipping through angles while playing
  is a cold or semi-cold start per flip.
- Leaving full screen while playing (`leaveFull` :1534-1541 -> `setFocus(back)`): the returning cameras are behind ->
  `jump` -> ALL shown videos pause (:1083), including the maximized one that was playing fine, until the others show
  the moment or 1.5 s pass (GATE_MS). A visible freeze on every exit.
- hls.js 1.7.1 has `pauseBuffering()` / `resumeBuffering()`: "Prevents stream controller from loading new segments
  ... without interrupting playlist loading" (node_modules/hls.js/src/hls.ts:641-660). Hidden cameras could use it:
  their playlists stay current (a ~1.4 KB delta every ~2 s), so no rebuild is ever needed.

### 2.10 Court website: the one-tap replay of a call (tablet "▶ Replay" on LAST CALL, the point log, results)

CODE, browser (`court_web/static/app.js:645-687` `showReplay`):
1. Opens a modal with the text "drawing..." - no picture of any kind.
2. `POST /api/replay {game?, key}` (server.py:522-533 -> `clips.replay` -> `results.find_call`, clips.py:69-91). If
   the clip file already exists the job is "ready" at once (clips.py:87-88) - nothing pre-renders, so only a second
   tap of the same call is instant.
3. Polls `GET /api/clips/<id>` every 700 ms for up to 120 s (app.js:670-674): +0-0.7 s after the clip is done.
4. `video.src = /api/clips/<id>/video` (FileResponse with Range: venv Starlette 1.0.0) -> faststart MP4 -> plays at
   0.5x, looping.
5. The side's other camera (buttons, app.js:683-684) = the whole thing again: a new render from scratch.
CODE, court PC (`court_web/clips.py`, `drawn_replay.py`):
- ONE worker thread for every clip kind (clips.py:65, :251-280); priority only picks the next job (:240-249): a
  replay asked while a MOMENT is being cut waits for that moment (MEASURED 13.5 s for a 17 s moment on 11-29; up to
  the 300 s timeout, clips.py:39).
- A clip waits until its span + 1 s is on disk (SETTLE :36; span = contact -3 s .. +1.5 s, :34): a tap within 2.5 s
  of the contact shows "recording...".
- Every clip spawns a NEW Python process at below-normal priority (`_run` clips.py:289-298): interpreter + cv2 +
  numpy imports (drawn_replay.py:55-62).
- `CameraRun(sdir)` (drawn_replay.py:292-316) re-reads the game's WHOLE `frames.csv`, `live_positions.csv` and
  `calls_live.jsonl` from byte 0 (`_Lines` pos 0, :258-278; `refresh` :448-481), then sorts every row
  (`_calibrate` :490, `_arrivals` :391; `_mp4_frames` :618). The 8 Dec game (36.4 min,
  padel_analytics/inout/output/live/multi_20261208-195856/cam1): frames.csv 6.77 MB + live_positions.csv 3.87 MB =
  roughly 0.35-0.4 million rows parsed in pure Python per clip; ~1 million for a 90-min game. ESTIMATE 0.5-1 s per
  clip and growing with the game's length; not in the 2026-12-11 profile (inout COMMIT_LOG 2026-12-11 (5)).
- `wait_for_cpu` (drawn_replay.py:658-671) before the piece (:865): 0.1 s on an idle PC; above 60 % it loops every
  ~2.5 s for up to 120 s. MEASURED load during real games: 87-90 % CPU with VAR copies at 60 fps / 4000 kb/s, ~50 %
  without copies (inout COMMIT_LOG 2026-12-04). So during a game a tap can sit on "drawing..." until the CPU dips
  under 60 %; if it never does, the parent kills the process at 120 s (clips.py:39, :293-297) and the browser gives up
  at 120 s too -> the replay FAILS after two minutes. (Rule from the owner: under 60 % CPU - the gate exists for a
  reason; the fix is to make the clip cheap or ready ahead, not to drop the gate.)
- Reading: ~75 MB of 120 fps MJPEG for 4.5 s (MEASURED D: 0.63-0.76 s cold, C: 0.02 s; competes with the game's
  ~64 MB/s of writes to the same D: disk); decode of every 2nd picture on 3 threads; draw; libx264 veryfast CRF 25,
  60 fps, 960 px, 2 threads, `+faststart` (:647-655); the whole clip before anything is playable (`--chunk b-a+1`,
  clips.py:326-328, then `communicate()` waits for the process to exit).
- MEASURED totals (inout COMMIT_LOG 2026-12-11 (5)): 1.5-1.6 s with the recording in memory, ~3 s fresh from D:, a
  simulated game 3.8-5.6 s; earlier 3.6 s. Plus the 0-0.7 s poll, plus the MP4 fetch.
- If the tablet uses the tunnel / `/court` address instead of the club LAN address (COURT_WEB.md:319-321 allows
  both), the MP4 goes up the club's upload (already carrying the VAR copies) and back down.

### 2.11 Court website: a "moment" (★ on the tablet, the watch, the point log)

CODE: `POST /api/moments` (server.py:608-647) -> `clips.moment` (clips.py:101-113): queued until its last 2 s are on
disk -> `drawn_replay.py grid` (clips.py:303-322; drawn_replay.py:884-957): every camera, 17 s, 30 fps, 1280 px.
- It reads every 120 fps JPEG of every camera (~1 GB, MEASURED estimate in COMMIT_LOG 12-11) although it decodes only
  30 a second (`frames()` -> `blocks()` reads all bytes in 4 MB pieces, :209-253; picture() only at ticks, :921-932),
  decodes them one after another (no decode-ahead pool here, unlike `Drawer.piece`), and samples the CPU with a
  BLOCKING `psutil.cpu_percent(interval=0.1)` every 30 output frames (:917-918): ~1.7 s of pure waiting per 17 s
  moment even on an idle PC (`interval=None` returns at once).
- The tablet re-asks `/api/moments` every 4 s (app.js:1158) / 5 s x 40 (:1391) to show the QR code.
- The QR page `/m/<token>` (server.py:683-705) says "It is being cut: open this page again in a minute." with NO
  automatic refresh: a player who scans right away must reload by hand.
- Blocks the single clip worker for its whole duration (2.10).

### 2.12 Other entries

- Court site point page "VAR ↗" (app.js:931, :941): `<a target="_blank">` to the VAR replay `?at=` = a new tab, a
  full cold load.
- Browser back to an old replay render: `initialState` older than 10 s is ignored and the first poll goes out
  (:467-484) - correct, one extra round trip.

---------------------------------------------------------------------------------------------------------------

## 3. Every timer, gate, poll and spinner

| What | Value | Where | Effect on the user |
|---|---|---|---|
| Console tick | 100 ms | replay-console.tsx:64, :991 | play after a jump starts on the next tick; followers re-synced each tick |
| Spinner delay | 300 ms | :67, :972 | spinner over the OLD picture after 300 ms |
| Jump gate (playing) | 1.5 s after the leader shows | :80, :805-811 | whole grid paused up to 1.5 s on every playing jump / full-screen exit |
| Hold max | 4 s | :77, :843 | followers wait up to 4 s for a leader that never delivers |
| Jump max | 8 s | :82, :808 | a leader that never shows blocks play up to 8 s |
| Settle (3+ cameras) | 250 ms after the last input | :87-88, :1087 | other cameras lag a step / ±1 s / drag by >= 250 ms |
| Drag fetch debounce | 200 ms of rest | :1391 | nothing loads while the finger moves |
| Catch-up | at most every 1.5 s, lead 0.3-3 s | :70-74, :881-887 | a starved follower jumps ahead in steps |
| State poll | 5 s | :63, :479 | new cameras / epochs / spans |
| Marks + overlay availability polls | 10 s each, first at 0 ms | :100, :541-542, :571-572 | two JSON requests beside the first video |
| Restart after a fatal error | 2, 4, 8, 16, 30 s; counter never reset | :682-686 | late in a long session every failure = 30 s "reconnecting..." |
| Opening lead | 30 s (or ?back) | :55, :421-423 | — |
| Live lag | 6 s behind the newest segment | :62, :1130, :1211 | replay's "Live" ~8-11 s behind arrival (ESTIMATE) |
| hls.js lookahead | first 0.5 / paused 1 / play 10 or 4 s | replay-player.ts:22-33 | see 2.3, 2.7 |
| Kept behind | 30 / 20 s | replay-player.ts:38 | -10 instant only after 10 s of play |
| Index refresh | background 3 s; on request if > 1 s old | recordings.ts:972, :59; index.m3u8 route.ts:24 | timeline edge lag |
| Playlist target duration | 2 s minimum | recordings.ts:54 | hls.js reloads every ~2 s per camera |
| Live page prefetch of replay | 3 s after first picture, URL without ?back | live-grid.tsx:126, :962-971 | — |
| Live back buffer | 10 s | live-grid.tsx:98 | discarded on Instant replay |
| 120 fps: PC poll / page poll / re-ask | 1 s / 1 s / 1.5 s; untaken 20 s; offline back-off 15 s | drawn_agent.py:42; hifps-layer.tsx:48-52, :92-107 | 4.5-7 s to the sharp picture (ESTIMATE) |
| Drawn video: PC poll | 2 s | drawn_agent.py:41 | — |
| One-tap replay poll | 700 ms, give up at 120 s | app.js:670-674 | +0-0.7 s; "drawing..." for up to 2 min |
| Clip settle | span end + 1 s | clips.py:36 | taps within 2.5 s of the contact wait |
| CPU gate | > 60 %: every ~2.5 s up to 120 s; 0.1 s blocking sample | drawn_replay.py:658-671, :865, :917 | during games: long waits or a failed replay |
| Clip timeouts | replay 120 s, moment 300 s | clips.py:39 | — |
| Moments QR poll | 4 s / 5 s | app.js:1158, :1391 | — |

---------------------------------------------------------------------------------------------------------------

## 4. The picture shows nothing (or the wrong moment) although the data is already in memory

1. **Instant replay from the live page** discards the live tiles' buffers - which hold exactly the last ~10 s of every
   camera - and downloads the same moments again from another URL space (2.2).
2. **Jump while playing:** the leader's picture is decoded and ready, but the whole grid stays paused up to 1.5 s
   (GATE_MS) - up to 8 s if the leader itself is the slow one (2.1 step 12, §3).
3. **Followers during a jump** show the moment BEFORE the jump under a spinner (:966-967 says so) - for a referee
   that is a wrong picture, not a loading state.
4. **Settle with 3+ cameras:** after a step / ±1 s / drag inside downloaded video, the other cameras HAVE the target
   frame buffered but move only 250 ms after the input stops (deliberate, to spare the decoder).
5. **Hidden cameras rebuilt** (`refreshStale`): the element is cleared to black and the player rebuilt although only
   the playlist was out of date (2.9). `pauseBuffering()` would keep the playlist fresh.
6. **Opening:** followers stay black "Loading..." while the leader downloads, even when their own segment could
   already be on its way (deliberate: the leader gets the line first).
7. **One-tap replay:** the modal shows text only; the contact frame (which the PC has) is never shown while the clip
   renders; the side's other camera is rendered only when tapped.
8. **Drag over video not downloaded:** the old picture stays frozen; no thumbnail of any kind exists.

---------------------------------------------------------------------------------------------------------------

## 5. What makes it feel slow or stuck, ranked

1. **Bytes per action at full quality in every tile** (§1): ~2.9 MB of pictures per six-camera jump (4-5 MB moved),
   20-25 Mbit/s to play six, ~430 Mpx/s to decode. Physics floor ~1.2 s per jump on 20 Mbit/s. Everything else is
   second order. (HANDOVER §10 item 3 already lists tile renditions as an option.)
2. **No scrub preview:** dragging shows nothing new until release + a full GOP download (2.4).
3. **Instant replay = a cold start of a different page** (2.2), plus a possible round trip before the loading
   screen.
4. **One-tap replay renders on demand** in a new process that re-parses the whole game's CSVs, behind a 60 % CPU gate
   that real games exceed, on one worker shared with moments (2.10). Best case 1.5 s + poll; in a busy game it can
   fail after 120 s.
5. **Frame steps back across a GOP boundary** right after a jump = a six-camera download (2.6).
6. **Play after a paused jump** with only 1 s ahead stalls on slow lines (2.7).
7. **Camera switch / full-screen exit** = stale picture, sometimes a cold rebuild, and a grid-wide pause (2.9).
8. **AHEAD.first = 0.5 s** fetches a second segment on ~half the detector jumps during the critical phase (2.3).
9. **TCP after a pause:** every paused jump on a long-RTT line starts from a small congestion window
   (`tcp_slow_start_after_idle` default on Linux; HANDOVER §10 item 3 lists `=0` + BBR/fq as an option).
10. Smaller: restart back-off never resets (30 s); no tap-to-play prompt when iOS refuses autoplay; the full 4 h
    playlist parsed on the main thread for each of six cameras at open and merged on each reload (unmeasured on an
    iPad); the whole console re-renders 10 times a second while playing (the clock changes each tick, `publish`
    :747-766); the moment page never refreshes itself.

---------------------------------------------------------------------------------------------------------------

## 6. What this means for our system (changes, ordered by effect per effort)

Quick (hours each):

1. **`AHEAD.first` 0.5 -> ~0.05 s** (replay-player.ts:32). Stops hls.js fetching the next segment during the jump
   phase. Effect (ESTIMATE): ~1.2 MB less on the line while the followers' first pictures come; paused jumps on
   20 Mbit/s ~0.3-0.5 s sooner for all six.
2. **Hidden cameras: `hls.pauseBuffering()` instead of `stopLoad()`** (replay-player.ts `setLoading`, console
   `setFocus` :1295-1316, visibility :1462-1476) so their playlists stay current; keep `stopLoad()` only for the
   jump's held followers (whose download must be aborted). Effect: switching to / back from a camera and leaving full
   screen never rebuild a player: one segment (~0.2-0.5 s on 20 Mbit/s) instead of a black cold start.
3. **Restart policy:** reset `restarts` after a camera shows a frame; on 410 restart at once with the epoch in the
   410 body (:677-687). Effect: no 30 s "reconnecting..." late in a session.
4. **Preload hints from the server page:** `courts/[slug]/page.tsx` knows every camera's opening segment URL and init
   key: emit `ReactDOM.preload()` / `<link rel=preload as=fetch>` for the leader's init + segment (and the followers'
   inits), so the bytes start with the page instead of after hydration + hls.js + playlist; the immutable segment is
   then served from the browser cache. Effect (ESTIMATE): -0.3-0.6 s on every open, including Instant replay.
5. **Instant replay opens where the user was:** live page passes `?ago=<leading tile latency + N>`, the console
   resolves it with the server clock (`initialState.now`) - not the tablet's clock. Effect: the replay starts N s
   before the picture just watched, not before the recordings' edge (a few seconds' difference today).
6. **Tap-to-play on refused autoplay** (as the live page has). Effect: no silent "stuck paused" on iPads in Low Power
   Mode.
7. **VPS TCP:** `net.ipv4.tcp_slow_start_after_idle=0` and BBR + fq (HANDOVER §10.3; owner's call, server change).
   Effect (ESTIMATE): a jump after a pause no longer ramps from ~14 KB windows: ~0.2-0.4 s less per paused jump at
   90 ms RTT.
8. **Court site, small:** long-poll or the existing SSE feed instead of the 700 ms poll (-0.35 s average); show the
   contact frame at once in the modal; `/m/<token>` refreshes itself until the clip is made; `cpu_percent(interval=
   None)` in `wait_for_cpu` (-1.7 s per moment, -0.1 s per clip); a replay may not wait behind a moment (a second
   lane, or cancel and re-queue the moment).

Medium (days):

9. **Pre-render every call's replay as it happens** (the server already sees each call within 50 ms:
   `court_web/events.py` `Feed._tick`, :125-160, publishes `type: "call"` at :155-156 - the hook): queue
   `clips.replay(root, key)` for the deciding camera, then the side's other camera, at the lowest
   priority, only while the CPU is under 60 %, skipped rather than waited when busy; a person's tap jumps the queue.
   The current client needs no change (a ready file answers "ready" at once, clips.py:87-88). Effect: the tap ->
   video in ~0.2-0.5 s instead of 1.5-5 s (or a 2-minute failure in a busy game).
10. **A warm clip worker:** one long-lived process holding a `CameraRun` per game camera, refreshed incrementally
    (`_Lines` already reads on from where it stopped), used by replays, spot checks, moments, the 120 fps view and
    the drawn video. Effect (ESTIMATE): -0.5-2 s per clip (no interpreter start, no re-parse of ~0.4 M CSV rows per
    36 min of game, no re-sort), the cost no longer growing with the game's length; the 120 fps view sooner by the
    same.
11. **Cheaper clip encode:** h264_nvenc for clips (the GPU encoder already serves the uplinks; check its session
    count) so the 60 % gate trips less and pre-rendering fits in a game's CPU budget.
12. **Scrub thumbnails (storyboards):** one small JPEG per keyframe per camera (club every 2 s, detector every 1 s),
    made on the VPS from the keyframes the index already knows (decode one frame per GOP: a few per second for six
    cameras), served as one sprite per camera-minute, immutable. The bar shows each camera's thumbnail under the
    finger; the tiles show the (upscaled) thumbnail of the target during a jump instead of the old moment. Effect:
    dragging shows pictures in real time; a jump shows the right moment within ~0.1 s, then sharpens.
13. **Neighbour prefetch after a paused jump:** fetch the previous and next segment of the leader (and of the camera in
    full screen) into the HTTP cache at low priority once every camera shows the target, abort on the next jump.
    Effect: frame steps back across the GOP start and play after pause no longer stall (cost ~1 MB per paused jump;
    cheap once renditions exist).

Large (weeks):

14. **Tile renditions** (HANDOVER §10.3): the NVR's sub-stream for the club cameras (the relay forwards it as a second
    path), a second NVENC output for the detector copies; the grid plays the small one, a maximized camera - and a
    paused frame being judged - the full one (load the full GOP of the frame on screen in the background and swap).
    Effect (ESTIMATE, sub-streams ~0.6-0.9 Mbit/s): a six-camera jump ~0.8 MB instead of ~2.9-5 MB (~0.35 s on
    20 Mbit/s), six cameras play on ~5 Mbit/s (10 Mbit/s lines work), decode load ~4-5x lower on the iPad, and the
    judged camera stays full quality (the owner's "normal quality, not 20 pixels"). hls.js gotcha: with a
    multivariant playlist the level gets a bitrate and `getMaxBufferLength` returns `max(8 x maxBufferSize /
    bitrate, maxBufferLength)` capped at `maxMaxBufferLength` (hls.js src/controller/base-stream-controller.ts:1451-1463)
    = 40 s ahead with today's `maxBufferSize: 60 MB` - set `maxBufferSize: 0` or the AHEAD budgets stop working.
    Today they work only because a lone media playlist has `bitrate: 0` (src/loader/playlist-loader.ts:510, :565) and
    `abrMaxWithRealBitrate` is off (src/controller/abr-controller.ts:489-499).
15. **One player for live and replay (DVR):** bring the replay timeline's edge to ~4 s (index on each finished part,
    not only on a finished GOP; blocking playlist reloads; LIVE_LAG_SEC lower) and play live from it; Instant replay
    is then a seek inside the 20-30 s already in every SourceBuffer: no network, under 0.1 s. Interim: the live page
    plays its own back buffer (raise BACK_BUFFER_S to ~15-20 s) for "10 s" and hands `?ago=` to the full replay.
16. **Finer random access on the detector copies** (0.5 s GOP, or several moof+mdat per GOP so the target frame can
    decode before the whole GOP is in): halves bytes and decode per jump and per frame step; costs some bitrate;
    measure the I-frame share first.

---------------------------------------------------------------------------------------------------------------

## Sources

Code (read 2026-12-12, repo c:\Users\Admin\Desktop\padel):
- var-replay/components/replay-console.tsx; var-replay/lib/replay-player.ts; var-replay/components/scrubber.tsx;
  var-replay/components/live-grid.tsx; var-replay/components/hifps-layer.tsx; var-replay/lib/recordings.ts;
  var-replay/lib/hls-loader.ts; var-replay/lib/http.ts; var-replay/lib/media-auth.ts; var-replay/lib/replay-state.ts;
  var-replay/app/api/replay/[camera]/{index.m3u8,init/[key],seg/[file]/[range]}/route.ts;
  var-replay/app/api/replay/state/route.ts; var-replay/app/(dashboard)/courts/[slug]/page.tsx;
  var-replay/app/(dashboard)/courts/[slug]/live/page.tsx; var-replay/app/(dashboard)/loading.tsx;
  var-replay/app/(dashboard)/replay/page.tsx; var-replay/components/nav-links.tsx; var-replay/next.config.ts.
- var-replay/HANDOVER.md §4 (lines 118-620) and §10 (908-967); var-replay/CLAUDE.md; var-replay/COMMIT_LOG.md
  2026-12-11 (measurement table, lines 113-137).
- padel_analytics/inout/court_web/clips.py; court_web/server.py:515-716; court_web/static/app.js:641-790, 905-950,
  1150-1220; court_web/drawn_agent.py:41-42; court_web/events.py:1-160 (Feed, the 50 ms call follower);
  court_web/results.py:408-441 (find_call); padel_analytics/inout/drawn_replay.py; padel_analytics/inout/COMMIT_LOG.md
  2026-12-11 (5) (lines 14-53) and 2026-12-04 (1138-1160); padel_analytics/inout/COURT_WEB.md:315-328.
- Game folder sizes: padel_analytics/inout/output/live/multi_20261208-195856/{cam1,local} (ls only).
- Libraries (installed source, primary): var-replay/node_modules/hls.js 1.7.1 src/controller/base-stream-controller.ts
  (getMaxBufferLength 1451-1463, waitForLive 687-694), src/controller/abr-controller.ts:472-499,
  src/loader/playlist-loader.ts:510,565, src/controller/base-playlist-controller.ts:54-62, 363-391,
  src/hls.ts:635-660 (pauseBuffering); upstream https://github.com/video-dev/hls.js (same paths).
  var-replay/node_modules/next 16.2.10 dist/client/components/segment-cache/vary-path.js (search params and static
  prefetches). padel_analytics/venv Starlette 1.0.0 responses.py (FileResponse Range support).
- Standards referred to (not fetched in this session): Linux `tcp_slow_start_after_idle`
  https://www.kernel.org/doc/Documentation/networking/ip-sysctl.txt ; RFC 7661 (congestion window after idle)
  https://datatracker.ietf.org/doc/html/rfc7661 ; HLS RFC 8216bis (delta playlists, CAN-SKIP-UNTIL, blocking reloads)
  https://datatracker.ietf.org/doc/draft-pantos-hls-rfc8216bis/
