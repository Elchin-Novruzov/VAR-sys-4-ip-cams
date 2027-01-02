# Browser checks for replay

There is no test suite; replay is verified by driving the real page in
headless Chrome. These are the tools behind the 2026-10-21 numbers in
`COMMIT_LOG.md`.

| file | what |
|---|---|
| `replay-audit.mjs` | the phone audit: open, far tap, drag back at 1m zoom, −10 ×3, frame steps on both cameras, 10 s of play, slow motion, ⟲ 10s, −1s inside played video, heap, layout. Prints one line per step with OK/FAIL; exit code 1 on any FAIL. |
| `mint-session.mjs` | a session cookie for a local **production** build (no dev login there). |
| `responsive-audit.mjs` | (2026-10-28) every page on 18 phone and iPad profiles (Playwright's device list: iPhone SE / SE3 / 13 / 15 Pro Max, Galaxy S8, Pixel 7, upright and on their side; iPad mini, Air, Pro 11, Pro 12.9 both ways). Flags sideways scroll, content cut off by its own box, the replay console taller than the screen, the save sheet off screen; notes tap targets under 32 px and items behind a sideways scroll. `DEVICES=iPhone,iPad PAGES=replay` narrow it, `SHOTS=0` skips screenshots, `OUT` is where they go. |
| `review-check.mjs` | (2026-10-28) the VAR review on the replay page: `?back=20`, M, R (prints the clock going forward to +1 s and back to −2 s around the mark), Escape, O (the loop wraps), S with a tag. The save POST is answered in the browser, so nothing is cut or stored. `VIEW=390x844` etc. |
| `tablet-check.mjs` | (2026-12-07) eight tablet profiles either way up, with Drawings on and an incident marked: every control on replay and live at least 44 × 44 px, the replay console within the screen (both deck rows visible), screenshots. `TABLETS=` narrows it. |
| `fullscreen-check.mjs` | (2026-12-07) a maximized camera keeps every control: one tile, every button on screen, −10 moves the clock 10.00 s, 0.25× pressed, leaving restores the grid. `VIEW=` as above. |
| `drawings-live-check.mjs` | (2026-12-07) the Drawings / Analytics buttons and the line that says why nothing is drawn (Go to, Show the high-speed cameras), F / next camera / Esc, incidents kept over a reload, the live page's badge, camera choice and full screen. Needs drawings within `OVERLAY_KEEP_HOURS` of now: for older footage start the dev site with e.g. `OVERLAY_KEEP_HOURS=400 RECORDINGS_DIR=… CLIPS_DIR=…` (a copy of the server's `clips/overlay`), and the live part a scratch MediaMTX (below). |
| `hifps-check.mjs` | (2026-12-07) the 120 fps view: maximize the detector camera, pause → the pill says "120 fps" and a 1280×800 picture shows on the console's moment; 12 frame steps = 100 ms; the pill turns it off and on; 0.25× keeps the sharp picture within a few ms. Needs a detector camera recorded in the last hours and a court PC agent answering (COMMIT_LOG 2026-12-07 has the local recipe). `CAM=`, `BACK=`, `VIEW=` / `DEVICE=`. |
| `clip-film-check.ts` | (2026-12-24) the films of a saved clip by themselves, a second, without a site, a camera or a media server (`pnpm exec tsx scripts/checks/clip-film-check.ts`; `lib/clip-film.ts`, `lib/clip-clock.ts`): it writes recordings with sound, holes, late pieces and changed settings, cuts films out of them and reads every box: no sound, the index in front, no picture twice or left out, none that stands still; and which sentence a clip gets when something is missing. What the pages make of it: parts 1, 16 and 17 of `club-mode-check.mjs`. |
| `game-film-check.ts` | (2026-12-26) the videos of a game (`lib/games.ts`, `lib/game-film.ts`), 13 s, no site, camera or media server (`pnpm exec tsx scripts/checks/game-film-check.ts`): it writes a recording, keeps a game out of it, and looks at the brightness of every picture of the parts: the right moment, none twice, none missing, the same before and after the copy; the video of all points; Range; clocks that disagree; days and gigabytes. |
| `session-age-check.ts` | (2027-01-01) how long a sign-in is good (`lib/session-age.ts`), a second, no site (`node --import tsx --test scripts/checks/session-age-check.ts`): a person 8 hours or 30 days, a court's own screen 400 days from its last use, a ticket what is left of its 12 hours. |
| `opening-check.ts` | (2026-12-29) what is asked for before it is needed, a second, no site and no browser (`node --import tsx --test scripts/checks/opening-check.ts`): the pieces the live page brings, how the player takes them, what the replay fetches while nobody touches it. After a change there run `live-sync-check.mjs` too: a mistake in it leaves the page looking fine and the tiles apart. |
| `easy-replay-check.ts` | (2026-12-27) the rules behind the players' own screens, a second, no site and no browser (`pnpm exec tsx scripts/checks/easy-replay-check.ts`): where a touched rally begins and which one "Last rally again" plays (`lib/touched-points.ts`), how long its video is (`lib/game-moments.ts`), which court is free, until when one plays and which of them wait for it (`lib/court-state.ts`), and how this site knows a court's own screen (`lib/court-screen.ts`): once, never round and round; which keys the row has while the picture runs or stands, and a picture key that is held (`lib/easy-keys.ts`). |
| `points-check.mjs` | (2026-12-08) the court PC's calls and points: sends a made-up game of 10 points as the PC does (`PUT /api/overlay/agent/marks/…`, a wrong token refused) into the recording's last minutes, then: the points strip and its count, 10 pins and 20 ticks on the bar, next point plays point 1 from 4 s before its contact, Contact stops on the call's frame (paused, the verdict in the strip and on the card), N N P C, a fixed call says so, the card goes when playing, no sideways scroll, no page errors. Needs a dev site over any recording of the court started with `DRAWN_AGENT_TOKEN=marks-test` (`TOKEN=`). `VIEW=` / `DEVICE=`, `COURT=`, `CAM=`. |
| `live-sync-check.mjs` | (2026-10-28) live sync on the live page: the spread between the tiles at rest, after one tile is knocked 1 s back, and 3.5 s back. Needs a MediaMTX with two cameras publishing — see "Live tests" below. Opens `/courts/court1/live?debug` (`window.__live` on a production build too). Six cameras, whole segments (2026-12-11): 120–320 ms apart at rest, back in line within a few seconds after either knock. |
| `media-auth-check.mjs` | (2026-12-11) the media routes outside `proxy.ts` (`lib/media-auth.ts`): replay playlist, init and segment, live playlist and init, each without a cookie, with garbage, another secret, an expired or tampered token, the other cookie name's token → 401; signed in (also a cookie in two chunks) → 200 with no Set-Cookie; gzip and `Vary` on playlists, the live init kept an hour, a dead MediaMTX session → 404, an unknown camera → 404; the pages and `/api/replay/state` still behind the proxy (the session rolls there). Needs `AUTH_SECRET` = the secret of the site under test (a local build only: never mint with the real site's) and a camera publishing. `BASE`, `COOKIE`. |
| `club-mode-check.mjs` | (2026-12-23) this site on a court's own computer, without our database (HANDOVER "On a court's own computer"). It starts the production build itself, again and again, with scratch folders and a stand-in for the media server: no camera, no internet, seven minutes. Clips as files (a failed save, a power cut in the middle of one), deleting, `CLIP_KEEP_DAYS`, whose clips go when the disk is full, more than the 200 clips of one page, Align in a file, the ticket (every wrong one, used once, 12 hours), a post from another website's page, every refusal of the court's touch screen and its way back, signing out, share links and the QR code, logins that are over (an account deleted, a tablet removed: `COURT_ENDED_FILE`), a visitor outside the club (two cameras at a time, his choice, the clip pages), a long video in pieces of 1 MB, whose drawing is made next, a court without line cameras, the computer's clock put back an hour, and that without the secret, or with a database beside it, the site is as before. Ten parts look at pages in a real Chrome: 14 the replay page, 15 the saved clips (six changes of the language and five deletions that all have to show: HANDOVER "The page that never came"), 16 a clip saved around a cut of the network (how long it is, what it lacks, its cameras on one clock), 17 the court's screen when nobody answers at the game's page, 18 the replay page at the edges of the recording, with pictures that play (a moment deleted on screen, a hole, a time typed in, the score of now, Live, nobody answers; about 75 s), 19 the pictures (a made-up film: an open live page gets its picture back, one second back shows the picture of its moment, a browser without the cameras' format is told so), 20 the replay's player, also in Playwright's own Firefox when it is installed (numbered pictures: one on and one back, a line drawn on one, the time bar and the keys, a hole in the internet line, a line too slow, the screen that stays on, the score sheet when the feed falls silent; about two minutes), 21 saving a moment and the saved clips (the rally first, one sheet one clip, whose clips a player sees, the link on plain http, how large one camera is), 22 the replay on phones and with one camera (every button within reach, a phone turned round, the phone's Back, the moment in the address, a session that is over, the way back to the court website), 25 the keys for players (a phone and a court's own screen: what each key does, the steps that take four places while the picture stands and that nothing moves then, every word inside its key in three languages, the way to the whole deck and back; the parts before it press "More tools" first). Started from the folder with `playwright-core` (below) they run, from anywhere else they say SKIP. With `padel_analytics/inout/court_web/front.mjs` there, also the whole way in through it. `ONLY=4,5` runs some parts, `VERBOSE=1` prints every request, `PORT0` moves its five ports (13100). Each part is a process of its own: "AGAIN part 3" means that Node ended it by itself (Windows, before 24.16, `lib/node-version.ts`), and it was run once more. |
| `transport-check.ts` | (2026-12-13) the players' rules by themselves, a second, without a browser, a site or a camera (`pnpm exec tsx scripts/checks/transport-check.ts`): when low-latency parts are asked for, one clock for every camera, from live to replay, the preloaded first segment, stepping; since 2026-12-24 also which camera the clock goes on with when the one it followed is gone, when a moment counts as never recorded, since when there is no picture, that one rally is one point on the score sheet however weak the Wi-Fi is, that the picture on screen is the one of the moment asked for, when a live camera is started again, what counts as "this browser cannot show it", a deleted moment, a hole, another camera that goes on, a time of the day over midnight, "Live" and its number, and that a failed request is never told in the browser's words. |
| `own-club-check.mjs` | (2026-12-23) this site on the computer of a club that is not the first one (`lib/own-club.ts`: `CLUB_NAME`, `CLUB_LOGO`, `CLUB_BADGE`). It starts the production build three times by itself and asks every page in the three languages, as a guest, a player, an admin and the court's touch screen, and every file they name: another club's name and pictures and the first club nowhere; with nothing set the first club's own words and pictures; a logo that cannot be read. No browser, five seconds. `PORT0` (13180), `SITE`. |

