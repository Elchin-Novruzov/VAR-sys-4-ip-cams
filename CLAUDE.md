# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Court replay for a padel club on its existing security cameras: both ends of
the court on one clock, rewind, scrub, slow motion, frame step, pinch zoom,
"save this moment" with a public share link. Phones and tablets are the
primary devices — every change must hold up at phone and tablet sizes.

Start with [HANDOVER.md](HANDOVER.md): current state, how everything works,
operations, troubleshooting and open items in one place.

Where the story lives: [PLAN.md](PLAN.md) (product decisions, architecture,
phases), [README.md](README.md) (local run), [COMMIT_LOG.md](COMMIT_LOG.md)
(newest-first history of what changed and why — **read the top few entries
first**, and add an entry with every commit), [docs/DEPLOY.md](docs/DEPLOY.md)
and [docs/CAMERA_SETUP.md](docs/CAMERA_SETUP.md) (the path to production).

2026-12-13 · Implemented and documented by Codex · Project credit **Codex 6.3 Astra Ultra mode**

Public revision `8eed690` was deployed to [the VAR site](https://72-62-236-90.sslip.io).
The [release log](COMMIT_LOG.md) links three revisions to the new controls, faster
live and replay paths, and on-demand 3D. Start with the [player walkthrough](README.md#review-a-point)
to reproduce a report. Check the web build, court service and camera availability
separately. The six-angle performance checks used recordings.

## If this is the public clone

This folder may be the public snapshot
(github.com/Elchin-Novruzov/VAR-sys-4-ip-cams, snapshot commits exported
from the private `padel-full` workspace) cloned on the user's Mac. Same
conventions apply — commit every turn, add a `COMMIT_LOG.md` entry — with two
differences: **pushing to origin is allowed here** (the user owns the repo and
merges it back into `padel-full`; never rewrite its history), and the in/out
project's recordings that `scripts/sim.ts` defaults to are not in this repo
(`SIM_SOURCES` points the simulator at any two videos, see README). There is
no memory of earlier sessions on this machine; the log is the memory.

## Commands

Local dev needs three terminals (Node 22+, pnpm, ffmpeg on PATH):

```bash
pnpm mediamtx     # media server (downloads binary once)
pnpm sim          # two court recordings loop in as fake cameras
pnpm dev          # the site on :3000   (dev:lan binds 0.0.0.0 for phone testing)
```

Dev login `dev@local` / `dev` (from `.env.local`; ignored in production
builds unless `LOCAL_LOGIN=1` and `MONGODB_URI` is empty: test rigs and the
court PC's simulation, **never the VPS**). Real logins: `pnpm seed-user email
name password admin`.

Run `pnpm typecheck` and `pnpm lint` before committing.
`pnpm exec tsx scripts/checks/transport-check.ts` exercises the live transport
and replay scheduling rules offline, `clip-film-check.ts` beside it the films of a saved clip.
Verify playback in a real browser as described below.

## Architecture in one breath

MediaMTX receives RTMP from the cameras and records a rolling fMP4 buffer
(1 s parts, 15 s files that start on a keyframe, deleted after 4 h).
**Next.js is the only thing the browser talks to**: every video byte goes
through a route handler that checks the session and that the camera path
exists in `config/courts.json`. Replay (since 2026-10-21) is **one HLS
timeline per camera over the whole buffer**: `lib/recordings.ts` indexes
the recording files (moof boxes only, refreshed in the background every
~3 s), cuts them into one-GOP segments (1 s on the detector cameras, 2 s on
the club's, ~0.5 MB each) and serves a live playlist with delta updates
(`/api/replay/<camera>/index.m3u8`), init sections and remuxed segments;
`lib/replay-player.ts` plays it with hls.js (the browser's own HLS on an
old iPhone) and maps video time to wall clock; `components/replay-console.tsx`
keeps every other camera on the clock of the one it follows.
`components/review-desk.tsx` handles elapsed time and **Go to time**.
`components/scrubber.tsx` provides finer control over the recording.
Live view proxies MediaMTX's HLS and uses a common delay across the grid
(see HANDOVER §4). Saving a clip copies the pictures of every camera out of
the recordings (`lib/clip-film.ts`: no sound, holes left out) into MP4s in
`clips/<id>/`, plus a Mongo doc with a share token.

Invariants that span files:

- Camera paths in `config/courts.json` must match `paths:` in
  `infra/mediamtx.yml`; `retentionHours` must match `recordDeleteAfter`.
  The in/out detector cameras are the exception (since 2026-11-03): ANY
  `<court>-det-<name>` (pushed by padel_analytics `live_multi.py --var` /
  its Court Control app) is accepted by MediaMTX's `~^court[0-9]+-det-`
  path and listed by `lib/courts.ts` once it publishes or has recordings;
  `config/courts.json` only gives known ones their labels. Everything that
  reads a court's cameras goes through `getCourt(s)`, so live, replay,
  clips, offsets and the route handlers' path check all see them.
- Every recorded time is on the **court clock** = the camera's own times +
  its offset (`lib/offsets.ts`): `/api/replay/state` shifts the spans,
  `CameraPlayer.offsetMs` shifts the playlist times, `lib/clips.ts` cuts at
  `start − offset`. Anything new that reads recording times must apply it too.
- The court PC's drawings and analytics over the replay (overlays, since
  2026-12-03, HANDOVER §4): their times are on the **camera's own recording
  clock** (before Align); the page adds the camera's offset (it subtracts
  `offsetMs` from the frame on screen before looking a shape up). Uploads go
  to `/api/overlay/agent/…` (Bearer token, `agentAuthorized` of
  `lib/drawn.ts`), which must stay public in `proxy.ts` like
  `/api/drawn/agent/`; the readers need a session.
- The site reads MediaMTX's recordings: `RECORDINGS_DIR` is the root of
  `recordPath` (local `./recordings`; Docker: the `recordings` volume
  mounted read-only into `web` at `/recordings`). `/api/health` shows the
  files it sees per camera — `null` means the mount is missing.
  `recordFormat: fmp4` is required (the index reads moof/trun and mtxi).
- `proxy.ts` is the auth middleware; anything reachable logged-out must be in
  its `PUBLIC_PREFIXES` (login, share pages, shared-clip files,
  `/api/version`, manifest).
- **The media GETs are left out of `proxy.ts`'s matcher** (since 2026-12-11):
  `/api/video/hls/**` and `/api/replay/<camera>/index.m3u8 | init/… | seg/… |
  thumb/<file>/<from>.jpg` (the keyframe previews since 2026-12-12; a `.jpg`
  is also skipped by the matcher's static-file rule, so the route's own
  check is all that keeps it private).
  The proxy decrypted, re-encrypted and re-sent the session cookie on every
  one of them (~30 requests a second with six cameras). Each of those routes
  calls `mediaRefused(req, camera)` (`lib/media-auth.ts`: verifies the cookie,
  keeps the verdict up to 60 s, sets no cookie, and knows which cameras this
  login may see) before anything else. A new
  media route either does the same or stays under the proxy;
  `scripts/checks/media-auth-check.mjs` tests the rule.
- **Club mode (2026-12-23, HANDOVER.md "On a court's own computer"):** with
  `COURT_TICKET_SECRET` and no `MONGODB_URI` (`lib/club-mode.ts`) this site runs
  on a court's own PC: no database (clips, Align are files), no accounts (the
  court website signs its visitors in), one court, the club's own name
  (`lib/own-club.ts`), and from outside the club one or two cameras at a time
  (`lib/chosen-cameras.ts`): a page with videos never loads more than two at
  once when `useSiteMode().outside`. Our server has none of it: every change
  must leave it as it is. `scripts/checks/club-mode-check.mjs` tests both.
- `/api/version` + `AutoReload` (root layout) make long-lived courtside pages
  reload themselves on a new build. Keep the version route public and
  `no-store`.
- **English, Russian and Azerbaijani (since 2026-12-21).** Every text a person
  sees comes from `lib/i18n/dict/*.ts` (one `{ en, ru, az }` entry per text,
  `{name}` placeholders; English is the source and the fallback): a server
  component does `const t = await getT()`, a client one `const t = useT()`;
  `t("key")` is type-checked against the dictionary. The language is the
  `padel_lang` cookie (the court website under /court writes the same cookie
  and `localStorage.padel_lang`), else the first of en / ru / az in
  Accept-Language, else English; the root layout reads it and wraps the page in
  `I18nProvider`, `LangSwitch` (header, sign-in, share page) sets it and calls
  `router.refresh()`. New text = a new dictionary entry in all three, never a
  literal in JSX, with the words decided in
  `padel_analytics/inout/WORDS_RU_AZ.md`; Azerbaijani never puts a case suffix
  after a number or a placeholder, Russian never declines a team or player name ("Очко: {team}",
  "Решений: {n}"). Camera and court names (`config/courts.json`) are data and
  stay as written. The audit scripts (`scripts/checks`) find buttons by their
  English names and run with no cookie: keep the English text of `Play`,
  `Pause`, `10s`, `back one frame`.
- Touch sizing lives in `app/globals.css` (44 px controls, 40 px under
  640 px); short-landscape phones hide the header (`.app-header`) and keep
  the replay controls on one line (`.controls-row`). New controls inherit
  this — don't hardcode heights.
- Full-screen pages subtract `var(--chrome-top)` (header + iPhone status
  bar), not `--app-header`; the replay pictures' floor is `--tiles-min`.
  Phone/iPad rules use the `short:`, `desk:` and `max-[359px]:` variants
  (HANDOVER §9 "Phones and iPads"); run `scripts/checks/responsive-audit.mjs`
  after any layout change.
- The look is **Padel Center Baku**'s brand (since 2026-10-28): colours are
  the tokens in `globals.css` `:root` (no new hex values in components),
  headings `.display` (Bebas Neue), buttons `.btn-accent` / `.btn-brand` /
  `.seg` with `aria-pressed`. Those classes are unlayered, so Tailwind
  utilities need `!` to override them. `motion` animations stay on the
  brand pages, never in the replay console. HANDOVER §9 "Look and brand".
- `scripts/checks/replay-audit.mjs` finds the clock by `[data-clock]` and
  buttons by accessible name (`Play`/`Pause`, `back one frame`, `10s`,
  `−10`, `1×`): keep those names when restyling the console (during a VAR
  review the play button is `Stop review`).
- The VAR review (Mark / Rock / Loop) drives the clock from the console's
  100 ms tick through `act.current.seekWall` (the tick's closure is the first
  render's). Anything that moves the picture elsewhere calls `endReview()`.

## Lessons already paid for (don't rediscover)

- Server pages must not pass **functions** to client components — the clip
  and share pages 500'd for a day this way. Pass strings (`fileBase`).
- `fmtDateTime` in `lib/time.ts` is hand-rolled because Node and Chrome
  resolve the default locale differently → hydration mismatch. Don't switch
  it back to `toLocaleString`.
- The media `.gitignore` rules must stay **anchored** (`/clips/`,
  `/recordings/`, `/.mediamtx/`). A bare `clips/` once silently kept
  `app/(dashboard)/clips/` and `app/api/clips/` out of git entirely.
- **A page that keeps its old content after `router.refresh()`, or a link that
  does nothing** (2026-12-24): the React in Next 16.2 loses the wake-up of a
  waiting update. It is repaired by `patches/next@16.2.10.patch`; a build says
  "run pnpm install" when the repair is missing. HANDOVER "The page that never
  came". Don't look for it in our pages, and don't drop the patch with an update
  of Next before `club-mode-check.mjs` part 15 passes without it.
- What passes `proxy.ts` is cut at 100 kB (`next.config.ts`,
  `proxyClientMaxBodySize`, since 2026-12-24): Next keeps that much of every
  question in memory before anybody asks who sends it. A new route that takes
  more stays outside the matcher and checks its caller first, like
  `api/drawn/agent`.
- Next 16 refuses a second `next dev` in the same folder. To test a
  production build alongside the user's dev server: `pnpm build`, then run
  `.next/standalone` on port 3001.
- `.env.local` edits hot-reload, but a server started **before** a variable
  existed needs one restart (Mongo URI is read lazily for this reason).
- Cameras record ~25 fps: the product is replay for disputes (double bounce,
  glass-first), **never** automatic line calling. Keep that framing in any
  user-facing text.
- Replay used to fetch 40 s windows (blob, then MSE): rolling back past a
  window's start was a new 20 MB-per-camera download, 16 s of blank picture
  on a phone on 4G (measured 2026-10-21). Don't go back to windows; the HLS
  timeline loads the one GOP around the target, ~0.5 MB per camera (one GOP
  per segment since 2026-12-11; two GOPs per segment doubled every jump).
- hls.js `progressive: true` with a live playlist corrupts its timeline:
  a reload copies a half-parsed segment's duration (one frame) into the new
  playlist. Keep it off; segments are one moof+mdat.
- hls.js only drops a running download when you seek *forward* past it;
  rolling back waited for the old segment first. `CameraPlayer.seek` stops
  and restarts loading for a target that is not downloaded.
- Several cameras on one line (six since 2026-12): after a jump every shown
  camera loads only the segment holding the target (lookahead 0.5 s,
  `AHEAD.first`) until all of them show it; the followers start as soon as
  the leader's segment has ARRIVED (`FRAG_LOADED`), not when its picture
  shows (waiting for the picture put two downloads in a row: 2.2–3.2 s per
  jump on 20 Mbit/s). Fetching ahead stays small while paused (1 s) and for
  the followers (4 s): every byte fetched ahead competes with the picture
  someone waits for. A follower that falls behind seeks ahead without
  aborting its own download, at most every 1.5 s — aborting made it chase
  for ever on 10 Mbps. Resume = seek first, then startLoad, or hls.js
  fetches the old position.
- `play()` on an *ended* video restarts it from the oldest moment (HTML
  spec). The console stops at the end of a camera that stopped streaming.
- Before hls.js reaches its start position the element sits at time 0 —
  the oldest moment of the buffer. `CameraPlayer.wallNow()` stays null
  until it is positioned (a camera created then opened 4 h back).
- A playlist that never changes makes hls.js reload it in full every
  second. A camera that stopped streaming gets `#EXT-X-ENDLIST` (after 10 s
  without writes, never between two files); the page restarts its player
  when the camera records again.
- `lib/recordings.ts` keeps its index on `globalThis` (the dev server
  gives each route its own module copy), and `lib/thumbs.ts` its job,
  queue and breaker (`__padelThumbsV1`): **restart the dev server after
  editing either**, a hot reload keeps the old instance.
- A deploy that changes `infra/mediamtx.yml` needs `up -d --force-recreate
  mediamtx` on the server: the config is a single-file bind mount into a
  prebuilt image, `up -d --build` leaves the old container (and the old
  file's inode) running. The detector paths were refused as unknown after a
  normal deploy on 2026-10-26.
- Chrome answers "maybe" to `canPlayType("application/vnd.apple.mpegurl")`
  now. Every player tries **hls.js first** and falls back to the browser's
  HLS only without Media Source; Chrome's own HLS left the second live
  camera black (2026-10-28).
- MediaMTX 1.20.1 does write PROGRAM-DATE-TIME on its live playlists, but
  it is **not one clock across the cameras**: on 2026-12-11 the newest date
  trailed now by 1.2–6.8 s, differently per camera, and lining the tiles up
  by it threw them 3.5–7 s apart. Live sync dates a frame by its distance
  behind its own live edge (`hls.latency`, HANDOVER §4 "Live sync"):
  120–300 ms apart on six cameras.
- [Live transport](lib/live-transport.ts) uses low-latency parts on eligible
  HTTP/2 and HTTP/3 connections. It respects the advertised hold-back with a
  1.4 s floor. Slow connections, data saving or an incompatible playlist
  keep the grid on whole segments. Check the whole grid on a throttled link.
  On 2026-12-11, using parts unconditionally on 20 Mbit/s stalled for 26 of
  120 camera-seconds and pushed the grid 10–13 s behind live.
- hls.js is its **light build** (`hls.js/light`, `lib/hls-loader.ts`), with
  its transmuxer worker copied to `public/hls.worker.js` before every build
  and dev start (`scripts/copy-hls-worker.mjs`, git-ignored; hls.js's ESM
  builds do not bundle the worker, so `enableWorker` alone did nothing).
  Import only TYPES from `"hls.js"`: a value import puts the full build in
  the page next to the light one.
- The replay page's HTML preloads the leading camera's first segment
  (`lib/replay-preload.ts`). It is only right while the server computes the
  opening exactly as the page does: the moment, focus and leader live in
  `lib/replay-opening.ts` (shared, change them there only), the segment in
  `CameraIndex.openingSegment` (hls.js's own rules). A preload is only
  worth it for an **immutable** response: the `no-store` playlist was
  downloaded twice (preload, then the player's own; 2026-12-13).
- Never run `pnpm mediamtx` (recordDeleteAfter 4h) on a folder holding
  test recordings: it deletes them. Live tests record into a scratch
  recordPath with their own MediaMTX config; read-only tests use a config
  with `record: no`.

## Verifying in a real browser (no test framework)

The established workflow (see COMMIT_LOG entries from 2026-09-03):

1. Get a session cookie by scripting the login: GET `/api/auth/csrf`, then
   POST `/api/auth/callback/credentials` with the csrf token and the dev
   login; store cookies as a Playwright storage-state JSON.
2. Drive the installed Chrome headlessly with `playwright-core` and
   `chromium.launch({ channel: "chrome" })` (no browser download), or
   `pnpm dlx playwright screenshot --browser chromium --channel chrome`.
3. With `pnpm sim` running there is real video: wait for
   `video.videoWidth > 0`, not just selectors.
4. Responsive checks: assert
   `document.documentElement.scrollWidth <= clientWidth` at 390×844, 844×390,
   820×1180, 1180×820 and screenshot each; look at the screenshots.
5. Replay timing: `scripts/checks/replay-audit.mjs` does all of this and
   prints OK/FAIL per step (`scripts/checks/README.md`). By hand: throttle
   with CDP `Network.emulateNetworkConditions`
   (a phone on 4G: 10 Mbps, 60 ms) and read the players through
   `window.__replay` (development builds, or `?debug` on any build):
   `wallNow()`, `frameTime` (the frame on screen), `buffered()`. A
   production build has no dev login: sign a session cookie with
   `next-auth/jwt` `encode` and the local `AUTH_SECRET` (salt
   `authjs.session-token`) instead of creating a user in the shared Mongo,
   or start it with `LOCAL_LOGIN=1` and `MONGODB_URI=""` (never the real
   site's secret, never on the VPS).
6. Speed: measure in a **production build** (the dev server compiles each
   route on first use and ships unminified scripts: ~3× slower replay), six
   cameras, throttled to 20 and 10 Mbit/s with 90 ms; COMMIT_LOG 2026-12-11
   has the numbers to compare with.

## Conventions

Commit every turn, never push. Every commit gets a newest-first entry in
[COMMIT_LOG.md](COMMIT_LOG.md) saying what changed, why, and how it was
verified.
