# Padel VAR — handover

2026-12-13 · Implemented and documented by Codex · Project credit **Codex 6.3 Astra Ultra mode**

For a courtside walkthrough, read [Review a point](README.md#review-a-point).
Section 2 covers the current player controls. Section 4 covers the media and
analysis paths. The dated field observations and benchmark tables describe
their original tests. See [COMMIT_LOG.md](COMMIT_LOG.md) for release history.

**The main address is https://padelab.site since 26 December 2026, 00:19** (`padel_analytics/inout/ops/domain_2026-12-26/domain.py`); 72-62-236-90.sslip.io goes on working beside it. `AUTH_URL` in the server's `.env` is
empty on purpose: people are signed in at the address they opened.

**Deployment on 26 December 2026, 15:53 Baku time, the newest.** Public revision `c314d5a` = padel-full `a223334`, build `vcyfnqCgnTVcqyhFlPVdh`: the videos of a game on the players' phones (`/game/<token>`).
Only `web` was replaced. Way back: the image `infra-web:before-20261226`.

**Deployment on 25 December 2026, 16:14 Baku time.** Public revision `dd183f7` = padel-full `3d8a831`, build `zCivz85nYb-MqGgUZUGX9`: every page fits the court's upright touch screen, the loading
court without squares. Only `web` was built again. The version before it is the image `infra-web:before-20261225b` on the server.

**Deployment on 25 December 2026, 12:37 Baku time.** Public revision `aa1c095` = padel-full `58303d2`, build
`QUpgPLJoJtQRQuw66-i0y`, on the founder's yes: only `web` was built again (two and a half minutes, the old one served
meanwhile), `mediamtx` went on recording. Its new line for a court's third to ninth security camera (`infra/mediamtx.yml`)
takes effect with its next restart. Back: `docker tag infra-web:before-20261225 infra-web:latest`, then `up -d web`.

**Deployment on 13 December 2026.** The site served public revision `8eed690`.
`GET /api/version` returned build `eIubb7NaxNz-_NMH30UpO` and `GET /api/health`
responded successfully. The court service was still on its earlier controller
version, so clients could use the polling fallback. Neither end camera was
streaming during verification. For the next court test see
[known limits](#10-known-limits-and-open-items).

Reading order: this file → `CLAUDE.md` (rules, invariants, lessons) → the top
two entries of `COMMIT_LOG.md` → `docs/DEPLOY.md` before touching the server
→ `docs/CAMERA_SETUP.md` §0 and `infra/club-relay/README.md` before touching
anything at the club.

---

## 1. Historical installation notes

These observations began on 2026-10-25. They record past installations,
camera outages and fixes. Use the current health and version endpoints
to check a running installation.

| | |
|---|---|
| site | **https://padelab.site** — live since 2026-09-03 (until 26 December 2026 as https://72-62-236-90.sslip.io, which goes on working) |
| footage keeper (2026-11-30 → 2026-12-02 06:00 Baku) | systemd `padel-footage-keep.timer` on the server hard-links the club cameras' recording files into `/root/padel-footage` (outside the VAR site; nothing copied) so the court PC can download up to 12 h per camera for development. Stops by itself; `padel_analytics/inout/ops/footage/install.py stop`; delete `/root/padel-footage` once downloaded (README there). |
| version on the server | **public `4449acf` = padel-full `eb8892b`, deployed 2026-12-14 ~14:20 Baku** on the owner's "push and deploy": the replay page's HTML brings the leading camera's first segment (1e1c2f2); web rebuilt only (95 s, build `QjpWxCMkQ5Px0SwpqoR-y`), MediaMTX untouched (up 2 weeks), `/api/health` ok, both club cameras recording. Earlier: **public `4f69ee2` = padel-full `c29118f`, deployed 2026-11-29 ~23:24 Baku** (from the court PC over ssh with the root password from `pi_relay/.env`, the owner's "push deploy"): web rebuilt, MediaMTX recreated, so `overridePublisher: no` on `court1-north` / `court1-south` is live (a second relay waits instead of taking over). `/api/health` ok. (Before: the 2026-10-21 replay rework, `c23b905` = `f430e7f`, and the exports after it.) |
| cameras | two court cameras, relayed from the club since 2026-09-04 by a PC at the club (scheduled task, survives reboots) |
| replay | one continuous timeline per camera over the last 4 h (§4) |
| **detector cameras** (2026-10-26; deployed `baa7111` + MediaMTX recreated; first camera `court1-det-local` recorded the same day) | the in/out system's high-speed cameras as extra angles: the detector PC pushes them while it runs (`live_multi.py run --var`), they record and replay like the club's cameras, a per-camera clock offset lines both systems up (Align, §4 "Several camera systems"). Tested end to end on the dev PC; ship with §7. |
| **look** (2026-10-28; exported as public `c9dd5d9` with the VAR review and the phone/iPad rounds; deployed -- the live page with its new header tabs was seen on the server) | rebranded as **Padel Center Baku**: the club's colours (near-black, lime `#ceff65`, green `#235834`, ball yellow), its logo and its heading face (Bebas Neue, with Inter), a brand login page and courts page with moving parts. The replay console only changed colour and icons; the phone audit passes with the 2026-10-21 numbers. Details: COMMIT_LOG 2026-10-28, "Look and brand" in §9. |
| **detector cameras of any name** (2026-11-03; public `a6e989d`, deployed 2026-11-04 **with** the MediaMTX recreate; build id `uJV-2I1pQ4FS3htr-trkv`) | the kit's cameras at any court join their court as `court1-det-<name>` without a config edit, and an open live page adds and drops their tiles by itself (§4 "Several camera systems"). The in/out project's one-click app sends them with one tick. |
| **club cameras off (2026-11-04)** | North / South not on the site: `/api/health` `"cameras": {}`, and the server's MediaMTX log since its recreate (04:5x UTC) has NO connection from the club relay at all -- not even a refused one, so it is not the publish password. The break is at the club (PC off / asleep / offline, or the `padel-relay` task stopped). Next: AnyDesk to the club PC, run `infra/club-relay/check.ps1`. Also seen with nothing recorded on 2026-10-25 and 2026-10-28 at night. |
| **club relay only on some days (checked on the server 2026-11-27)** | The server is healthy (both containers up 3 weeks, disk 26 %, the detector camera `court1-det-local` publishing and recording that evening). The club relay (from the club's internet address) connected in the kept MediaMTX log only on **2026-11-23 16:45-22:07** and **2026-11-26 14:05-21:16** (Baku time); on 26 Nov both cameras stopped at the same second with a read timeout (the PC or its internet went away, not the relay) and nothing from the club has connected since; the club's address does not answer ping. So the relay works when the club PC is on, and that PC is off or asleep most days. The fix is at the club: on the club PC never sleep + "restore on AC power loss" in its BIOS, or (better) run the relay on a Pi on the club's 192.168.66.x network. **2026-11-28: still nothing from the club** (last push 26 Nov 21:16 Baku; the club's dynamic address answers no port; nothing at the club can be reached from outside). The Pi relay is built: `infra/club-relay/pi/` (README "On a Raspberry Pi instead"), with `overridePublisher: no` on the two club paths so a second relay waits as a standby -- committed, **not deployed** (needs `--force-recreate mediamtx`). Not yet on a Pi: no Pi was reachable. |
| **club relay froze, fixed (2026-12-02, the owner at the club)** | The PC was on (up since 1 Dec 15:24 Baku, sleep never) and the relay streamed from 15:25, but at 16:16 a network drop left both ffmpeg hung for 28 h ("running", sending nothing; `check.ps1` said all fine). `Stop-Process -Name ffmpeg -Force` brought both back at 20:29. Now `relay.ps1` has ffmpeg timeouts (10 s in, 15 s out), so a drop makes ffmpeg exit and restart (patched on the club PC too, `relay.ps1.bak` kept; **restart test passed**: down at 20:34:57, both cameras publishing again at 20:36:27 with nobody logged in), and `check.ps1` reports a frozen ffmpeg (no connection to 1935). The club PC also has an Ethernet address **192.168.77.199/24** now, on the NVR's network. Asked of the owner: BIOS "Restore AC Power Loss = Power On". The club streams arrive as **H.265** again (the NVR was set to H.264 on 2026-09-04). COMMIT_LOG 2026-12-02. |
| **open check** | `/api/health` on 2026-10-25 15:00 showed `"recordings": {"dir": "/recordings", "cameras": {}}` — the site sees the recordings folder, but it was empty. MediaMTX deletes camera folders once the last file is older than 4 h, so this most likely means **the cameras had not streamed for 4 h** (a Sunday; club PC or relay off). It can also mean the volume is mounted wrong. §8 "Replay shows nothing" has the two-minute check. Not verified yet: the new replay page with the real cameras. |

## 2. Player controls

**Control room** lists courts and their feeds. **Cameras** opens live video
and **Replay** opens the recorder. Both links go directly to the court on a
single-court installation. **Courts**, **Game** and **Games** in the shared
navigation lead to the companion court service.

| Task | Where to go |
|---|---|
| Check a recent bounce | In **Cameras**, rewind 10 or 30 seconds or move along the 35-second bar. Pause and choose **Full replay** below the video (**Replay** on small screens) for frame controls. **Back to live** rejoins the stream. |
| Open an older moment | Use the long bar or **Go to time**. With a match on it (**Full match**) both count the minutes of play from the recorded game start. Without one (**Recording**) both go by the clock: the bar says from when to when, **Go to time** asks for hour, minute and second. The separate filmstrip uses court time and offers **All**, **30m**, **5m**, **1m** and **30s** for finer placement; while the video plays it stands still and the playhead walks along it. |
| Move precisely | Double-tap or double-click either edge to move three seconds. In Replay, arrows step a frame, Shift + arrows move one second and J / L move ten seconds. Space or K toggles playback. Rates are 1×, 0.5×, 0.25×, 0.1× and 2×. On short screens tap the rate to cycle. In the players' replay (since 30 December 2026) the keys for one second and one picture stand beside **Play** while the picture stands. |
| The court's own screen | **One page** (2 January 2027; before there were three). The line under the pictures is the whole game, from START to now (after the game: to STOP): pull it, or touch a place on it; its last minutes have the most room. Beside it ten seconds back and on (one second while the picture stands), at its end **Live**. Seven round keys: Closer, 3D, Slow, Play, To my phone, Drawings, Annotate; while the picture stands Slow and To my phone become one picture back and on. No "More" and no way to the Live page. Mark, Calls, Stats, the list of cameras, Go to time, 2× and 0.1×, and a clip's name and length are on a tablet or a computer with a **staff** login. A tablet signed in with the court's own account gets the players' page. Phones have the same line, and keep "More". |
| Check another angle | The list of cameras on the right of the top line: **Both cameras** (or **All cameras**), a pair where a court has more than two, or one camera. **All** goes back to all of them. Closer: **+** and **−** on the picture; pinch or Ctrl/Cmd + wheel up to 10×, then drag. A centre double-tap toggles zoom. |
| Find a decision | **Calls** lists recorded decisions. Pick a time to pause there. P / N play the previous or next point with the lead-in. **Contact** or C pauses on the relevant contact. The in/out system supplies the decision. Wait for the preview badge to clear before inspecting the frame. |
| Check the score | **Stats** shows recorded point and call counts and the last score at or before the cursor. Seek before a point to see the previous score. For a linked game, **Players & match report** opens the companion report. The fallback is **Recorded games**. |
| Inspect tracking | **Drawings** enables scene overlays and analytics; where no game was analysed (a court without line cameras) the court computer draws 30 s round the moment. **Stats → Analytics** toggles the readout. **Annotate** pauses for a sketch tied to that camera and frame. **Done** leaves drawing mode. The sketch stays on that frame until the replay closes. |
| Review a flight | The top **3D** button uses a nearby recorded call or opens **Calls**. Choose **3D** beside a specific call to pause on it. The estimated model follows playback. **Go to contact** returns to the flight. The point strip's **3D** link opens a separate point page in a new tab. |
| Revisit or share | **Mark** (M) flags a moment. **Loop** (O) repeats it and **Rock** (R) moves back and forth. Up to 30 marks persist per court in browser storage while in the buffer. **Save** (S) offers the rally this replay was opened for, or else 10 seconds to a minute (two for staff) around the selected incident or playhead. **Clips** holds saved video: a player finds his own there, staff everybody's. A share link permits viewing without a login. |

The Control room's 10 / 30 / 60 second shortcuts and the equivalent Replay
buttons play recent recordings. **Live** inside Replay seeks about six
seconds behind the newest recording and starts playback. Use **Cameras**
to watch the lower-delay feed. A paused or slowed full-screen detector
camera may also request the original high-speed frames when the 120 fps
switch is enabled. Availability depends on retained footage and the court
computer. A camera frame or estimated flight alone may leave a close call
unresolved.

## 3. Where everything is