## Running the audit

1. A site with **at least two hours** of recording for the court (the far tap
   goes 1.5 h back; `BACK_HOURS` changes that). Locally that means a
   recordings folder with long footage — see "Test recordings" below.
2. `playwright-core` in some scratch folder (it is not a dependency of the
   app; the script resolves it from the current folder):

   ```
   mkdir %TEMP%\pw && cd %TEMP%\pw && npm i playwright-core
   node C:\Users\Admin\Desktop\padel\var-replay\scripts\checks\replay-audit.mjs
   ```

   It drives the installed Chrome (`channel: "chrome"`), nothing to download.
3. Knobs: `BASE`, `SESSION`, `COURT`, `MBPS` (10 = phone on 4G, the hard
   case; 20 = typical Wi‑Fi), `VIEW` (`390x844` phone, `844x390`,
   `820x1180`, `1180x820`), `BACK_HOURS`, `SHOT`.

Expected on the 4.4 h test recording (2026-10-21, 10 Mbps phone): open ≈ 2.4 s,
far tap ≈ 1 s / 1 MB, drag back ≈ 2.2 s from drag start, each −10 ≈ 1 s,
follower on the leader's frame within ~1.5 s, frame steps < 250 ms and exactly
−40 ms on both cameras, no follower seeks during 10 s of play, ⟲ 10s ≈ 1 s,
−1s inside played video < 150 ms, playlist traffic < 100 KB. At 20 Mbps
roughly half the times.

The page exposes its players as `window.__replay` in development builds, and
with `?debug` in the URL on any build: `wallNow()`, `frameTime` (the frame
on screen), `buffered()`, `isLoading()`, `liveEdge()`.

## Production build

```
pnpm build
# copy what the Dockerfile copies
cp -r .next/static .next/standalone/.next/static && cp -r public .next/standalone/public
cd .next/standalone
PORT=3001 HOSTNAME=127.0.0.1 AUTH_SECRET=<from .env.local> AUTH_URL=http://localhost:3001 \
  RECORDINGS_DIR=C:/Users/Admin/Desktop/padel/var-replay/recordings \
  COURTS_FILE=C:/Users/Admin/Desktop/padel/var-replay/config/courts.json node server.js
```

Then `AUTH_SECRET=<same> node scripts/checks/mint-session.mjs > session.txt`
(run from `var-replay/`, it imports `next-auth`), and the audit with
`BASE=http://127.0.0.1:3001 SESSION=<contents>`. Or start the build with
`LOCAL_LOGIN=1 MONGODB_URI= DEV_LOGIN_EMAIL=dev@local DEV_LOGIN_PASSWORD=dev`:
the checks that sign in with the dev login then work on it too (a test rig
only; never on the VPS). Startup prints `[replay] index ready in … ms`
(instrumentation.ts). On this PC (16 threads; keep it under 60 % CPU) the
build was pinned to 6 cores at low priority:
`start "" /wait /low /affinity 3F cmd /c pnpm build`.