| thing | where |
|---|---|
| source of truth | private repo `padel-full`, folder `var-replay/` (the dev PC: `C:\Users\Admin\Desktop\padel\var-replay`). **Never push it** — the owner's standing rule. |
| what the server runs | public repo **github.com/Elchin-Novruzov/VAR-sys-4-ip-cams** — a snapshot of `var-replay/` only. Pushing here is allowed (the owner authorised it). The owner may also commit here from a Mac clone: look for such commits before exporting (§7). |
| server | Hostinger VPS **72.62.236.90**, Ubuntu 25.10, 4 cores, 16 GB, 208 GB disk with 153 GB free (read 23 December 2026), shared with other services (two Mongos, two APIs, MSSQL) behind a **host Caddy**. Project at `/root/padel-var` (a clone of the public repo); containers `infra-mediamtx-1` and `infra-web-1`. **No SSH key from the dev PC** — the owner logs in with the root password or Hostinger's browser terminal and runs the commands. |
| also on the server (since 2026-11-28) | the host Caddy routes **court.72-62-236-90.sslip.io** to `127.0.0.1:18080`: the court PC's own website (Court Control, in the private workspace `padel_analytics/inout/court_web/`), reached through a link the court PC keeps open to the server (`link.py`). Not part of this repo; leave that Caddy block and its link alone when deploying. Also `/root/padel-remote`: RustDesk's server (containers `padel-hbbs`, `padel-hbbr`, host network, ports 21115–21119/tcp + 21116/udp) for remote control of the court PC (private workspace `padel_analytics/inout/ops/remote/`). And `/root/padel-ops`: the alert watcher (container `padel-watch`, host network, the recordings volume read-only) that sends the owner Telegram messages about the court PC, the club cameras, this site and the disk (`padel_analytics/inout/ops/watcher/`). |
| server secrets | `/root/padel-var/.env`: `DOMAIN`, `PUBLISH_PASS` (camera publish password), `MONGODB_URI`, `AUTH_SECRET`, `AUTH_URL`. Never in git. |
| database | the labeling site's MongoDB server, database `var-replay`, collections `users`, `clips`. Logins are created with `pnpm seed-user`. The owner has the admin login. |
| club relay, from 2026-11-28 | **the court PC** (the in/out system's PC, which now lives at the court) relays the NVR itself, inside its website server: private workspace `padel_analytics/inout/court_web/var_relay.py`, switched on and watched in its Admin → System; same stream and push as `relay.ps1`, plus a 60 s stall watchdog. The club PC below is the old way; with `overridePublisher: no` on the club paths it only waits if it is switched on too. |
| club relay (old) | Windows PC `DESKTOP-DK4FDF8` at the club (AnyDesk), `C:\padel-relay\` (`relay.ps1`, `relay.env` with the NVR's relay user password — never in git, `logs\`), scheduled task `padel-relay` as SYSTEM. It reaches the NVR (Dahua, 192.168.77.100) over its **Wi‑Fi**. **North = NVR channel 2, south = channel 8 — never swap.** Full facts: `docs/CAMERA_SETUP.md` §0. |
| test footage | dev PC `var-replay/recordings/court1-*/`: 4.4 h of simulator recording (2026-09-03, 1 052 files per camera) — the only long buffer for testing. `pnpm mediamtx` would delete it (4 h retention); see `scripts/checks/README.md`. |

## 4. How it works

```
CLUB                               VPS (docker compose + host Caddy)                  BROWSER
cameras ─RTSP─► NVR ◄─RTSP─ relay PC ─RTMP─► MediaMTX :1935
                (ch2, ch8)  (ffmpeg -c copy)   ├ records fMP4 to the `recordings` volume
                                               │   /recordings/<camera>/<YYYY-MM-DD_HH-MM-SS-ffffff>.mp4
                                               │   1 s parts, 15 s files starting on a keyframe,
                                               │   deleted after 4 h
                                               ├ live HLS :8888 (internal) ──► web /api/video/hls ──► live page
                                               └ playback /get :9996 (internal): nobody asks it since 2026-12-24
                                    web (Next.js, 127.0.0.1:3000) ◄── Caddy HTTPS ◄────────────── phone / tablet
                                      reads /recordings itself (read-only mount) for replay and saved clips
                                      MongoDB: users, clip records; clip files in the `clips` volume
```

Only 80/443 (host Caddy), 1935/tcp (RTMP in) and 8890/udp (SRT, unused) are
open. Every video byte the browser gets comes through a Next.js route that
checks the session and that the camera is in `config/courts.json`.

### Replay, end to end (since 2026-10-21)

1. **Recording files.** MediaMTX's fMP4 files: `ftyp`, `moov` (video track,
   timescale 90 000; a `udta/mtxi` box with the stream id, segment number,
   the stream time and the **wall-clock time** of the file's start), then one
   `moof`+`mdat` per second. When a file closes, MediaMTX writes its duration
   into `mvhd` — that is how a finished file is recognised.
2. **Index** — `lib/recordings.ts`, one `CameraIndex` per camera, kept on
   `globalThis`. Refreshed **in the background every ~3 s** (`keepIndexWarm`,
   started by `instrumentation.ts`; since 2026-12-11) and at most once a
   second when asked; a request answers at once with an index refreshed in
   the last few seconds instead of waiting for a `readdir` (`fresh()`). A
   refresh: `readdir`, drop deleted files, re-read only the file still being
   written, parse new files (box headers and `moof`s only, never the video
   bytes). Consecutive files of one stream with the same codec setup and no
   gap form a **run**; a new run is a discontinuity. Each file is cut into
   **one GOP per segment** (`SEGMENT_TARGET_SEC = 1`, with half a frame of
   tolerance for the cameras' timestamp jitter): 1 s on the detector cameras,
   2 s on the club cameras (their NVR keys every 2 s). Until 2026-12-11 a
   segment was at least 2 s, two GOPs on a detector camera: every jump
   fetched ~0.95 MB per camera to show a frame that needed ~0.47 MB.
   Segments get sequence numbers that only ever grow. The index has an
   **epoch** (random per process); the server answers before the first build
   is done (a request waits for it).
3. **Playlist** — `GET /api/replay/<camera>/index.m3u8?e=<epoch>`: a live HLS
   playlist of the whole buffer (version 9, target duration 2, independent
   segments, `EXT-X-MAP` per run, `EXT-X-PROGRAM-DATE-TIME` at every file start,
   `EXTINF` with 6 decimals). `EXT-X-SERVER-CONTROL:CAN-SKIP-UNTIL=30`: once the
   player has it, it asks with `_HLS_skip=YES` and gets only the last 30 s
   (~1.4 KB instead of 27 KB gzipped / 550 KB raw for 4 h). A camera whose last
   file is closed and untouched for 10 s gets `#EXT-X-ENDLIST`. Wrong epoch →
   **410** (the server restarted and renumbered; the page starts that player
   again). The target duration stays 2 (`MIN_TARGET_DURATION`) so hls.js
   reloads at the pace it had with 2 s segments. The playlist text and its
   gzip are kept per (epoch, first and next segment, ended) and reused until
   the index changes.
4. **Segments** — `GET /api/replay/<camera>/seg/<file>/<from>-<to>.m4s`:
   frames `[from, to)` of one recording file, remuxed into one `moof`+`mdat`
   with the stream's own timestamps. The same URL always returns the same
   bytes (`immutable` caching). ~0.5 MB per segment (1 s at 4 Mbit/s on a
   detector camera, 2 s at ~2.1 Mbit/s on a club camera).
   `GET …/init/<hash>.mp4`: the init section (video track only).
   These three media routes are outside `proxy.ts` (they check the session
   themselves with `lib/media-auth.ts`, see §4 "Other flows", Auth).
5. **Player** — `lib/replay-player.ts`, one `CameraPlayer` per camera: hls.js
   (MSE, or ManagedMediaSource on iOS 17.1+); the browser's own HLS on an
   iPhone without either. `?engine=native|hls` forces one. Maps video time ↔
   wall clock through the fragments' program-date-time; coalesces seeks; a
   seek into video that is not downloaded drops the running download;
   `frameTime` = the frame on screen (requestVideoFrameCallback). **The
   picture belongs to the moment asked for** (`look`, `partHoles`, since
   2026-12-24): Chrome calls a jump done when the next downloaded stretch
   begins within twice the longest picture it was ever given, and shows that
   later picture. Every club recorder lets one picture stand for a second
   about every 85 minutes; from then on "one second back" could show a
   picture up to 2 s late under a right clock. Now the player asks for the
   moment once more when its segment is in (only paused, one time a jump);
   until then the camera counts as loading. **One picture on or back is one
   picture, in every browser** (`pictureTimes`, `besides`, `rest`): each
   segment says how long its pictures stand, so `frameTime` is always the
   beginning of the picture on screen, a step goes to the middle of its
   neighbour, and a drawn line finds its picture again. Firefox needs this:
   it gives the asked moment as `mediaTime`, not the picture's own, and at a
   pause it shows the next picture already and says nothing.
   **A hole in the internet line is waited out** (`PATIENT`): eight more
   tries, 0.5 to 4 s apart, 23.5 s together, while nobody answers (or with a
   5xx). A 4xx counts at once, as before: the 410 after this site has been
   restarted. The red line comes with the second state poll in a row that
   got no answer; what hls.js says goes to the browser's console. hls.js is
   its light build with its transmuxer worker (`lib/hls-loader.ts`, CLAUDE.md
   lessons). **What it fetches ahead depends on what it is doing**
   (`AHEAD`, `BEHIND`, since 2026-12-11; six full-rate cameras share one line,
   and every byte fetched ahead competes with the picture someone waits for):
   - a jump or the opening, until every shown camera shows the target: only
     the segment holding it (`AHEAD.first` 0.05 s since 2026-12-12; 0.5 s
     also fetched the next segment on about half the detector jumps);
   - paused: 1 s for the camera the clock follows (a maximized camera is
     that camera), 0.05 s for the others (`AHEAD.pausedFollower`; never 0:
     hls.js loads nothing at 0), raised to 1 s when frame steps or ±1 s
     bring a camera within 0.3 s of its segment's end. It was 1 s for every
     camera, and 4 s before 2026-12-11: a paused jump moved ~15 MB on six
     cameras to show 5 MB;
   - playing: 10 s for the camera the clock follows (and every camera when
     one or two are shown), 4 s for the others when more are shown;
   - kept behind the playhead: 30 s for the camera the clock follows, 20 s
     for the others (it was 60 s each: ~180 MB of video memory on an iPad
     with six cameras).
   - **A hidden camera is parked, not stopped** (`park()`, since
     2026-12-12): `hls.pauseBuffering()` keeps its playlist current and
     loads no segment, so a camera shown again (a camera switch, leaving
     full screen) costs one segment, not a black rebuild from a new 4 h
     playlist. `stopLoad()` is kept for the cameras held during a jump and
     for a background tab.
   - hls.js is **1.7.5, pinned** (it fixes `stopLoad()` during a load
     restarting loads, and the backward-seek abort). Its light build exports
     the same as 1.7.1's; `scripts/copy-hls-worker.mjs` takes its worker.
6. **Console** — `components/replay-console.tsx`: the server page hands it
   the first state, then it polls `/api/replay/state` every 5 s (recorded
   spans, epoch, ended); a 100 ms tick keeps the videos on the user's intent
   (play/pause) and **every other camera on the clock of the one it
   follows** (the camera in focus, else the first shown camera that recorded
   the moment):
   - **Opening.** The page can preload the newest content-addressed MP4
     initialization header for each available camera while hydrating.
     Each playlist still determines the actual header and target segment.
     Playback normally starts 30 s (or `?back=`) before the newest time
     shared by streaming club cameras, falling back to the streaming
     cameras available. `?at=` specifies an exact court timestamp.
     **`?ago=<s>`** (since 2026-12-12) opens at the server's clock when the
     page was rendered (`initialState.now`, never the tablet's clock) minus
     that many seconds. **Full replay** sends the frame on screen
     this way. **`&paused=1`** requests a paused opening. A single live
     camera also passes **`&camera=<path>`**. If that path has a recording,
     the console starts focused and parks the other HLS players. Otherwise
     it opens the grid. A requested moment still ahead of the recording is
     reached once the playlist has it (`openExact`, 15 s, cancelled by a move).
     Precedence: `at` > `ago` > `back`. When no camera covers the moment the
     leader is a streaming camera (the newest `until`), never one that
     stopped hours ago (`openingLeader`).
     **The leader's first segment comes with the HTML** (since 2026-12-13,
     `lib/replay-preload.ts`): the server computes the same moment, focus
     and leader with the same functions (`lib/replay-opening.ts`, shared by
     the page and its server: change them there only) and names the segment
     hls.js will ask for first (`CameraIndex.openingSegment`: the playlist's
     dates, `timeAt` with snap, the segment holding the position). The page
     preloads it and its init; hls.js then takes them from memory (one
     request each, checked on four kinds of opening). On a phone profile
     (CPU ×4, 10 Mbit/s, 60 ms) the first picture came at 1.27–1.35 s
     instead of 1.84–1.97 s; LAN unchanged (§9). Not the playlist: it is
     `no-store`, and Chrome downloaded a preloaded copy and then the
     player's own. Nothing for a browser that plays HLS itself (an iPhone
     before iOS 17.1, `?engine=native`). A miss costs one segment.
     Since 2026-12-29 the page's first script (`openingScript`,
     `lib/live-opening.ts`) asks at once for the lists of every camera shown
     and, with two cameras, for the other one's first segment;
     `lib/live-opening-client.ts` hands them to hls.js, each once.
   - **Likely jumps** (`lib/replay-ahead.ts`, 2026-12-29): the last rally,
     the points on the list and ten seconds back are fetched while nothing
     else loads, one segment at a time, not on a phone's own data.
   - **Previews** (since 2026-12-12; YouTube's storyboards, Apple's I-frame
     playlists): a tile that must download its target shows that moment's
     keyframe thumbnail (`/api/replay/<camera>/thumb/…`, `lib/thumbs.ts`,
     §4 "Keyframe thumbnails") at once, as an `<img>` over the video with a
     "Preview −0.6 s" badge (the keyframe is up to 1 s before the moment on
     a detector camera, 2 s on a club camera), covering the drawings. It
     goes the moment that tile presents the real frame (rVFC). While a
     finger drags the bar (or a mouse hovers it), every tile shows its
     thumbnail at the moment under the finger, and the bar's bubble shows
     the focused camera's, labelled; the video itself still seeks on
     release or when the finger rests. Never during frame steps, ±1 s or
     Rock; a camera whose thumbnails keep failing gets none for a minute.
     This replaced the old picture under a spinner during a jump.
   - **Full match** and **Recording** use the same scrub path as the
     filmstrip. Buffered frames follow the pointer. A 200 ms rest allows
     an unbuffered seek. Release on the elapsed bar commits paused.
     Release on the filmstrip restores the previous play state.
   - **After a jump** the leader usually gets a head start. Followers
     can request their segments on `FRAG_LOADED`. For a committed seek with
     up to six visible cameras, `CameraPlayer.canOverlap()` also permits
     parallel requests when the last substantial transfer spent most of its
     time waiting for the first byte. Cold starts, drags and slow links keep
     the leader first. The console reads the outgoing camera's clock before
     switching angles, so an old parked frame cannot reset the target.
     A playing jump waits at most 1.5 s for the slowest camera.
   - **Steps, ±1 s and drags** with three or more cameras shown: since
     2026-12-12 the first press moves every camera that has the frame
     downloaded at once; while presses repeat, the others follow at most
     every 100 ms (`FOLLOW_EVERY_MS`, `followsNow`) and land on the exact
     frame when the input settles (`SETTLE_MS` 250 ms). Until then every
     follower waited the 250 ms after each press: a frame step took
     0.36–0.55 s, now 0.03–0.09 s. A frame step right after ±1 s or a jump
     starts from the clock's moment, not from a camera still loading
     (`STEP_GRID_SEC`).
   - **Stuck states** (2026-12-12): a camera's restart back-off resets once
     it shows a frame; a 410 restarts that camera at once with the epoch in
     its body; when the browser refuses `play()` (iOS Low Power Mode) a "Tap
     to play" button appears; leaving full screen no longer pauses the
     camera that is playing.
   - **While playing** a follower is held in step by ±20 % speed nudges, and
     only seeks (ahead, at most every 1.5 s, by the measured catch-up lead)
     when more than 0.5 s off.
   - The page re-renders only when what it shows changes (`publish`), not
     every tick.
   ● Live plays 6 s behind the newest segment so it never stalls at the
   edge. `components/scrubber.tsx` is the bar (its box is read once per
   drag).

### Keyframe thumbnails (since 2026-12-12)

`lib/thumbs.ts`, started by `instrumentation.ts` beside the index warmer:
every 5 s, camera after camera, the GOPs the replay index cut since the last
pass go to ONE ffmpeg per camera as an fMP4 on its stdin (the session's init,
then each keyframe as its own moof+mdat). ffmpeg decodes only those keyframes
(H.264 and H.265), scales them to 400 px and writes JPEGs, renamed into
`CLIPS_DIR/thumbs/<camera>/<file>/<from>.jpg`: the same `<file>`/`<from>` as
the segment URL. One thread, lowest priority, never two passes at once. A
recording's thumbnails go with it (checked once a minute).
- **Route:** `GET /api/replay/<camera>/thumb/<file>/<from>.jpg`, outside
  `proxy.ts` like the segments and checking the session itself
  (`mediaRefused`). It answers `private, max-age=86400, immutable`, makes a
  missing one on request (at most two ffmpeg at a time, 3 s), else 404 (the
  page shows no preview).
- **Settings:** `THUMBS=0` off, `THUMBS=request` only when asked (no
  background work), `THUMBS_WIDTH` (400), `THUMBS_FFMPEG` (ffmpeg on PATH; the
  Docker image now installs ffmpeg). A missing ffmpeg is said once and pauses
  the job 10 minutes.
- **Cost** measured on the dev PC: ~8 ms of CPU per detector keyframe (one a
  second), ~57 ms per club keyframe (H.265 1440p, one every 2 s): about a
  tenth of one core for six cameras; ~14 KB per thumbnail.
- A thumbnail is a **preview**: up to 1 s (detector) or 2 s (club) before the
  moment. The page labels it and never shows it for a frame step; a call is
  never judged on it.

### Several camera systems on one clock (since 2026-10-26)

```
DETECTOR PC (in/out project, at the court a few hours a week)
OV9281 120 fps ─► live_court.py capture ffmpeg ─┬─► detector + lossless recording (as before)
(this PC / Pi 3 / Pi 5)                          └─► fps=60, NVENC H.264 4 Mbps, `fifo` (drops, never blocks)
                                                     ─RTMP─► MediaMTX court1-det-<name> (recorded like the rest)
```