`pnpm build` first copies hls.js's worker to `public/hls.worker.js`
(`prebuild`); copy `public` after the build, or the players run without
their worker. A copy of `.next/standalone` taken elsewhere loses pnpm's
links (`@swc/helpers`, `bson`): make `node_modules` (and
`.next/node_modules/mongodb-*`) junctions to `var-replay/node_modules` and
remove such a copy with `rmdir` on the junctions first, never a recursive
delete.

**Six cameras, side by side (2026-12-11).** The speed numbers in
`COMMIT_LOG.md` 2026-12-11 came from two production builds (old on :3001,
new on :3002) over one scratch MediaMTX fed the club's real footage with
`ffmpeg -re -f concat … -c copy` (2 club + 4 detector cameras, ~20.5 Mbit/s),
Chrome throttled to 20 / 10 Mbit/s with 90 ms, or unthrottled (LAN),
820×1180, two runs each, one run at a time with the processor checked
first. What to expect on the new build at 20 Mbit/s: replay open with all
six ≈ 2.3 s / 7.5 MB, −10 and a jump while paused ≈ 1.5 s / 5 MB; live:
the first picture ≈ 1.5 s, all six ≈ 3.1 s, ~4 s behind live, 0–1 stalled
camera-seconds a minute. A concat feed stops when its footage ends: keep a
watchdog that restarts a camera whose path is no longer ready (never a
second publisher on a path that still publishes: MediaMTX lets it take
over).

## Test recordings — do not lose them

`var-replay/recordings/court1-*/` on the dev PC holds 4.4 h of simulator
recording from 2026-09-03 (1 052 files per camera). It is the only long
buffer for testing. **`pnpm mediamtx` uses `infra/mediamtx.yml`, whose
`recordDeleteAfter: 4h` deletes it.** Instead:

- **Replay against old footage:** just `pnpm dev`; the site reads the files
  itself, also when a clip is saved (since 2026-12-24).
- **A growing recording (live edge, cameras stopping and coming back):** a
  scratch MediaMTX config with RTMP on 127.0.0.1:1935, the `cam` publish user
  from `infra/mediamtx.yml`, `recordPath: <scratch folder>/%path/%Y-%m-%d_%H-%M-%S-%f`,
  the same part/segment durations; then `pnpm sim` and `pnpm dev` with
  `RECORDINGS_DIR=<scratch folder>`. Checks that passed on 2026-10-21: the
  bar's end grows ~1 s per second, playlist reloads are deltas only
  (`_HLS_skip=YES`, ~1 KB), ● Live plays without `waiting` events and the
  cameras stay within ~30 ms, ⟲ 10s at the edge < 200 ms, stopping the
  simulator closes both playlists (`#EXT-X-ENDLIST`, no reloads), restarting
  it brings the players back and a tap before the gap lands there.
  To stop only the simulator on Windows, stop the `node.exe` / `ffmpeg.exe`
  processes whose command line contains `scripts/sim.ts` or
  `rtmp://127.0.0.1:1935/court1` — and exclude your own PowerShell process,
  whose command line contains the same text.

## Live tests (live sync, a camera coming back)

Never run `pnpm mediamtx` here: it records into `./recordings` and deletes
the test footage after 4 h. Use a scratch config with recording off and the
record path in a temp folder:

```
sed -e 's/record: yes/record: no/' -e 's#recordPath: ./recordings/#recordPath: C:/Temp/mtx-scratch/#' infra/mediamtx.yml > %TEMP%/mtx.yml
.mediamtx/mediamtx.exe %TEMP%/mtx.yml
```

and publish looped recording files without re-encoding (a few % CPU):

```
ffmpeg -re -stream_loop -1 -i recordings/court1-north/<a file>.mp4 -an -c copy -f flv "rtmp://127.0.0.1:1935/court1-north?user=cam&pass=changeme"
```

(same for court1-south). Run each as its own background job and stop those
jobs afterwards, never every ffmpeg on the machine: the detector PC's own
capture runs ffmpeg too. Measured 2026-10-28: 15–20 ms apart at rest, a
tile 1 s off caught in ~4 s, 3.5 s off in one jump; a tile whose camera
starts later plays within ~14 s without a reload.