- Paths: `court1-det-<camera name>`. Since 2026-11-03 **any** name: the kit
  goes to other courts with other cameras (the in/out project's Court
  Control app names them). MediaMTX takes them through one regex path,
  `~^court[0-9]+-det-[a-z0-9][a-z0-9_-]{0,23}$`, and `lib/courts.ts` adds a
  detector camera to its court once it is publishing or has recordings
  (`Detector · <name>`, `fps: 60`). `config/courts.json` lists the club's
  four (`-local`, `-pi3cam1`, `-cam1`, `-cam2`) only for their labels. The
  publish user is the club relay's (`cam` + `PUBLISH_PASS`, path rule
  `~^court`).
- The live page asks `GET /api/live/cameras?court=` every 6 s and refreshes
  itself when the list changes: a detector camera's tile appears within
  seconds of the run starting and goes when it stops, with no reload (the
  club's tiles keep playing). Measured 2026-11-03 on the dev PC with the app
  driving a two-camera run: see COMMIT_LOG.
- **Why an offset:** a recording's wall clock is when the stream reached
  MediaMTX; the club cameras come camera → NVR → relay PC → internet, the
  detector cameras camera → PC encode → internet, a second or more apart.
  `lib/offsets.ts` keeps one offset per camera (Mongo `camera_offsets`,
  `_id` = path), added to every recorded time: `/api/replay/state` returns
  spans already shifted (+ `offsetMs`), `CameraPlayer.offsetMs` shifts its
  playlist times, `lib/clips.ts` cuts each camera at `start − offset`.
  `PUT /api/replay/offset` (staff/admin) saves one; the page picks saved
  offsets up within 5 s (unsaved Align drafts win locally).
- Measured on the dev PC (simulated NVR camera + a detector clip through
  the real capture code, 2026-10-26): both cameras on the same moment
  within 13–15 ms paused and after −10 s; a frame step 16 ms; Align +0.1 s
  moved only the detector's picture and re-lined it up (15 ms); live page
  shows the streaming detector camera; with the server unreachable the
  detector kept 120 fps, 0 frames dropped, recording intact.

The old design (until 2026-10-21) fetched 40 s windows through MediaMTX `/get`;
rolling back past a window's start re-downloaded ~40 MB (16 s of frozen
picture on a phone on 4G, measured). Don't go back to it.

### Live sync (since 2026-10-28)

Since 2026-12-07 the live page has the replay page's camera choice (All /
VAR / High-speed / one camera; hidden cameras are not loaded) and full screen
per camera (⤢ or F, ‹ › or , . for the other cameras, the instant-replay
buttons kept), and its badge says what really comes in (Live, Live · 2/3,
No signal). The replay page's full screen covers the whole console (one
camera, every control) and focuses that camera, so the hidden ones stop
downloading; incidents are kept in the browser per court (a reload keeps
them).

The live page brings the cameras' lists in its HTML and asks for the first
pieces before its scripts are here (`lib/live-opening.ts`, 2026-12-29; what
is handed to hls.js must have its whole address, or it stops waiting for the
next piece and the tiles drift apart: run `live-sync-check.mjs` after any
change there).

The live page uses `lib/live-transport.ts` to select low-latency HLS parts
for hls.js over HTTP/2 or HTTP/3 on suitable connections. A blocking playlist
and a positive part duration are required. HTTP/1, data saver, reported
2G/3G, a stream without usable parts or two qualifying playback stalls within
20 seconds restore whole segments for the grid. This protects bandwidth
and keeps blocking requests from occupying all HTTP/1 connections.

Short rewinds use the video each visible camera already holds. If a
participating camera cannot reach a requested older frame, the live page
hands off to the recording timeline. Opening **Full replay** explicitly
pauses on the selected frame and transfers the calibrated time. Returning
to a previously hidden live camera can end an in-place rewind.

**Dating a frame.** The frame on screen is dated by its distance behind its
own live edge (hls.js `latency`: the newest playlist's edge plus the time
since it came; Safari: the end of `seekable`), plus the camera's Align
offset. Not by PROGRAM-DATE-TIME: MediaMTX 1.20.1 writes it on its live
playlists (the 2026-10-28 note "no PROGRAM-DATE-TIME" was an older release),
but it is not one clock across the cameras: on 2026-12-11 the newest date
trailed now by 1.2–6.8 s, differently per camera, and lining the tiles up
by it threw them 3.5–7 s apart.

**One delay for every tile.** `livePlan` accounts for Align offsets. With
parts the minimum is the largest of 1.4 s, four part durations and the
server's advertised part hold-back. With whole segments the grid allows
at least 2.5 s and at least one segment plus 1 s. The target measures delay
behind the stream edge. Camera capture and upload add their own latency.
Every 0.5 s (`steer`):
- a tile behind its target plays at up to 1.1×, only with a second of video
  downloaded ahead (speeding up on an empty buffer is the next stall);
- a tile ahead plays at down to 0.9×;
- a tile 0.75 s or more off whose target is already downloaded jumps there;
- a tile more than 5 s behind jumps forward even if that needs a download;
- it never jumps back into video that is not downloaded, and a stalled tile
  is left out until it plays again.

Why: until 2026-12-11 the delay was three low-latency segments (3 s on a
detector camera, 6 s on a club camera), the sync could only slow tiles down
(0.8–0.98× toward the slowest one), and it threw the detector tiles 3 s back
into video they had never downloaded. On a 20 Mbit/s line every stall pushed
the whole grid further back: 10–13 s behind live and drifting, 26–27 of 120
camera-seconds stalled in 20 s of watching; the low-latency parts also meant
5–6 requests a second per camera.

**Other behaviour:**
- The club cameras start first. Detectors follow when those feeds play or
  after a head start of 250 ms on eligible connections and 1 s otherwise.
- A hidden tile (camera choice, full screen) stays mounted but stops
  downloading; shown again it jumps to its target as soon as its next
  playlist lists it (`resume`, at most 3 s wait).
- A page hidden for 30 s (another app, the screen off) stops every player
  and starts afresh when it is back.
- A dropped player starts again after 0.5, 1, 2, then every 4 s (it was a
  flat 5 s after hls.js's own retries); a 404 from MediaMTX (its session
  gone) restarts it at once. A detector camera that leaves the publishing
  list keeps its tile 15 s, reconnecting.
- **A camera that comes back** (since 2026-12-24; before, 9 of 11 open pages
  stayed black for good). MediaMTX's first playlist then has one real segment
  behind six gaps; hls.js 1.7.5 asks for a gap, gives it up, throws the real
  one's download away with it and waits for ever. So a tile begins at the
  first real segment (`pastGaps`, `lib/live-transport.ts`). For every other
  reason of that kind each tile is looked at once a second (`Stuck`): no
  moving picture and no byte for 8 s while its playlist goes on, and it
  starts again like a dropped one. Not a tile that is hidden, paused, rewound
  or waits for a tap; on a slow line the bytes keep coming, so it is left
  alone too.
- Offsets come with the page and with `/api/live/cameras` every 6 s.

Measured on six cameras (production build, 20 Mbit/s, 90 ms, two runs of
60 s, 2026-12-11): the first picture after 1.5 s, all six after 3.1 s, 0–1
stalled camera-seconds out of 360, every tile 3.9–4.3 s behind live;
`live-sync-check.mjs`: 120–320 ms apart at rest, a tile knocked 1 s or 3.5 s
back in line within a few seconds. The header says "In sync" up to 120 ms
(so with whole segments it often reads "Syncing 0.2 s").

Both players use **hls.js first** (the replay always did). Chrome now
answers "maybe" to `canPlayType("application/vnd.apple.mpegurl")`; the live
page used to take the browser's own HLS whenever that was true, and in
Chrome that left the second camera on a black tile with MediaMTX's
low-latency playlists. The browser's own HLS is only for phones without
Media Source.

### Drawings, analytics and call review

**Drawings** below the pictures enables the scene and the analytics readout.
**Stats → Analytics** toggles the readout independently. On a full-court
angle with a nearby call, enabling Drawings can request tracked ball flight.
Use **Ball path** or **Nearest ball path** to request another. The orange
wall outline belongs to detector views. Camera changes and timeline movement
alone never start analysis for a different call.

Without a call, and where no whole game's drawings lie (`/api/overlay/available`), the same switch asks for the moment on screen
(since 2026-12-25; `drawings` in `replay-console.tsx`): the court's lines, the players' frames, the ball and its bounces come with
the 3D's scene (`scene.drawn`, `match_analytics/quick3d.py`), the first after 1-2.5 s. On a standing picture they grow to 20 s after and 10 s before it. On a PLAYING one
(since 29 December, `lib/scene-shelf.ts`) they begin at the tapped second and go on for 23 s, the next stretch is asked for 11 s before the last one ends, and the pictures wait together where the drawings or the 3D are not there yet
(`useCallReview().follow` / `holds`): at most 30 s, only while they are on their way, and no longer than 8 s when the court's computer says nothing (`Patience`). The same seconds are never asked for twice. They are asked for before the tap too, while somebody watches. The open 3D takes new seconds without being built anew. They exist for the two cameras at the ends of the court. A court without line cameras has its drawings only this way. An older court computer sends no `drawn`: then
only the ball's trail is drawn, as before.

**Stats → Drawn video** is available with detector footage. Opening the
panel shows a range choice. **Last 2 min** or **Around the moment on screen**
requests detector video with the drawings rendered into it. The latter
asks for 60 seconds before and 30 seconds after the playhead. This separate
workflow depends on the court computer. Ordinary Save clips contain the
recorded camera video.

For playback overlays, the court computer uploads time-stamped shapes per
camera. The browser draws them on a canvas in sync with the current frame.

```
COURT PC (padel_analytics)                        THIS SITE                           BROWSER (replay page)
per camera: lines, wall, box  ──PUT static──►   CLIPS_DIR/overlay/<camera>/static.json
people, ball, events, panel   ──PUT chunk/<minute>─► …/<minuteStartMs>.json (24 h)   ◄── GET /api/overlay/<camera>?from&to
(re-sent as the minute grows)                                                         ◄── GET /api/overlay/available (10 s)
estimates its stream delay    ──GET stream?path──► MediaMTX readyTime + serverNow
```

- **Clock.** Every uploaded time is epoch ms on **that camera's own
  recording clock** (the clock of its MediaMTX recording files, before its
  Align offset). The page takes the frame on screen (`CameraPlayer.frameTime`
  → `wallAt`, court clock), subtracts the camera's `offsetMs` and looks the
  shapes up at that moment. The PC can line its times up with the recording
  clock through `GET /api/overlay/agent/stream?path=` (`serverNow`, and
  `readyTime` = when MediaMTX saw its stream become ready). Since 2026-12-10
  the PC uses `serverNow` only (its clock skew, asked a few times on one
  kept-open connection) + the network's one way + 12 ms: MediaMTX starts
  each 15 s recording file at the arrival of its first frame, except a
  stream's FIRST file, which it pins to `readyTime` -- ~1.6-2 s after the
  first frame. Timed by `readyTime`, every drawing sat ~2 s late (8 Dec:
  1.9-2.4 s). Consequence on this site: a detector stream's first 15 s are
  placed ~2 s late on the replay (the next file then starts ~2 s "early",
  outside JOIN_TOLERANCE_SEC: a new run in `lib/recordings.ts`).
- **Coordinates** are pixels of the camera's native picture (`size` [w, h]:
  club CCTV 2560×1440, detector cameras 1280×800), scaled to the picture's
  rectangle inside the tile (object-fit: contain; nothing is drawn over the
  letterbox bars). One size per camera.
- **Static layer** — `PUT /api/overlay/agent/<camera>/static`, replaced on
  each upload:
  `{camera, kind: "cctv"|"detector", size: [w, h], farEnd?, mapFlip,
  lines: [[[x, y], …], …], polygons: [{role: "wall"|"box"|"court", label, points}]}`.
  `mapFlip` true draws the analytics map with y = 20 m at the top (the
  camera at the y = 0 end), false y = 0 at the top; the map is turned round,
  not mirrored (x = 0 on the left only with y = 20 at the top; court metres
  right-handed, x growing to the right looking from y = 0 towards y = 20).
- **Minute chunks** — `PUT /api/overlay/agent/<camera>/chunk/<minuteStartMs>`
  (`floor(t / 60000) * 60000`; the PC re-sends the whole minute as it grows,
  each PUT replaces it):
  `{camera, start, end, size, boxes: [[t, [[x0, y0, x1, y1, label, team], …]], …],
  ball: [[t, x, y], …], events: [{t, type: "bounce"|"shot"|"call", x, y, label,
  detail, color: "in"|"out"|"info"}], panel: [[t, {rally_s, shots, players:
  [{label, team, x, y, dist_m, kmh}], ball: {x, y, z}|null, last_shot: {kmh, by,
  type, t}|null, score}], …]}` — people ~12.5 Hz, panel ~2 Hz, court metres
  x 0–10 across, y 0–20 along, the net at 10. Any array may be empty or
  missing.
- **Checks** (`lib/overlay.ts`): Bearer token = `DRAWN_AGENT_TOKEN` or
  `PUBLISH_PASS` (the drawn replay's `agentAuthorized`), the routes public in
  `proxy.ts`; camera `^court[0-9]+-[a-z0-9][a-z0-9_-]{0,40}$`; at most 4 MB
  as sent and 4 MB of JSON after gunzip (`Content-Encoding: gzip` accepted);
  a minute within the last 24 h; every field type-checked (400 names the
  first bad one, e.g. `boxes[3][1][0]: not a number`), unknown fields
  dropped, arrays sorted by time, coordinates rounded to 0.1 px. Files are
  written through a temporary file; chunks older than 24 h are deleted when a
  new one is written.
- **Readers** (session; the camera must be one of a court's, `getCamera`):
  `GET /api/overlay/<camera>?from=&to=` (span ≤ 10 min) → `{static, chunks}`,
  the stored files passed on as they are, gzipped, with an ETag
  (`If-None-Match` → 304: the page re-asks a growing minute every 5 s and an
  unchanged one costs nothing). `GET /api/overlay/available?court=` →
  per-camera availability, including layer type and spans on the camera clock.
- **The page** starts with both overlay flags off on each new load.
  `/api/overlay/marks` supplies point and call navigation independently.
  The browser polls `/api/overlay/available` only when a flag is enabled.
  If a layer has no data here, follow the hint to the relevant camera or
  time. The independent 120 fps preference is stored per browser.
- **Drawing** (`components/overlay-canvas.tsx`, `lib/overlay-draw.ts`): two
  canvases per tile. *Drawings* sits inside the element ZoomPan transforms
  (pinch zoom and pan move it with the picture; lines and labels keep their
  size on screen, the canvas is redrawn sharper when zoomed, up to 4 Mpixel):
  court lines thin white, the wall orange, the box cyan dashed with its label,
  people boxes in their team's colour with a label chip (the sample nearest
  the frame, within 0.2 s), bounces (rings) / shots (a chip) / calls (a large
  IN green / OUT red and the detail) of the last 2 s fading, and the ball last,
  over everything: its trail of the last 0.6 s and a dot at the frame's sample
  (the nearest one when it is at most 20 ms after the frame, else the latest
  within 0.15 s before it: strictly "at or before" showed the previous
  frame's ball whenever the PC's times sat a few ms after the frame's).
  *Analytics* sits in the tile, not zoomed: a top-down court
  (≈ 25 % of the tile wide; skipped when the tile is too short) with the
  players and the ball, and a card with the rally time and shots, the last
  shot, each player's distance and the score (a small tile: a shorter card);
  "No analytics at this moment" when there is no panel sample within 1.5 s;
  on a detector camera the last IN / OUT call instead (word, time, detail).
  One cache per camera fetches the minute shown and the ones either side;
  requestAnimationFrame redraws only when the frame, size, zoom or data
  changed, and stops in a background tab. Colours are the `--ov-*` tokens in
  `globals.css`. The canvases carry `data-t` (the camera-clock moment drawn)
  for browser checks.
- **Try it locally:** `pnpm overlay-demo` (`scripts/overlay-demo.ts`) uploads
  a made-up court, four players, a ball and calls for the last 10 minutes of
  `court1-north` / `court1-south` with the agent token from `.env.local`;
  `WATCH=1` keeps sending the growing minute, `CAMERAS=court1-det-<x>` gives
  a detector camera's drawing. Measured 2026-12-03: see COMMIT_LOG.

### The 120 fps view of a maximized detector camera (2026-12-07)

The owner, on a maximized detector camera at 0.25×: "we need to see the 120fps
version ... so we can see more clear". The site records a detector camera as
the court PC uplinks it -- the court "col" sends 25 fps, 960 px, 1000 kb/s to
spare the club's upload and the PC -- so 0.25× is about 6 pictures a second,
soft. The court PC keeps every frame (`raw.mkv`, 120 fps, 1280×800).

- **Asked for:** `components/hifps-layer.tsx`, mounted inside the maximized
  detector tile's ZoomPan while the viewer's switch is on (`var.hifps`, on by
  default; the pill "120 fps" under the camera's name). When the replay is
  paused or below 1× and no request holds the moment, `POST /api/hifps
  {courtSlug, camera, at}` (`at` = the moment on screen minus the camera's
  `offsetMs`: the camera's own recording clock) → a `kind: "plain"` request in
  `lib/drawn.ts`, 2.5 s before to 5.5 s after. A newer moment of the same
  camera supersedes an unfinished request (its chunks get 410, the PC stops).
  Slow play nearing the end of what it has asks for the next seconds
  (`before: 500`) 2 s ahead.
- **Made:** the court PC's drawn agent has a second worker that polls
  `/api/drawn/agent/next?court=..&kind=plain` every second (a two-minute
  drawing never holds it up; an older agent that does not ask never gets
  these). It finds the game that recorded the camera at that moment and puts
  the moment on its clock with the offset the overlays measured for that game
  (`<run>/overlay_delay.json`, + the admin's "VAR drawings: shift"), runs
  `drawn_replay.py plain` (every frame, grey, full size, x264 veryfast CRF 22,
  a keyframe every 0.2 s, no B-frames, below-normal priority, waits under 60 %
  CPU) and sends 2-second pieces, the one holding the moment first, then the
  one before it, then onwards. Measured on the court PC with a game running:
  4 s in 4.9 s, about 1 MB per 2 s of an indoor scene.
- **Played:** each piece is a muted `<video>` over the camera's picture (same
  16:10 box, so the drawings and zoom line up). Every animation frame it takes
  the camera player's moment (`wallNow`, court clock), finds the piece holding
  it and puts that piece there: paused, seeked to the frame (within a quarter
  of a 1/120 s frame); playing, `playbackRate` = the console's rate × (video
  length / real span) and re-seeked when 80 ms off. A piece's `start` / `end`
  are its first frame and the end of its last, so a Pi camera recording under
  120 fps in dim light still plays at true speed. Outside the pieces the plain
  picture shows. The console's frame step uses the camera's real rate while
  the view shows (`fpsOf`), so ← → step 1/120 s; `CameraPlayer.hifpsWall` is
  the moment of the sharp frame, which the Drawings use.
- **Says** (the pill): "120 fps" (its rate, accent, when showing), "120 fps…"
  with "Getting 120 fps from the court computer…", "120 fps unavailable" with
  why (the court computer not connected -- asked again after 15 s --, no
  recording of that moment, the game not lined up with the site, or nobody
  took the request in 20 s: a court PC whose website is older than this view),
  "120 fps off".
- **Costs:** nothing until someone maximizes a detector camera and pauses;
  then ~4 MB per 8 s from the club's upload, and a few seconds of one CPU
  core at below-normal priority.

### The court PC's calls and points on the replay (2026-12-08)

From PADLAB's court screen: every point, and how it ended, one tap away on
the replay.

**What the court PC sends.** While a game runs with the VAR uplink,
`court_web/overlay_agent.py` sends the game's **marks**:
- every line call the court was given: the two-camera decision, with the
  players' fix;
- every point of the padel score (`score.point_log`): who won it, how it
  ended, and the score after it, e.g. `30-[40]` or `GAME 0-[1]`.

**How it travels:**
- `PUT /api/overlay/agent/marks/<court>/<run>`, the whole list each time it
  changes (a 90-minute game is ~600 marks, ~15 kB gzipped);
- the same Bearer token as the drawings;
- stored as `CLIPS_DIR/overlay/_marks/<court>/<run>.json` (`lib/marks.ts`)
  and kept 24 h, as the drawings are.

**The clock.** Each mark is timed on ONE camera's recording clock and names
that camera:
- a call and an automatic point: the camera that decided the call;
- a tapped point: the first camera with a known offset.

The console adds that camera's Align offset, the same convention as the
drawings.

**What the console does** (`components/points-strip.tsx`; it reads
`/api/overlay/marks?court=` every 10 s):
- **The bar:** a green / red tick at the bottom per IN / OUT call, and a
  lime pin per point (`Scrubber` `events`).
- **The points strip** (only when the bar holds some):
  - the count (point on screen / points on the bar);
  - ‹‹ / ›› previous / next point (P / N): a point plays from 4 s before
    its deciding contact. A tapped point plays from before its last call,
    else 6 s before the tap. "Previous" restarts the point on screen once
    1.5 s into it, as a media player does;
  - the middle button: the point on screen ("#3 Reds · OUT glass first N ·
    30-15"), or the verdict of the call on screen;
  - **Contact** (C): stops on the frame of the call that decided the point
    on screen, else the call nearest the moment shown.
- **Verdict card.** A paused replay near a call can display the decision
  and source. The card is suppressed on small screens, during playback,
  in the 3D pane and while Drawings is on. The point strip still identifies
  the relevant call.
- **A phone on its side, or a small phone upright (under 640 px tall),**
  has room for one strip: the points strip hides while the incident strip
  shows. The bar marks and the keys stay.
- **A court with one camera** has no All, camera list or Align.
  **+** and **−** on the picture bring it closer.
- **The address holds the moment on screen** (`?at=...&paused=1`,
  `lib/moment-address.ts`): a reload, signing in again and a copied address
  come to the same picture. Live, nothing is written. It goes past Next's
  router on purpose (`components/page-hooks.ts`): a change the router hears
  of throws away a link that was tapped just before.
- **The phone's Back** closes what lies over the pictures (the save sheet,
  the QR code of the saved clip, the outside visitor's list of cameras),
  then full screen, and only then leaves the page (`useBackCloses`, same
  file). Back brings the address of the history entry beneath with it, so
  the hook sees to it that the cameras in that one are the ones of now.

**Framing.** The calls are the in/out system's (the 120 fps cameras), never
the club cameras'. The card says so.

**Checked:** `scripts/checks/points-check.mjs`, ALL OK at 1440×900,
1180×820, 820×1180, 390×844 and on the iPad mini; `tablet-check.mjs` ALL
OK; `responsive-audit.mjs` on the replay page 54 / 54 with the marks on
screen.

### On-demand 3D and full-court flight

The inline viewer uses a call key and game ID. The nearby-call window runs
from four seconds before contact through 1.5 seconds after it. Picking a
specific entry in **Calls** removes any ambiguity.

1. `useCallReview` starts `POST /court/api/calls/3d` on an explicit action.
   A ready scene can arrive immediately. A ready response with only status
   triggers an immediate GET. While processing, a server advertising
   `watch: true` receives a GET with `after=<state>` on the same route.
   Older servers use 450 ms polling. The client stops checking after about
   four minutes and allows the player to reopen the call.
2. Drawings and 3D share an in-flight request and a page cache of up to
   sixteen scenes, and are asked for 0.35 s after the picture stands still
   (`prepare`, 2026-12-29), so a tap mostly only shows them. Closing the last consumer stops the browser request.
   This makes no promise about cancellation of a job on the court computer.
3. A 3D request, or a scene that came before the tap, loads
   `/court/static/sync3d.js` and `/court/static/court3d.js`; the page keeps
   one 3D and changes what is in it. The waiting court (`CourtParts`, four
   finished pictures, one more with each stage) stays until the first picture
   of the 3D is drawn. The compact version sits above the video during tracking.
   The stage comes from the server and elapsed time measures the visible
   wait. With less motion set on the device nothing breathes. The picture says
   nothing about the actual shot. If the service, footage or WebGL is
   unavailable, the player can close the pane and keep watching the recording.
4. How it went on this device (from the tap to the first picture, pictures a
   second, the longest gap, the quality it chose) is told once per 3D to
   `POST /court/api/3d/seen` (since 1 January 2027); the court's computer keeps
   it in `three_d.jsonl`. The quality belongs to the 3D itself (`web3d/src/pace.js`
   of the court's website): it measures every picture and gets lighter by itself.

### What the replay page says when a picture is missing

One sentence above the pictures, until the next jump or until it is closed (since 2026-12-24):

- "Nothing was recorded at 05:47:46. This is 05:53:32.": every way to a moment (a link, the bar, ten seconds back, **Go to
  time**) ends at the next picture there is, and says so when that is more than 5 seconds away. Ten seconds back from the end
  of a hole goes over the hole.
- "This moment (05:47:46) is older than the 4 h replay. This is 05:53:32.": its video was deleted while the page stood there or
  played it, and the page went to the oldest there is. "... is no longer kept" when it went before its 4 hours (a full disk).
  A link to such a moment opens live, and the sentence says that.

And without a line of its own:

- "44 s without a picture" stands over the pictures for 6 seconds when the replay has just run over a hole of 5 seconds or
  more. When another camera on screen recorded meanwhile, the page plays on with that one, and nothing is lost.
- "now" on the score chip: the moment on screen is more than about a minute old, or older than the running game. The score is
  always the one of now, and +1 and Undo go on working.
- "Live" and "−0:10" beside the clock stay as they are while the picture simply plays on (the newest moment comes in steps of
  seconds; they used to change with every one).
- "The replay website does not answer. Trying again." Never the browser's words or a code: those are in its console. The rules
  are in `lib/replay-opening.ts`, what may be said of a failed request in `lib/i18n/translate.ts` (`whyFailed`).
- Nothing is said of up to 15 seconds before the oldest or after the newest
  recording, and "No picture since 05:58:34" when no camera on screen records any more. "Live" is then not said.
- When the site was away for some seconds, an open page waits for its cameras and goes on where it was
  (`lib/replay-opening.ts nextClock`).
- "This browser cannot show the camera's pictures. Open the page in Chrome, Edge or Safari, or on another device."
  (`lib/video-format.ts`, since 2026-12-24; also on the live page and where a saved clip plays): the security cameras
  send H.265, and this browser has no decoder for it. It is said when the browser refuses the format, or after three
  picture errors without a single picture; the first picture takes it back. A page that has shown one picture of that
  format never says it: then the trouble is another one.

### Other flows

- **What changes something must come from this site's own pages.** `proxy.ts` answers 403 to a post that a browser sends
  from another website's page. To a browser every name under sslip.io is one site, so the visitor's login would have gone
  with it. Programs send no such header and are not affected.
- **Live** uses `/api/video/hls/<camera>/…` to proxy MediaMTX playlists
  and media. hls.js prefers parts when eligible, with whole segments as
  fallback. The route checks the session itself, asks MediaMTX while it looks
  the camera up, gzips playlists and lets the browser keep the init section
  an hour.
- **Save / share**: `POST /api/clips` → `lib/clips.ts` writes a film of each
  camera, `clips/<id>/<camera>.mp4` ("What a saved clip holds" below), and
  stores a Mongo doc with a random share token. `/share/<token>` and
  `/api/clips/shared/<token>/file` are public; files are served with Range.
  Admins and staff can delete a clip (since 2026-12-23: the bin on its card and
  on its page, `components/delete-clip.tsx`, `DELETE /api/clips/<id>`), after a
  question: what describes it goes first, so its link is dead at once, then
  its videos. The clips page shows 200; "Older clips" leads to the ones before
  them (`/clips?before=<id>`).
- **The videos of a game** (2026-12-26): `/game/<token>`, for the players' phones,
  opened by the QR code on the court's screen after a game: every point as a 20 s
  video, all points in one, any part from 3 s to 10 min. The court PC says the game
  (`POST /api/overlay/agent/games/<court>/<run>`: from when to when, points, score);
  `lib/games.ts` copies its pictures out of the recordings into
  `CLIPS_DIR/_games/<token>/` (one `.film` + index per security camera, no sound)
  and keeps them 7 days, 40 GB in all, 15 GB of the disk left free
  (`GAME_KEEP_DAYS`, `GAME_KEEP_GB`, `GAME_LEAVE_GB`). A video is not made: its head
  is written in memory, its pictures are read out of the film (`lib/game-film.ts`).
- **What Save offers** (since 2026-12-24). A replay opened for a stretch offers
  that stretch first, whole: `?at=<ms>&to=<ms>` (the court website's points),
  or `?back=<s>` ("the last 15 s"). Only while the picture is in it, or up to
  8 seconds behind it (`inStretch`, `lib/replay-opening.ts`); elsewhere the
  seconds around the moment are meant. A clip is a minute at most, two minutes
  for staff and admins (`CLIP_MAX_S`).
- **One save is one clip**, also on weak Wi-Fi. The sheet stays open until the
  clip is there. Pressed again after a lost answer, the page sends the same
  number (`save`), and the server answers with the clip it has already made
  (`saveOnce` in `lib/clips.ts`; it remembers ten minutes, in memory). The note
  with the link stays until somebody closes it.
- **Whose clips.** Staff and admins see all of them, a player the ones he saved
  (`clipsOf`, by `createdBy`): the list, a clip's page, `GET /api/clips`, the
  videos. A share link opens for everybody who has it. A downloaded video is
  called what the clip is, the court, the day and the time, in the club's own
  letters (`clipFileName`). The time is the club's, on the pages too: our own
  server's clock is UTC (`byClubClock`, `lib/time.ts`).
- **What a saved clip holds** (since 2026-12-24; `lib/clip-film.ts`,
  `lib/clip-clock.ts`). The site copies the pictures out of the recordings
  itself, with the replay's own index, and encodes nothing anew: a minute of a
  1440p camera takes a tenth of a second.
  - *No sound.* The cameras' microphones hear what people say on court, and no
    film of this system carries that. The index knows the pictures only. So
    clips do not come from MediaMTX's `/get` any more (it copies the sound, and
    ends a film at the first hole), and no ffmpeg has to run. A clip saved
    before that day still has its sound.
  - *A hole in the recording* (the camera or the network was away): what comes
    after it follows at once, nothing stands still. `start` and `durationSec`
    are what the clip really shows. A film that is not simply all of the clip
    says from which second to which it has pictures (`has`). The clip's page
    keeps its cameras on one clock by that: one without a picture now waits,
    with "no recording at this moment" over it.
  - *What is missing is said* (`missing`, `components/clip-missing.tsx`): the
    moment itself was not recorded (the replay sends it along as `at`), a
    camera has nothing, or there is less than about nine tenths. One short
    sentence for the one who saves, also beside the QR code on the court's
    screen; the clip's page and its link name every camera. Nothing about a
    line camera before and after a game: it records games only.
- **Auth**: Auth.js credentials (bcrypt users in Mongo), JWT sessions (8 h,
  30 days with "remember me", a court's own screen 400 days from its last use:
  `lib/session-age.ts`); `proxy.ts` guards everything except the public
  prefixes **and the media GETs** (`/api/video/hls/**`, the replay playlist,
  init and segment routes), which check the session themselves with
  `mediaRefused(req, camera)` (`lib/media-auth.ts`, since 2026-12-11; it was
  `mediaAuthorized` until 2026-12-23): the proxy
  re-signed and re-sent the session cookie on each of ~30 media requests a
  second. It verifies the cookie (both names, chunked cookies too), keeps the
  verdict at most 60 s and never past the session's end, sets no cookie; the
  session still rolls through the pages and `/api/replay/state`.
  `DEV_LOGIN_*` (`dev@local` / `dev`) works only in development, or in a
  production build started with `LOCAL_LOGIN=1` and no `MONGODB_URI` (test
  rigs, the court PC's simulation; never the VPS, which always has a
  database).
- **Accounts (since 2026-12-09, one website):** `/accounts` (admins; the header's Accounts button) lists, adds,
  changes the role of, gives a new password to and removes accounts (`lib/accounts.ts`, `/api/accounts`). Each
  is the login of both parts, the court part (/court) included.
  - Sign in with an email **or a name**. A name signs in only when exactly one account has it (two old accounts
    share one); a new or renamed account may not take a used name, letter case ignored.
  - Five wrong tries per login (twenty per address) in five minutes → "wait five minutes".
  - The email is optional for a new account. The unique email index is partial (`email_unique_when_set`) and
    there is a case-insensitive `name_ci`: `scripts/accounts-indexes.mjs`, run once in the web container. Your
    own role and account and the last admin stay.
  - The court PC keeps its own accounts for its club network (its admin's "Local accounts").
- **AutoReload** (root layout): reloads a page when `/api/version` reports a
  new build — but never while a video plays (see §10).
- **The court part, /court (one website, since 2026-12-09):** the court PC's own website (padel_analytics
  `inout/court_web`, its COURT_WEB.md "Under the main address's /court") is this address's `/court/`.
  - The host Caddy sends `/court/*` through the court PC's link (snippet `/etc/caddy/padel-court.caddy`,
    written by the court PC's `python -m court_web.link --site [--gate]`); the Auth.js cookies are taken out
    first.
  - With `--gate` it first asks `GET /api/court-gate` (forward_auth; closed to the public by Caddy, left out of
    `proxy.ts`). `lib/court-assert.ts` signs who is signed in (`X-Padel-Assert`, HMAC with `COURT_ASSERT_SECRET`,
    two minutes; the user read again from Mongo, cached a minute), and the court PC checks it. So this login is
    the court part's login.
  - `/login?callbackUrl=/court/` comes back there (`proxy.ts` `courtReturn`). The court part's "Log out" posts
    to `/logout` (`app/logout/route.ts`), which ends this login too.
  - Roles: admin, staff (referees) and player keep their meaning there.
  - **A court's own account** (role "court" + `court`, 2026-12-28; Accounts, "Court screen"): the session's role is "screen", so
    `lib/screen-rules.ts` says what it may open, here as on a court's own computer; anything else leads to `/court/`, which takes
    it for the tablet of its court. `/logout` asks for its password. A change of the account counts at once (`screenNow`).
  - Every page here sends a baseline policy (`next.config.ts` headers: never framed by another site, no
    plugins, forms to this site).

## 5. Code map

| path | what |
|---|---|
| `lib/recordings.ts` | recording-file index (kept warm in the background), run/segment cutting, playlist, init sections, segment remux |
| `lib/replay-player.ts` | `CameraPlayer`: hls.js/native player, time ↔ wall clock, seeks, loading control, what it fetches ahead (`AHEAD`, `BEHIND`) |
| `lib/hls-loader.ts`, `scripts/copy-hls-worker.mjs` | hls.js's light build, loaded once per page as early as possible, and its transmuxer worker (`public/hls.worker.js`, generated before every build and dev start, git-ignored) |
| `lib/media-auth.ts` | `mediaRefused(req, camera)`: the session check of the media routes outside `proxy.ts`: null, or the 401 / 403 to answer |
| `lib/replay-state.ts` | the body of `/api/replay/state`, also rendered with the replay page so its players start at once |
| `lib/replay-opening.ts` | where a replay page opens and which camera leads (`openingFromQuery`, `openingMoment`, `openingLeader`, `shownIn`, `isHere`): shared by the console and its server page |
| `lib/replay-preload.ts` | what the replay page's HTML asks for at once: the leading camera's first segment and init, the lists, a second camera's first segment (`openingPreloads`) |
| `lib/live-opening.ts`, `lib/live-opening-client.ts` | the first lists and pieces of the live page (and the replay's lists), asked for by the page itself and handed to hls.js |
| `lib/replay-ahead.ts` | the replay's likely next jumps, fetched while the line is free |
| `components/replay-console.tsx` | Shared clock, multi-camera layouts, transport, save and keyboard controls |
| `components/review-desk.tsx`, `review-desk.css` | Elapsed match rail, on-demand call analysis, 3D pane, manual ink and projected flight. The rail is the browser's own range input: its line and button have one rule for Chrome and Safari (`-webkit-slider-…`) and one for Firefox (`-moz-range-…`), a change goes into both; after a press it gives the keyboard back to the page (Space, arrows, J) |
| `public/court-wait/*.webp` (drawn by `scripts/court-wait.mjs`), `CourtParts` in `components/review-desk.tsx` | The court that waits for its 3D: four finished pictures of one size over each other (faint court; floor; net and glass; players). Only their opacity changes, by the browser's own hand. Never a drawing with something moving inside it: the court's screen left black holes and dark squares in those (25 and 29 December 2026, 1 January 2027). The court's website has the same files in `static/court-wait/` |
| `components/live-rewind.ts`, `live-station.css`, `lib/live-transport.ts` | Buffered rewind, live layout, replay handoff and shared HLS delay |
| `components/scrubber.tsx` | Recording filmstrip and zoom controls |
| `components/zoom-pan.tsx` | Edge double taps, pinch and wheel zoom, pan |
| `components/live-grid.tsx`, `clip-players.tsx`, `auto-reload.tsx` | live page, clip and share players, reload on a new build |
| `app/globals.css` | the brand tokens (`:root`), touch sizing, and the shared classes: `.display`, `.btn` / `.btn-accent` / `.btn-brand`, `.seg`, `.pill`, `.dot`, `.card`, `.stage`, CSS animations |
| `components/brand.tsx`, `components/motion.tsx`, `components/nav-links.tsx`, `public/brand/` | the club's logo and ball, the court drawing, ticker and loader (server components); the header's links with a CSS pill (no motion library in the header since 2026-12-11); card tilt and draggable ball (motion, client, brand pages only) |
| `app/api/replay/…` | playlist, init, segment, state routes (§6) |
| `app/api/video/hls/…` | live HLS proxy |
| `app/api/clips/…` | save, list, serve clips; public shared-clip files |
| `app/api/health`, `app/api/version` | deployment doctor (public), build id |
| `lib/mediamtx.ts` | MediaMTX client: live HLS, "who is streaming" (API) |
| `lib/clip-film.ts`, `lib/clip-clock.ts`, `components/clip-missing.tsx` | a saved clip's films: cut out of the recordings, without sound and without the holes; which moments each has, and what is said when some are missing (§4) |
| `lib/games.ts`, `lib/game-film.ts`, `lib/game-moments.ts`, `app/game/[token]`, `app/api/games/…`, `app/api/overlay/agent/games/…`, `components/game-videos.tsx` | the videos of a game for its players: what is kept, how a part is cut, the page, its videos and stills, the court PC's route |
| `lib/clips.ts`, `lib/courts.ts`, `lib/mongodb.ts`, `lib/http.ts`, `lib/time.ts` | clips, `config/courts.json`, Mongo, file/gzip responses, clock formatting |
| `lib/club-mode.ts`, `lib/ticket.ts`, `app/court-login/` | a court's own computer without our database: when it is on, the ticket that signs in ("On a court's own computer") |
| `lib/ended.ts` | logins of a court's own computer that are over before their 12 hours |
| `lib/own-club.ts`, `components/logo.tsx`, `components/club-look.tsx`, `app/club/[file]` | whose courts these are: another club's name and logo on a court's own computer |
| `lib/entrance.ts`, `lib/chosen-cameras.ts`, `components/camera-choice.tsx`, `lib/stand-still.ts`, `components/slow-line.tsx` | a visitor outside the club: how the site knows, which one or two cameras they get, the chooser, what is said when the pictures stand still |
| `lib/stay-awake.ts` | the screen of a tablet or phone stays on while a picture of the replay or live page plays, and five minutes after it stopped or somebody touched the page. The browser needs https for it, and Safari a touch |
| `lib/screen-rules.ts`, `lib/screen-session.ts`, `components/screen-bar.tsx`, `components/qr-sheet.tsx` | what the court's own touch screen may open, its way back to the game, the QR code of a clip it saved |
| `lib/clip-files.ts`, `lib/atomic.ts`, `lib/share-link.ts`, `lib/qr.ts` | clips as files, writing a file whole (also on Windows, while somebody reads it), the address of share links, the QR maker |
| `components/site-mode.tsx`, `components/delete-clip.tsx` | which kind of site a client component is on (`useSiteMode`), deleting a clip |
| `components/save-sheet.tsx`, `lib/copy-text.ts`, `lib/i18n/day.ts` | the save sheet; copying a link, also on plain http and on an iPhone; a day in words ("23 January") in the three languages |
| `lib/offsets.ts`, `app/api/replay/offset` | per-camera clock offsets (Align) |
| `lib/overlay.ts`, `app/api/overlay/…` | drawings and analytics uploaded by the court PC: checks, storage (`CLIPS_DIR/overlay/`), readers (§4 "Drawings and analytics") |
| `components/overlay-canvas.tsx`, `lib/overlay-draw.ts` | the Drawings / Analytics canvases over each replay picture: per-camera cache, drawing in step with the frame on screen |
| `lib/drawn.ts`, `app/api/drawn/…`, `components/drawn-panel.tsx` | the drawn replay (the detector PC's drawn MP4 pieces); `agentAuthorized` is also the overlay routes' token check |
| `app/api/hifps`, `components/hifps-layer.tsx` | the 120 fps view of a maximized detector camera (kind "plain" requests of `lib/drawn.ts`, played on the console's clock) |
| `lib/marks.ts`, `app/api/overlay/marks`, `app/api/overlay/agent/marks/…`, `components/points-strip.tsx` | the court PC's line calls and points: storage per game, the bar's marks, the points strip, Contact, the verdict card (§4 "The court PC's calls and points") |
| `instrumentation.ts` | starts the replay index and keeps it warm (every ~3 s), without holding the server's start |
| `proxy.ts`, `auth.ts` | auth middleware, Auth.js |
| `config/courts.json` | courts and camera paths, `retentionHours` |
| `infra/mediamtx.yml` | media server config (paths, recording, auth) |
| `infra/docker-compose.yml` + `docker-compose.hostproxy.yml` | the VPS stack; the overlay is what runs (host Caddy) |
| `infra/club-relay/` | the club PC's relay script, its README, LAN scanners |
| `scripts/` | `mediamtx.ts` (local server), `sim.ts` (fake cameras), `seed-user.ts`, `checks/` (browser audit) |

## 6. HTTP routes

| route | access | purpose |
|---|---|---|
| `/login`, `/share/<token>`, `/api/clips/shared/<token>/file`, `/api/version`, `/manifest.webmanifest` | public | login, shared clips, build id |
| `/game/<token>`, `/api/games/<token>/video?camera=&from=&to=` or `&points=all` (`&download=1`), `/api/games/<token>/still?camera=&at=` | public (the token is the key) | the videos of a game |
| `POST`, `GET`, `DELETE /api/overlay/agent/games/<court>/<run>` | the court PC's token | keep a game's videos, how far they are, delete them |
| `/court-login?t=<ticket>&to=<page>`, `/court-login/again` | public, club mode only (else 404) | the ticket that signs in; the page that says one was old or used |
| `/api/health` | public | env presence, `recordings.cameras` (files per camera folder; `null` = folder unreadable) |
| `/courts`, `/courts/<slug>`, `/courts/<slug>/live`, `/cameras`, `/clips`, `/clips/<id>` | session; a player's clips are his own; on a court's own computer the live pages are the staff's | pages |
| `/api/replay/state?court=<slug>` | session | per camera: epoch, recorded spans, newest moment, ended, `offsetMs` (spans include it) |
| `PUT /api/replay/offset` `{court, camera, offsetMs}` | staff / admin | save one camera's clock offset (±30 s) |
| `/api/replay/<camera>/index.m3u8?e=<epoch>` | session (checked in the route, `mediaRefused`) | replay playlist (`_HLS_skip=YES` → delta) |
| `/api/replay/<camera>/init/<hash>.mp4` | session (in the route) | init section |
| `/api/replay/<camera>/seg/<file>/<from>-<to>.m4s` | session (in the route) | media segment |
| `/api/replay/<camera>/thumb/<file>/<from>.jpg` | session (in the route) | keyframe preview when enabled and available |
| `/court/api/calls/3d` (POST, GET) | companion court service | request a recorded call (`game`, `key`) or any moment of a court (`court`, `at` = seconds on the club camera's recording clock, since 2026-12-19), then read status or the estimated scene |
| `/court/api/score` (GET; POST `{action: "point", team: "A"\|"B"}` or `{action: "undo"}`), `/court/api/events` (SSE) | companion court service | the running game's score and its live feed; `var_court` says which VAR court the game is on (`components/court-score.tsx`, since 2026-12-19) |
| `/api/video/hls/<camera>/<file>` | session (in the route) | live HLS from MediaMTX: playlists gzipped, the init section kept by the browser an hour; MediaMTX's session gone → 404 (the page restarts that player at once), MediaMTX unreachable → 502 |
| `/api/live/cameras?court=<slug>` | session | `{cameras, offsets?}`: the cameras the live page shows now (the club's + the publishing detector cameras) and the court's Align offsets (left out until the server has read them once); the page polls it every 6 s |
| `/api/clips` (GET, POST), `/api/clips/<id>/file?camera=` | session; a player gets his own | clips |
| `DELETE /api/clips/<id>` | staff / admin | delete a clip and its videos for good |
| `PUT /api/overlay/agent/<camera>/static` | agent token (public in `proxy.ts`) | the court PC's fixed drawing of a camera (lines, wall, box), replaced |
| `PUT /api/overlay/agent/<camera>/chunk/<minuteStartMs>` | agent token | one minute of moving drawings (people, ball, events, analytics panel), replaced as it grows |
| `GET /api/overlay/agent/stream?path=<camera>` | agent token | `{serverNow, readyTime}`: MediaMTX's readyTime of the path, for the PC's stream-delay estimate |
| `/api/overlay/<camera>?from=<ms>&to=<ms>` | session | `{static, chunks}` for the minutes overlapping the span (≤ 10 min, camera clock); ETag / 304 |
| `/api/overlay/available?court=<slug>` | session | per-camera layer type and available time spans when overlays are enabled |
| `POST /api/hifps` `{courtSlug, camera, at, before?}` | session | the 120 fps view: a request for a detector camera's seconds around `at` (camera clock), every frame; poll `/api/drawn/<id>`, pieces at `/api/drawn/<id>/file` |
| `GET /api/drawn/agent/next?court=<slug>&kind=plain` | agent token | the court PC's 120 fps worker: the next 120 fps request, the oldest first. Without `kind`: the drawn replay's queue, and there whose turn it is: the oldest request of whoever has the fewest waiting. One person has at most six waiting for a court; the seventh ends his oldest one, and that page says "Not drawn: too many were waiting. Choose the time again." |
| `PUT /api/overlay/agent/marks/<court>/<run>` | agent token | one game's line calls and points (the whole list, replaced), each on its camera's recording clock |
| `GET /api/overlay/marks?court=<slug>` | session | `{games: [{run, sides, marks}]}`: every game's calls and points kept (24 h), for the bar and the points strip |

## 7. Operating it

**Configuration.** Env vars (`.env.example` documents each): `MONGODB_URI`,
`AUTH_SECRET`, `AUTH_URL`, `DEV_LOGIN_*` (dev only), `LOCAL_LOGIN` (test rigs
only: `1` with no `MONGODB_URI` lets `DEV_LOGIN_*` sign in to a production
build; **never set on the VPS**), `MEDIAMTX_PLAYBACK_URL` (nobody asks it since 2026-12-24),
`MEDIAMTX_HLS_URL`, `MEDIAMTX_API_URL`, optional `MEDIAMTX_READ_USER/PASS`,
`COURTS_FILE`, `CLIPS_DIR`, **`RECORDINGS_DIR`** (root of MediaMTX's
`recordPath`; Docker sets `/recordings`). Server-only: `DOMAIN`,
`PUBLISH_PASS`, optional `DRAWN_AGENT_TOKEN` (the token of the court PC's
uploads -- drawn replay, overlays; empty = `PUBLISH_PASS`), `COURT_ASSERT_SECRET` (signs who is signed in for
the court part /court; the same value is on the court PC, set by its `python -m court_web.site_auth --setup`;
empty = the court part keeps its own login). A court's own computer has four more ("On a court's own
computer"); **never set `COURT_TICKET_SECRET` on the VPS**. Invariants: camera paths in `config/courts.json` = `paths:`
in `infra/mediamtx.yml`; `retentionHours` = `recordDeleteAfter`;
`recordFormat: fmp4`.

**Ship a change** (the dev PC cannot reach the server):

1. Commit in `padel-full` with a `COMMIT_LOG.md` entry. Do not push it.
2. Export to the public repo as a normal commit on top of its `main`
   (no force-push since 2026-10-21):
   ```
   git ls-remote https://github.com/Elchin-Novruzov/VAR-sys-4-ip-cams.git refs/heads/main
   # if it is not the last export, the owner pushed from the Mac: bring those
   # commits into padel-full first
   git clone https://github.com/Elchin-Novruzov/VAR-sys-4-ip-cams.git <tmp>/pub && cd <tmp>/pub
   git rm -rq . && git -C <padel-full> archive HEAD:var-replay | tar -x -C .
   git add -A && grep -rIl -iE "mongodb://[^ ]*@|ghp_[A-Za-z0-9]{20}" . --exclude-dir=.git   # must print nothing
   git -c user.name="<from padel-full>" -c user.email="<from padel-full>" commit -m "Snapshot of var-replay at padel-full <sha>: …" && git push origin main
   ```
3. The owner runs on the server (in **its** shell — pasting this into Windows
   PowerShell on the dev PC fails on `&&`, and the `reset` would be harmful
   there):
   ```
   ssh root@72.62.236.90
   cd /root/padel-var
   git fetch origin && git reset --hard origin/main
   docker compose -f infra/docker-compose.yml -f infra/docker-compose.hostproxy.yml --env-file .env up -d --build mediamtx web
   ```
   `reset --hard` because older exports rewrote the history; `.env` is
   untracked and survives. Both compose files are always needed.
   **If the change touched `infra/mediamtx.yml`, also run**
   ```
   docker compose -f infra/docker-compose.yml -f infra/docker-compose.hostproxy.yml --env-file .env up -d --force-recreate mediamtx
   ```
   The file is a single-file bind mount into a prebuilt image: `up -d` sees
   nothing to rebuild and leaves the old container running, and `git reset`
   replaced the file (a new inode), so MediaMTX keeps the OLD config. Found
   2026-10-26: the four detector paths were refused as unknown ("I/O error"
   on publish) after a normal deploy. The recreate drops the club cameras for
   a few seconds; the relay reconnects by itself.
4. Check `https://72-62-236-90.sslip.io/api/health`, then the replay page.

**Look at it** (on the server, in `/root/padel-var`, with both `-f` files):
`… ps`, `… logs --tail 50 mediamtx` (`is publishing to path 'court1-north'`
= a camera is in), `… exec web ls -la /recordings /recordings/court1-north`.

**Add a court or camera:** `config/courts.json` and `paths:` in
`infra/mediamtx.yml`, then ship. The relay's `CAMERAS=` on the club PC
decides what is pushed. A court's third to ninth security camera needs
neither (since 2026-12-23): sent as `<court>-cam3` ... `<court>-cam9` it joins
by itself, like the detector cameras but as one of the club's own
(`lib/courts.ts`, `infra/mediamtx.yml`).

**The club PC** (AnyDesk): `Get-ScheduledTaskInfo -TaskName padel-relay`
(LastTaskResult 0), `Get-Process ffmpeg` (one per camera), logs in
`C:\padel-relay\logs\`. Steps and pitfalls: `infra/club-relay/README.md`.

## On a court's own computer

Since 2026-12-23; the code is live since 2026-12-25, and no court's own computer uses it yet. The founder's decision of that day: the replay videos stay on each
court's own computer in the club, our server keeps only data (`padel_analytics/inout/CLUB_VIDEO_PLAN_2026-12-23.md`).
So this site can run there too, without our database: **club mode** (`lib/club-mode.ts`).

**On** = `COURT_TICKET_SECRET` (32 characters or more) is set **and** `MONGODB_URI` is empty. One of the two alone
changes nothing. Our server has the database and no such secret, so nothing of this section is on there. The court
website starts this site, keeps it running and writes its settings
(`padel_analytics/inout/replay_here.py` is the switch, `court_web/replay_config.py site_env()` the settings).

```
ONE COURT'S COMPUTER, IN THE CLUB                                              BROWSER
security cameras ──────► MediaMTX ─► recordings/ ─► this site ──────┐          the court's touch screen,
line cameras' copies ──► (this computer only)      127.0.0.1        ├─ front ◄─ phones on the club's Wi-Fi
                          the court website (court_web) ────────────┘    ▲
                          accounts, START, the score                     └─ our server's link ◄─ people outside the club
                                                            /court/... = the court website, everything else = this site
```

**Signing in.** There is no login page and no accounts page here: the court website has both.

1. Whoever opens a page without a session goes to `/court/go/replay?to=<that page, with its query>` (`/login` too).
2. The court website knows the visitor (its own login, or a paired touch screen) and sends the browser back to
   `/court-login?t=<ticket>&to=<page>`.
3. `app/court-login/route.ts` takes the ticket (`lib/ticket.ts`) and makes an ordinary Auth.js session (`auth.ts`). An
   old, used or false ticket shows one page with one button, "Sign in again": never a redirect loop.

- The ticket has the form of `lib/court-assert.ts`: `v1.<base64url JSON>.<HMAC-SHA256>` with
  `{aud: "replay", sub, name, role, court, jti, iat, exp}`. It is good for a minute and for one sign-in. The used ones
  are kept in memory, and a ticket from before this site's own start is refused, so "once" holds across a restart.
  Whoever has the court website open at another address than this one has one more field, `home`: that address, the
  website's own port in the club (`http://192.168.66.20:8080`) or its address from anywhere (`https://<name>`, with
  `/court` under our server's main address), for somebody who tapped "I am on the club's Wi-Fi". Until 2026-12-24 only
  the court's touch screen had it, and a person's menu led to a second sign-in. Anything else counts as no `home` and
  never makes a ticket bad.
- The session has the id `court:<sub>` and the ticket's role and court. It ends 12 hours after the ticket, however
  often it is renewed.
- **A login can end before that.** When the court website deletes an account, gives it a new password or another role, or
  removes a tablet, it writes that down in `COURT_ENDED_FILE`: `{"<sub>": <unix seconds>}`
  (`court_web/replay_ticket.py end()`). Every session of that `sub` with an older ticket is then signed out everywhere
  within 2 seconds: pages, APIs, videos, the live view, and a ticket still on its way (`lib/ended.ts`; asked in
  `auth.ts`, `lib/media-auth.ts`, `lib/ticket.ts`). A login made afterwards is a good one. The file is looked at every
  2 seconds at most and read only when it has changed. No file, or a broken one: nobody is signed out by it.
- "Sign out" ends both: `POST /court/api/logout`, then `/logout` here, then `/court/` (`components/nav-links.tsx`).
  With a `home` it goes to `<home>/#/logout` at the end, which signs out there. Every link to the court website begins
  with `useCourtSite()` (`components/site-mode.tsx`): never write `/court/...` into a page by hand.
- Signed out while a page is open, the page goes to the sign-in by itself (`components/session-watch.tsx`, on our
  server too): at once when the replay is told 401, else within 30 seconds, and from there back to the moment that was on
  screen. Once a minute at most; in between it says so and has the button.
- A session that does not say its role is a player's (everywhere, not only here). It used to be staff.
- **The live pages are the staff's** (and the court's own touch screen's). A player who types `/cameras` or
  `/courts/<slug>/live` gets the replay (`proxy.ts`), and the arrow of a replay opened with `?back=` leads him to the
  game. On our server the live pages are open to every account, as before.

**The court's own touch screen** (role `screen`, always with its court) is used by players without a login. It may open
the replay and the live cameras of its court and what those two pages ask for. Everything else is a 403, or, for a
page, the way back to its replay: no clips, no accounts, no Align, no deleting, no other court.

- The list is `lib/screen-rules.ts`. **A new page or API route is closed for the screen until it is written there.**
  Three places ask it: `proxy.ts` (pages, APIs), `lib/media-auth.ts` (`mediaRefused(req, camera)`, the videos) and
  `lib/screen-session.ts` (the routes whose court comes in the body or behind an id: save, drawn replay, 120 fps).
- The front does not let this site's pages for programs out to anybody, and answers 404 for `/_next/data/...` too: that is
  the framework's second address for every page, also for `/api/health`; this site never uses it.
- Its pages have no menu, only "Back to the game" (`components/screen-bar.tsx`). It leads to `<home>/#/live`, the
  address the screen came from, and without `home` to `/court/#/live`; "Game page" in the score's sheet leads to the
  same place (`useGamePage()` in `components/site-mode.tsx`). From the replay of a game that is over it leads to that
  game's results: the court website writes the game's number into those links (`?game=multi_...`). Port 3000 answers
  only while the replay runs on this computer, so a screen of port 8080 must not be left there. After 3 minutes without
  a touch it goes back by itself, while a recording plays after 15 (`data-plays` on the page), and 3 after a pause;
  the last 20 seconds are counted on the button. It leaves only when somebody answers there (a short question first,
  since 2026-12-24): without an answer it stays on the replay, the bar says so, and it asks again every 5 seconds. Before,
  a cut of the network left it on the browser's own error page, which has no way back.
- What somebody marks or switches there (marked moments, the timeline, 120 fps) belongs to one game, the one that is on
  or the one that is watched again: the next group finds a page nobody has touched (`lib/kept.ts`). In a person's own
  browser it stays.
- It may save a clip: a minute at most, 30 an hour. Then it shows the clip's share link as a QR code
  (`components/qr-sheet.tsx`; `lib/qr.ts` makes it here on the server, without a library).

**Outside the club: one or two cameras at a time.** Every picture that somebody outside sees goes out through the club's
own internet line (about 20 Mbit/s of upload; one camera is about 5). So the founder decided: outside, people watch
saved clips and one or two cameras; all of them only in the club.

- *Who is outside.* The front has two doors, the club's network and our server's link. It writes
  `X-Padel-Entrance: outside` on every request of the link and takes that header away from whatever a visitor sends, at
  both doors. `lib/entrance.ts` is the one place that reads it, in club mode only.
- *Which cameras.* The server decides (`lib/chosen-cameras.ts`) and gives the replay and the live page only these, so no
  script of theirs starts a third player: `?cams=<a>,<b>` in the address, else what this visitor chose last on this
  court (cookie `var_cams_<court>`), else the court's two ends. A name that is not a camera of this court is passed
  over; `?camera=` (a link to one camera's replay) is one of the two. `/api/live/cameras` answers the same, and `all`
  beside it: what may be chosen now.
- *The chooser* (`components/camera-choice.tsx`) opens from the button "2 / 8", or from a picture's name, and then that
  picture is the one that changes. It shows a small still of every camera: `/api/replay/<camera>/thumb/at/<ms>.jpg` and
  `.../at/now.jpg`, made here by the timeline's own thumbnails; without them the names alone. The picture that stays
  plays on while the other one changes. A court with one camera has nothing to choose, and no button.
- *Everything else knows all cameras:* the calls, the points, the 3D's moment. A saved clip holds every camera, because
  it is cut on this computer. The clip's page and its share page show two angles at a time; another one loads when it is
  tapped.
- *The club's line.* The front lets all videos for people outside, of both websites, take a set number of Mbit/s
  together, in equal shares (Admin → This PC, 12 when nobody changed it, 0 = no limit; `court_web/front.mjs film()`).
  Everything else goes at once, and in the club nothing is held back. When the pictures stood still for 6 seconds of the
  last 30 for want of data, in one piece or in many short stops, one sentence at the foot of the picture says that the
  line is too slow and offers to keep one camera (`lib/stand-still.ts`): on the replay, the live and the clip pages, with
  one camera too. After 8 seconds without a stop it goes. The first 3 seconds of a jump do not count.
- *What is not locked:* somebody who types a third camera's video address by hand gets that video, and a player a live
  one's. The line's limit counts it too.

**Files instead of the database.**

| what | where |
|---|---|
| saved clips | `CLIPS_DIR/<24 hex digits>/`: one MP4 per camera as before, and `clip.json`, what the database would hold. It is written last, so a folder without one is an unfinished save. A failed save removes its folder; what a crash left goes at the next start, once it is an hour old (`lib/clip-files.ts`) |
| Align | `OFFSETS_FILE`: `{"<camera>": {"offsetMs", "updatedAt", "updatedBy"}}`, written whole. Missing or broken = no corrections, never an error; the next save keeps a broken one beside it as `.broken` (`lib/offsets.ts`) |

- Clips go by themselves after `CLIP_KEEP_DAYS` (at the start and once a day), and the clips page says so. Some go
  earlier when all of them together take more than `CLIP_KEEP_GB` (also looked at after every save), because a busy
  court's clips would push its recordings out: each time the oldest clip of whoever holds the most. One account that saves
  and saves loses its own as soon as it holds the most; whoever holds the most can lose the oldest to somebody else's new
  one. So every date the pages promise is "at the latest".
- Only a folder with a clip's name is ever removed: never a link to another folder, never what else lies in
  `CLIPS_DIR`. More than 20 folders without a `clip.json` are not a crash's (somebody pointed `CLIPS_DIR` at our
  server's clips): they stay, and the log says so.
- `CLIPS_DIR/drawn` is emptied at the start.
- A save does not need the media server: it reads the recordings on the disk ("What a saved clip holds", §4).

**A court without line cameras.** The court website writes `"calls": false` for it into the courts file. Its replay then
has no 3D, Stats, Calls and Drawings, and when no court of the file has calls, the menu has no Highlights. On our server
the key is absent and nothing changes.

**A long video comes in pieces.** In club mode a request without an end (`Range: bytes=N-`) gets 1 MB at most
(`lib/http.ts`); the player asks for the next piece by itself. In the club a browser opens six connections, and six
cameras of a 30-second clip held all of them: everything else on the page waited 14 seconds.

**The recordings may change under this site while it runs.** The court website may rename them (a wrong time zone, only
while the media server is stopped) or delete some (a clock that was put back). This site then builds its list again by
itself. How old an answer is goes by `performance.now()`, not by the computer's clock (`lib/recordings.ts`,
`lib/courts.ts`, `lib/mediamtx.ts`): when Windows puts the clock back, the replay goes on at once.

**Share links** begin with `PUBLIC_URL` when it is set. Without it they begin with the address in the browser, and the
pages say that the link opens on the club's Wi-Fi only. When the screen itself has the site open as 127.0.0.1, which on
a phone would be the phone, the link gets this computer's address in the club's network (`lib/share-link.ts`).

| setting (beside those of §7) | |
|---|---|
| `COURT_TICKET_SECRET` | signs the tickets; the court website has the same one (`replay_here.secrets()`) |
| `OFFSETS_FILE` | the camera corrections, one JSON file; not in the folder of the videos |
| `PUBLIC_URL` | what share links begin with, e.g. `https://court1.example.com`; may be empty |
| `CLIP_KEEP_DAYS` | how many days a clip stays; empty = until somebody deletes it |
| `CLIP_KEEP_GB` | how much room all clips may take together; beyond it the oldest of whoever holds the most go; empty = no limit |
| `COURT_ENDED_FILE` | the logins that ended before their time, written by the court website; empty = none does |
| `CLUB_NAME`, `CLUB_LOGO`, `CLUB_BADGE` | a club that is not the first one: its name, its logo and a small square picture of it (PNG files); empty = "Padel Center Baku", as on our own server |
| never set there | `AUTH_URL`, `LOCAL_LOGIN`, `DEV_LOGIN_*`, `COURT_ASSERT_SECRET` |

**Another club's name and logo.** The pages show the first club, because our own server shows its courts. On a court's own
computer in another club the court website hands over that club's (`court_web/club.py`; Admin → Settings → This club), and
starts this site again, between games, when they change. `lib/own-club.ts` is the one place that reads them, on the
server only: a page takes `<Logo />` from `components/logo.tsx`, a client component asks `components/club-look.tsx`. Never
write a club's name or logo into a page or a text table. `node scripts/checks/own-club-check.mjs` asks for every page and
file as another club and looks for the first one's in it.

**Node 24.16 or newer, and never 22.** On Windows an older one can end by itself at any connection it opens, without a
word in any log: a fault in its own network code (`lib/node-version.ts` explains it). Measured 2026-12-23: on Node 24.15
this site ended in 58 of 80 starts within 2,000 new connections to the media server (after 28 to 976 of them), on 24.19
in none of 40. MediaMTX keeps its connections open, so the site opens far fewer in real use, but every new one is a
risk. The site names such a Node in its log at the start. The one that counts is the `node.exe` in the package the court
website starts (`court_web/replay_package.py make --node`). Our own server is Linux: the fault is not in it.

**Look at it:** `pnpm build`, then `node scripts/checks/club-mode-check.mjs`. It starts the build by itself with scratch
folders and a stand-in for the media server, needs no camera and no internet, and takes seven minutes. Started
from a folder with `playwright-core` (scripts/checks/README.md) it also looks at the pages and the pictures in a real
Chrome (parts 14 to 22; part 20 in Firefox too, when Playwright has its own); from anywhere else those say SKIP. It
proves all of the above, every refusal too, and that without the secret, or with a database beside it, the site behaves
as before. **Run it after every change to sign-in, clips or the screen's pages.** A line "AGAIN part 3" is
the Node fault above, not this site's: that part was run once more.

**When you change a page:** it now has two lives, and in club mode two kinds of visitors. `useSiteMode()`
(`components/site-mode.tsx`) says which one a client component is in, and `outside` whether its visitor is; what our own
server sends must not change by a byte when only club mode needs something else. (A new property that is `undefined` is
written into the page too: give it with a conditional spread.) A new page with videos: never more than two at once when
`outside`.

**Not tried yet:** real security cameras, a real touch screen, tablet or phone, a phone reading the QR code from
the screen (a program read it back), and a real visitor on a club's real internet line. COMMIT_LOG 2026-12-23 says what
was measured.

## 8. When something is wrong

| symptom | likely cause | check / fix |
|---|---|---|
| Replay shows "nothing recorded yet" / `/api/health` → `"cameras": {}` | cameras not streaming for ≥ 4 h | Courts page "no stream" → on the club PC (AnyDesk) run `infra/club-relay/check.ps1` (its README: two lines): it checks the PC, the task, the Wi‑Fi, the NVR, the server and the logs and prints a VERDICT. Within ~30 s of streaming, folders reappear. |
| Courts says streaming, but `"cameras": {}` stays after a minute | the `web` container does not see MediaMTX's volume | `docker inspect infra-web-1 --format '{{json .Mounts}}'` must show the compose `recordings` volume at `/recordings`; redeploy with **both** compose files |
| `/api/health` has no `recordings` field | old build | ship again (§7) |
| `"cameras": null` | `/recordings` missing or unreadable | mount missing — redeploy |
| Courts says "media server unreachable" | `mediamtx` container down | `… ps`, `… logs mediamtx`, `… up -d mediamtx web` |
| One tile says "no recording at this moment" | that camera has a gap there (the relay lost one camera) | relay log for that camera on the club PC |
| Tiles say "reconnecting…" for a second or two | the server restarted (new epoch) | none; the page restarts its players |
| "This browser cannot play the replay stream" | no MSE and no native HLS | a browser of the last years |
| "This browser cannot show the camera's pictures" | the cameras send H.265 and this browser has no decoder for it: a Chrome on a computer whose graphics chip has none, some Firefox. Tried 2026-12-24: Chrome and Edge on a computer with one show it; a Chrome without it and the test tool's Firefox do not (an installed Firefox and Safari were not tried) | Chrome or Edge on another computer, Safari, a phone. The line cameras send H.264: every browser shows them |
| About every 85 minutes the picture of every camera stands still for a second, on all of them at the same moment | the club's recorder puts its own clock right | nothing: no picture is missing |
| Something odd only on an iPhone / iPad | untested engine path | try the page with `?engine=native`, then `?engine=hls`; report which works |
| Stutter with both cameras on a phone | two 4 Mbps streams need ~9 Mbps | focus one camera ("North end" / "South end"); lasting fix in §10 |
| South end smears fast balls | channel 8 shutter still automatic | next club visit, §10 |
| No detector tiles | the detector PC is not publishing (or has not in the last 4 h) | on that PC: Court Control, Live & record, "Show them on the VAR site too" (or `live_multi.py run ... --var`), with the VAR server and publish password in its Settings; `… logs mediamtx` shows `is publishing to path 'court1-det-…'` |
| A detector camera with a new name is refused (`… logs mediamtx`: "path '…' is not configured") | MediaMTX still runs the config from before 2026-11-03 (four fixed names) | the `--force-recreate mediamtx` step of §7 |
| Detector tile stutters or freezes, the detector itself fine | the club's upload cannot carry the streams (the `fifo` drops) | lower `--var-kbps` / `--var-fps` on the detector PC; check the club's upload speed |
| Detector and club cameras show different moments | offsets not set, or changed (a relay restart) | Align on the replay page, Save for everyone |
| On a court's own computer every sign-in ends on "Sign in again" | the two sites do not have the same `COURT_TICKET_SECRET` (one still runs with older settings), or their clocks differ (they must be on one computer) | start both again; `replay_here.secrets()` is where both read it |
| On a court's own computer somebody in the club gets two cameras and a chooser | the outside address is open there: that is our server's link, the other door | in the club use the court computer's own address (Admin → This PC shows both) |
| Outside the club the pictures keep standing still | the club's upload is full, or the limit is too low for so many visitors | Admin → This PC: the line about videos to people outside the club; one camera is about 5 Mbit/s |
| On a court's own computer a page of this site answers 404 for `/court/...` | the front is not in between: the visitor is on this site's own port | use the court's one address; `court_web/front.mjs` |
| On a court's own computer this site ends now and then, nothing in its log (exit code 0xC0000409, -1073740791, in Git Bash 127) | its Node is older than 24.16; the log says so at the start | a package with a newer `node.exe` ("On a court's own computer") |

## 9. Changing and verifying

Local: `pnpm install`, `cp .env.example .env.local`, then `pnpm dev` (the
site; replay reads `./recordings`), `pnpm mediamtx` + `pnpm sim` for live
fake cameras (**not** on top of the test footage — `scripts/checks/README.md`).
`pnpm typecheck`, `pnpm lint` before committing; `pnpm build` for the
production build (pin it to a few cores on this PC: under 60 % CPU or it
overheats). **Restart the dev server after editing `lib/recordings.ts`**
(its index survives hot reloads).

Run `node --import tsx --test scripts/checks/transport-check.ts` for thirty-six
offline tests covering HLS eligibility, the shared clock, fallback, handoff,
replay request overlap, init hints, the preloaded first segment, seek reuse, which camera the clock goes on with,
a moment nobody recorded or that was deleted, a hole, a time of the day, "Live" and the number beside it, the score of now, the words of a failed request, cameras that stopped, the score sheet's taps on weak Wi-Fi, the picture of the moment
asked for, one picture on and back in Chrome and Firefox, a hole in the internet line, a line too slow, the screen that stays on, a live camera that comes back and a browser without the cameras' format. For browser setup see
[scripts/checks/README.md](scripts/checks/README.md). Older layout checks
may target earlier labels and control positions.

For a courtside smoke test, pause on a call, switch angles and restore All.
Confirm the same moment remains selected. Drag Full match and check the
paused frame after the preview disappears. Open Drawings then 3D on one
call and check for a single job request. Repeat without the court service
and confirm normal video still works. Check narrow portrait, landscape and
reduced motion. [COMMIT_LOG.md](COMMIT_LOG.md) records the test conditions.

Baseline, phone on 10 Mbps / 60 ms, 4.4 h test footage (2026-10-21):

| step | before the rework | now |
|---|---|---|
| tap 1.5 h back | 3.4 s, paused | ~1.0 s, keeps playing, 1 MB |
| drag back 20 s | 16.4 s | ~2.2 s from drag start |
| −10 s into undownloaded video | impossible past 25 s | ~1.0 s |
| −1 s / one frame inside played video | — | < 150 ms; frame steps exactly −40 ms on both cameras |
| ⟲ 10 s from far back | — | ~1.0 s |
| playlist traffic in a session | — | < 100 KB |

Re-measured after the rebrand (2026-10-28, same setup): open 2.3 s, far tap
1.0 s, drag 2.4 s, −10 ≈ 1.0 s, frame steps 85–163 ms, all checks passed.

**Six cameras, 2026-12-11** (the owner: live and replay "load very slow …
unusable"; full quality kept). Production builds side by side on the dev PC,
the same MediaMTX fed the club's real footage (2 club cameras H.265
2560×1440 25 fps ~2.1 Mbit/s, 4 detector cameras H.264 1280×800 60 fps
~4 Mbit/s: ~20.5 Mbit/s together), Chrome throttled, 90 ms round trip,
820×1180, two runs each (COMMIT_LOG 2026-12-11 has every number):

| | before | after |
|---|---|---|
| live, 20 Mbit/s: first picture / all six | 2.1–2.7 s / 2.7–3.8 s | 1.4–1.6 s / 3.1–3.5 s |
| live, 20 Mbit/s: stalled camera-seconds while watching | 26–27 of 120 (20 s) | 1 of 120; final build 0–1 of 360 (60 s) |
| live, 20 Mbit/s: behind live | 10–13 s, drifting | ~4 s, steady |
| live, 10 Mbit/s: first picture | 3.5–3.7 s | 2.1–2.2 s |
| replay, 20 Mbit/s: open, all six | 3.9–18.2 s, 12–56 MB | 2.3–2.4 s, 7.2–7.5 MB |
| replay, 20 Mbit/s: −10 s / jump, paused | 2.9 s / 2.2–3.2 s | 1.5 s / 1.5–1.6 s |
| replay, 20 Mbit/s: stalled camera-seconds in 15 s of play | 13–35 of 90 | 7 of 90 |
| replay, 10 Mbit/s: open, all six | never (2 of 6 after 43 MB) | 4.1 s, 6.6–6.9 MB in 3 of 4 runs (see below) |
| replay, 10 Mbit/s: −10 s / jump, paused | 4.1 s / 5.7 s | 3.0–3.3 s / 2.8–2.9 s |
| replay, LAN: open / −10 s / jump | 1.15 s, 33 MB / 0.48 s / 0.39 s, 16 MB | 0.90 s, 9.7 MB / 0.25 s / 0.24 s, 6.2 MB |
| `/api/replay/state` | ~120 ms | ~20 ms |

Six cameras at full quality need ~21–25 Mbit/s while playing: below that
they stall whatever the page does (live on 10 Mbit/s: 61–71 of 120
camera-seconds stalled before, 61 after). On 10 Mbit/s a replay opened
playing shows all six within ~4 s in 3 of 4 runs; in the 4th the page had
started playing and one camera kept trailing the others by 1–5 s (each
0.5 MB segment takes ~2.4 s when six share the line: a follower cannot keep
up at 1×). Paused, every camera shows the moment. §10 lists what would
lower the bytes.

**Opening with the leader's first segment in the HTML, 2026-12-13.** The
court PC's simulation (four detector cameras, 1 s segments ~0.5 MB),
production builds side by side (`:3000` without, `:3001` with), alternating,
a fresh browser each run, first decoded frame / the 4th camera's (median):

| | without | with |
|---|---|---|
| LAN (6 runs each) | 169 / 300 ms | 180 / 280 ms (the same) |
| tablet: CPU ×4, 50 Mbit/s, 20 ms (6) | 1280 / 1658 ms | 1161 / 1485 ms |
| phone: CPU ×4, 10 Mbit/s, 60 ms (6 + 5) | 1897 / 3304 ms; 1838–1971 ms first | 1321 / 2858 ms; 1268–1345 ms first |

The page's own scripts came in ~40 ms later on the phone profile (the
segment shares the line), the picture ~0.55 s sooner. Where the rest goes
on the tablet profile (without): scripts in at 136 ms, hls.js's chunk asked
only at 563 ms (when the page's code runs, CPU-bound), the playlist at 751
→ 800 ms, then ~250 ms of setup before the segment request. Not measured:
a club camera leading (2 s segments, ~twice the bytes; the simulation's club
cameras send nothing).

### The page that never came (2026-12-24)

On the saved-clips page a new language, or a clip that was deleted, often did
not show until somebody loaded the page again: 2 of 9 language changes showed,
measured in Chrome with 40 clips. The server had answered, whole and at once.
The page had the answer and did not draw it, and a link tapped then did nothing.

The cause is React, not our pages. Next.js 16.2 brings React 19.3.0-canary of
17 March 2026, which drops the wake-up of a waiting update when it comes while
React is drawing ([react#37805](https://github.com/react/react/issues/37805)).
React repaired it a week later ([#36134](https://github.com/react/react/pull/36134));
no 16.2 release has the repair.

- `patches/next@16.2.10.patch` puts React's own repair, one line, into the two
  react-dom files of our exact version; pnpm applies it when it installs
  (`patchedDependencies` in `pnpm-workspace.yaml`, `COPY patches` in the
  `Dockerfile`). `packageManager` in `package.json` names the pnpm that all of
  this was tested with; without it the server's build takes the newest one,
  another major version since then (12.30.1 was tried on 25 December 2026: it
  installs and repairs the same).
- `scripts/check-react-repair.mjs` runs before every build and stops one that
  has the old React: **"run pnpm install"** then means exactly that, once in
  each copy of this folder.
- With the repair 15 of 15 changes showed. `club-mode-check.mjs` part 15 tests
  it in Chrome (six changes of the language, five deletions, a clip's own page).
- When Next.js is updated: another 16.2 needs the patch made for its number.
  From 16.3 on the patch, the check and their three places can go, when part 15
  passes without them.

### Look and brand (since 2026-10-28)

The site wears **Padel Center Baku**'s brand, taken from padelcenter.az:
`--bg` near-black, `--accent` lime `#ceff65` (primary actions, the
playhead, the chosen option), `--accent-2` the club green `#235834` with lime
text (Save, Copy share link), `--ball` `#f3ea5d`, `--live` red. Headings use
`.display` (Bebas Neue, upper case); text is Inter. Both come from
`next/font/google` in `app/layout.tsx` (downloaded at build time, served by
the site). The logo files in `public/brand/` come from the club's CDN:
`logo-light.png` is their secondary logo with the green wordmark turned
cream for the dark UI; `ball.svg` is the monogram redrawn; the app icons are
the ball on black.

- The custom classes in `globals.css` are **not** in a Tailwind layer, so
  they beat Tailwind utilities: override them with `!` utilities
  (`!min-h-9`, `!px-3`), as the existing console already does for buttons.
- `motion` (the animation library) runs on the brand pages only: the header
  nav pill, the court card tilt, the login ball, the courts page's counters,
  scroll reveals and review steps (`components/control-room.tsx`). **Keep it
  out of the replay console**: there only CSS (transitions, the pulsing dot,
  the "Replay" banner and the save flash, transform/opacity only).
- Our keyframe names must not reuse Tailwind's (`spin`, `ping`, `pulse`,
  `bounce`): an unlayered `@keyframes spin` once turned the courts card's
  border light into a rotating square, and would have stopped the replay
  spinner's rotation.
  Everything animated stops for `prefers-reduced-motion`.
- `scripts/checks/replay-audit.mjs` finds the clock by `[data-clock]` and the
  buttons by their accessible names (`Play`/`Pause`, `back one frame`,
  `10s`, `−10`, `1×`, `1m`): keep those when restyling.
- Viewer-facing text keeps the framing: replay for disputes, never line
  calling.

### Historical tablet layout (2026-12-07)

The referees use the site mostly on tablets. A tablet here is a touch screen
at least 640 px wide and 600 px tall (iPads and Android tablets either way
up; not a phone on its side, not a desk with a mouse); the rules are the
"Tablets" block of `globals.css`:

- **Every control is 44 px or more**, with 15 px text. The rule sits in
  `@layer base` because an `!important` there outranks the compact strips'
  `!min-h-8` / `!text-xs` utilities.
- **The control deck** (`.control-deck`, groups `cg-transport`, `cg-speeds`,
  `cg-replay` and `cg-tools`) is two full rows, the same upright and on its side:
  - row 1, moving in time: −10 · −1s · frame back · **Play** · frame forward
    · +1s · +10 · 1× 0.5× 0.25× 0.1×;
  - row 2, deciding: ⟲10s ⟲30s ⟲60s · Live · Mark · timeline · **Save**.

  The keys are 52 px tall (48 px on a short landscape tablet) and share
  their row's width; Play is the widest.
- **The clock** is 1.3 rem, readable at arm's length.
- **A tablet on its side under 820 px tall:** the pictures' floor is 28dvh,
  so both rows stay on screen with the drawings note and an incident strip
  open.

**The court's standing touch screen** (21.5", Full HD, upright; 25 December 2026) has a layout of its own:
`components/upright-replay.css` for the replay, the last blocks of `globals.css`, `live-station.css` and
`court-score.css` for the rest, all behind one media query that no iPad answers. `club-mode-check.mjs` part 24
(`ONLY=24`, half a minute) measures the replay there. In `@layer base` the touch sizes are `!important`, so only
rules written the same way count.

`scripts/checks/tablet-check.mjs` measures all of it on eight tablet
profiles; `fullscreen-check.mjs` and `drawings-live-check.mjs` take
`DEVICE="iPad Mini"` etc. to run as a tablet.

### Historical phone and iPad layout (2026-10-28)

Checked with `scripts/checks/responsive-audit.mjs` on 18 device profiles,
every page, upright and on their side: 180 checks, no sideways scroll,
nothing cut off, the replay console and the save sheet always on screen.
The pieces that make it hold, all in `globals.css`:

- `--chrome-top` = header + `env(safe-area-inset-top)`: pages that fill the
  screen use `calc(100dvh - var(--chrome-top))`, so the home-screen app on
  an iPhone (status bar over the page) keeps its header. The body pads
  `safe-area-inset-left/right` (a notched phone on its side).
- `--tiles-min`: the pictures' floor (38dvh; 17dvh on short upright phones;
  30dvh on a phone on its side). They grow into whatever the controls leave.
- **The replay on phones since 2026-12-24** (`components/review-desk.css`;
  part 22 of `club-mode-check.mjs` measures it in three languages). Upright,
  every button is on the screen from 553 px of height on, which is what
  Safari's bars leave: the row used to slide there, and nobody found Save.
  Under 640 px it has two rows and one speed button, above it three. On its
  side a phone shows a top line, the picture and one row of buttons; the
  timeline, its previews and the range chips are not drawn (`timeline` in
  `replay-console.tsx`; the viewer's own switch is not touched). Full screen
  is the picture and that row.
- Variants: `short:` (on its side: ≤ 520 px high and ≥ 480 px wide, because
  an upright phone with its keyboard open is wider than high too: no header, 36 px
  controls, one control row, a single speed button that cycles,
  ±1 s and the timeline toggle hidden, two-column save sheet), `desk:` (a
  mouse or trackpad is present: keyboard hints and the shortcut card only
  then, so a touch-only iPad does not show them), `max-[359px]:` (the
  320 px iPhone SE hides ±1 s and the timeline toggle), and under 400 px the
  replay buttons lose some padding.
- Under 480 px no button of the row is narrower than 33 px, and the first two
  rows take the whole width (end of `review-desk.css`). A window that somebody
  types into stands by itself in the console (`GoToTime`, `useScoreSheet`): what
  is drawn only on one shape of the page goes away when the keyboard comes.
- The replay console has `overflow-x: hidden`: a focused button can no
  longer slide it sideways on a narrow phone.

## 10. Known limits and open items

The 2026-12-13 checks used local Chromium, simulated camera streams and a
recorded example scene. Test the full path again on physical iOS devices
and on a live court with independent camera feeds. The older deployment
notes below describe the state on their recorded dates.

**Found 2026-12-13 (evening), not fixed (the owner is reworking the UI):**
`tablet-check.mjs` fails "replay fits the screen" in landscape on three
of its tablets, the same with and without the preload change: iPad Pro 11
1194×834 (the control deck ends at 874 px, pictures 317 px), Galaxy Tab
S4 1138×712 (deck at 748, pictures 199 px), iPad Mini 1024×768 (deck at
764/768, pictures 215 px). The portrait layouts and the 44 px rule pass.

**Opening time, what is left** (§9, 2026-12-13): on a slow processor the
hls.js chunk is asked for only when the page's code runs (563 ms on the
tablet profile, the scripts were in at 136 ms), and the playlist is
fetched after it (no-store, so it cannot be preloaded as it is). Loading
hls.js with the page's scripts would mean evaluating it on the server too
(it is imported dynamically for that reason); measure before changing.

**Deployed 2026-12-11 ~12:08 Baku: the speed work** (public `26eaed6` =
padel-full `f84e5ac`, build `VJ9XdWk9Fi9mw_y_gc5AR`, `web` only, 110 s;
COMMIT_LOG 2026-12-11 (2)). Not yet seen with real cameras: the club relay
was off and no detector camera published that day (`/api/health`: 0 files
per camera). Next time the cameras stream: the live and replay pages on a
tablet, signed in.

**Found 2026-12-23 while building club mode, older, left as it is on our
server** (none of it is in club mode):
- the data of a public share page holds who saved the clip (`createdBy`, an
  email); the page does not show it, but its source has it;
- `CLIPS_DIR/drawn` keeps the pieces from before a restart for ever;
- a save that fails leaves its folder with the videos cut so far;
- a recorder that hangs holds a save for fetch's own five minutes;
- players see **Align**, though the server refuses their save;
- on a 360-390 px phone in Azerbaijani and Russian the replay's last tab runs
  off the screen (`.club-site` in `app/globals.css` has the repair).

Open, roughly in order:

1. **Confirm replay on the real cameras** — `/api/health` lists both camera
   folders with counts; on a phone: open, far tap, drag back, frame steps,
   ⟲ 10 s; an iPhone too (§8 if not).
2. **AutoReload never fires while a video plays**, and the replay page now
   plays continuously — a courtside tablet left running keeps old code after a
   deploy until someone pauses it. Fix idea: when a new build is known and the
   page is idle (no touch for N minutes), reload and reopen at the same moment
   (e.g. a `?t=` parameter).
3. **Bandwidth of six cameras** (2026-12-11, §9 "Six cameras"): opening,
   jumping and live are now fast, but PLAYING six full-quality cameras needs
   ~21–25 Mbit/s on the viewer's line (2 club cameras ~2.1 Mbit/s each, 4
   detector copies ~4 Mbit/s each); below that they stall whatever the page
   does. The camera choice (VAR = the two club cameras, ~4 Mbit/s; one
   camera) is the way out today. Options, each the owner's call:
   - **detector copies at 30 fps / 2.5 Mbit/s** on the court PC
     (`--var-fps 30 --var-kbps 2500`): the same picture per frame (measured
     on the 4 Dec footage: PSNR 34.62 vs 34.53 dB, SSIM 0.932 vs 0.931),
     −37 % of all bytes; frame steps on those cameras become 1/30 s (the
     120 fps view keeps every frame). At 30 fps / 1500 kbit/s (until
     2026-12-10) the ball vanished from the PC camera's copy: look at the
     ball on a test copy before switching;
   - **tile renditions**: a second, smaller copy for the grid and the full
     one when a camera is maximized or zoomed (a second NVENC output on the
     court PC; the NVR's sub stream for the club cameras). Not on the VPS: 4
     shared cores;
   - **the VPS's TCP settings** (`net.ipv4.tcp_slow_start_after_idle=0`,
     BBR with `fq`): a segment after a pause would not start from a small
     window again (a server change);
   - **measure the club's internet**: the tablets at the club download
     through it, and the detector copies go up through it.
4. **Next club visit** (`docs/CLUB_VISIT_2026-09-04.md`, "Next visit"):
   channel 8 shutter 1/500 at the NVR's own monitor; find the second router and
   **cable the club PC** to it (the relay rides on Wi‑Fi today); upload speed
   test; what channel 3 shows; photos; relay health and log size (ffmpeg
   appends to `C:\padel-relay\logs\` for ever).
5. **Courtside tablet** (phase 4) and a real domain instead of
   `72-62-236-90.sslip.io` (change `DOMAIN`, `AUTH_URL`, the Caddy block).
6. Later: thumbnails while scrubbing, links to a moment (`?t=`), more courts.
7. **Detector cameras, first real use** (2026-10-26 build): deploy (§7: the
   MediaMTX container must restart for the new paths), set
   `VAR_SERVER` / `VAR_PUBLISH_PASS` on the detector PC, run with `--var` at
   the court, check the club's upload carries ~4 Mbps per detector camera
   on top of the relay, Align each camera once, and see whether the offset
   stays put from one session to the next. Six tiles on a phone are heavy
   (decode and data); "VAR" / "Detector" / one camera keep it light.

## 11. Rules (the owner's, and lessons)

- Commit every turn with a `COMMIT_LOG.md` entry; **never push `padel-full`**.
  The public repo may be pushed (normal commits, never a force-push over
  commits you have not seen).
- Another session may commit in this workspace at the same time: `git add`
  explicit paths only; never stash, reset or `add -A` in `padel-full`.
- This PC shuts down when overloaded: keep it under 60 % CPU, one heavy job
  at a time.
- No passwords in git — the NVR, relay, publish and database passwords live
  only in `.env` / `relay.env` files and with the owner.
- North = channel 2, south = channel 8.
- Product framing: replay for disputes, never automatic line calling.
- `CLAUDE.md` "Lessons already paid for" lists the traps already hit (hls.js
  progressive mode, backward seeks, follower seek-chase, `play()` on an ended
  video, a playlist that never changes, module copies in `next dev`, …).

## 12. History in one screen

| date | |
|---|---|
| 2026-09-02 | scaffolded: MediaMTX + Next.js, simulator, replay of 40 s windows, live, clips, share links |
| 2026-09-03 | phone/tablet layout, login, AutoReload, `/api/health`; deployed on the shared VPS behind the host Caddy; public snapshot repo created; the club's answers (no static IP, Dahua NVR, AnyDesk PC) → relay on the club PC |
| 2026-09-04 | club visit: relay running and reboot-proof over the PC's Wi‑Fi; real network mapped; relay URL bug fixed; replay windows streamed via MSE |
| 2026-10-21 | the owner: rolling back "doesn't work, slow, laggy". Audit measured why; replay rebuilt as one HLS timeline over the recording files; 11 bugs found and fixed while driving it (COMMIT_LOG); exported and deployed |
| 2026-10-25 | this handover; docs brought up to date; `scripts/checks/` committed |
| 2026-10-26 | the in/out detector cameras as extra angles: N-camera grid, VAR / Detector focus, per-camera clock offsets + Align, detector uplink from `live_multi.py --var`; deployed (MediaMTX recreated), first detector camera recorded on the server |
| 2026-10-28 | rebranded as Padel Center Baku (colours, logo, fonts, brand login and courts pages, icons on every control); then the VAR review (incidents, rock / loop, save sheet, broadcast badges), live sync + instant replay, the control-room courts page; live page back on hls.js in Chrome |
| 2026-11-03 | detector cameras of ANY name (other courts, more Pis): MediaMTX regex path, listed by `lib/courts.ts` when publishing or recorded; the live page adds and drops their tiles by itself; the in/out project's Court Control app sends them with one tick |
| 2026-12-07 | a maximized camera keeps every control; Drawings / Analytics / Drawn video named, with a line saying why nothing is drawn and the one-tap fix; live page camera choice, full screen and a true Live badge; small tiles keep their names (zoom buttons step aside); incidents kept per court; an empty detector folder no longer lists a camera |
| 2026-12-07 | the 120 fps view: a maximized detector camera, paused or slowed down, shows the court PC's own recording (every frame, 1280×800) on the console's clock; frame steps 1/120 s |
| 2026-12-07 | tablets as the referees' screen: 44 px controls everywhere, a two-row control deck the same either way up, a bigger clock; `tablet-check.mjs` |
| 2026-12-08 | the court PC's calls and points on the replay: marks on the bar, a points strip (previous / next point, P / N), Contact (C) stops on the deciding contact with the in/out system's verdict over the pictures |
| 2026-12-08 | the replay opens at a moment (`?at=<epoch ms>`, within the last 6 h): the court website's point page links there |
| 2026-12-11 | live and replay made fast with six cameras at full quality (the owner: "unbearable"): one-GOP segments, one opening moment, small fetch-ahead budgets, followers released on the leader's segment, live at one common delay on whole segments, media routes outside the proxy, the index kept warm, hls.js light + its worker; replay opens in 2.3 s instead of 3.9–18 s on 20 Mbit/s, live stays ~4 s behind instead of drifting to 13 s (§9) |
| 2026-12-13 | Courtside controls and lower live delay (`521e0ba`), precise handoff and faster angle changes (`6571c80`), on-demand 3D status and reduced-motion loading (`8eed690`). |
| 2026-12-13 | the replay page's HTML preloads the leading camera's first segment (`lib/replay-preload.ts`, the opening shared in `lib/replay-opening.ts`): first picture on a phone profile 1.27–1.35 s instead of 1.84–1.97 s, LAN unchanged; not deployed |
| 2026-12-23 | club mode: the same site on a court's own computer, without our database (sign-in by ticket from the court website, the court's touch screen, clips and corrections as files); deleting a clip; up to nine security cameras a court; deployed 2026-12-25, off on our own server ("On a court's own computer") |
