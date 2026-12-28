# Padel VAR

2026-12-13 · Implemented and documented by Codex · Project credit **Codex 6.3 Astra Ultra mode**

Watch a court live, check a disputed bounce from several angles and save a clip.
The camera grid adapts to the recordings available for that court. With both
end cameras and four high-speed cameras, you can review six angles together.

## Review a point

1. **Find the moment.** Open **Cameras** for live video. Tap **−10 s** or
   **−30 s**, then **Pause**. Double-tap or double-click the left or right
   side of a picture to move three seconds back or forward. Choose **Full replay**
   below the video (**Replay** on small screens) to open that exact moment
   paused. **Back to live** ends a rewind on the live screen.
2. **Find an older play.** In **Replay**, choose **Calls** and tap a listed
   call to pause at contact. You can also drag **Full match** or use
   **Go to time**. Enter 10 minutes and 54 seconds for 10:54 of the match.
   Without a match it asks for the time of day instead (hour, minute, second)
   and shows when the recording begins and ends.
3. **Choose an angle.** The list of cameras at the top right shows both
   cameras side by side or one of them. **+** and **−** on the picture bring
   it closer. Pinch to zoom up to 10× and drag to pan. Double-tap the centre to zoom or
   reset. Pause and use the frame arrows for the closest look. Playback speeds
   range from 0.1× to 2×.
4. **Check the score.** **Stats** shows the score after the last recorded point
   at or before the playhead. To see the score before a point, move just before
   it. **Players & match report** opens the linked game when one is available.
5. **Keep the clip.** Choose **Save** and reopen it from **Clips**. Anyone
   with a share link can watch that clip without signing in. For ongoing play,
   return to **Cameras**. **Live** inside Replay stays on the recording timeline.

## Inspect the ball flight

Choose **Drawings** to show available tracking and shot information. **Annotate**
pauses the video so you can sketch on that frame. Use **Done** to resume using
the video controls. Annotations stay in the open replay and are absent from
saved camera clips.

For a recorded call, the **3D** tab opens an estimated court view next to the
video. If the call list opens, choose **3D** beside the call you want.
**Go to contact** brings both views back to that moment. The separate **3D**
link on the point strip opens the court service's point page in a new tab.

Scores and calls depend on game records. A new 3D analysis needs footage from
both end cameras and the connected court service. If it is unavailable, use
the camera replay. A preview image can precede the selected frame. Wait for
the preview badge to disappear before deciding a close call.

See [HANDOVER.md](HANDOVER.md) for operation and verification,
[camera setup](docs/CAMERA_SETUP.md) for onboarding and
[deployment](docs/DEPLOY.md) for server requirements.

## Run it on a laptop with fake cameras

Use Node 22+ (on Windows 24.16+: an older one can end by itself, see
`lib/node-version.ts`), pnpm and ffmpeg on PATH. If PowerShell blocks the pnpm
launcher, run `pnpm.cmd`. The simulator supplies video. To test scores,
tracking or 3D you also need the corresponding court data and services.

Install dependencies and copy the local settings in this folder.

```bash
pnpm install
cp .env.example .env.local        # defaults already point at the local media server
```

Run each command in a separate terminal. Supply two local videos for the simulator.

```bash
pnpm mediamtx                     # terminal 1: media server (downloads the binary once)
SIM_SOURCES="court1-north=/path/a.mp4;court1-south=/path/b.mp4" pnpm sim  # terminal 2, Bash
pnpm dev                          # terminal 3: the site
```

For the simulator in PowerShell, set the sources in its terminal before starting it.

```powershell
$env:SIM_SOURCES = "court1-north=C:\video\a.mp4;court1-south=C:\video\b.mp4"
pnpm.cmd sim
```

Open http://localhost:3000 with the development login from `.env.local`.
Allow about fifteen seconds for the recorder to collect video. For a phone
or tablet on the same Wi-Fi, start the site with `pnpm dev:lan` and open
`http://<this PC's IP>:3000`.

To save clips, set `MONGODB_URI` in `.env.local` and create a login.

```bash
pnpm seed-user you@club.com "Your Name" a-strong-password admin
```

The [public repository](https://github.com/Elchin-Novruzov/VAR-sys-4-ip-cams)
contains the VAR app. Keep local settings and videos outside version control.
On macOS, install the tools with `brew install node pnpm ffmpeg`.

## Layout

```
app/            Next.js App Router: login, courts, replay, live, clips, share
  api/replay/   the replay buffer as HLS, straight from the recording files
  api/video/    live HLS proxied from the media server
  api/clips/    save / list / serve clips
components/     replay console, scrubber, zoom-pan, live grid, clip players
lib/            recordings index (replay HLS), replay player, media server
                client, courts config, clips, Mongo, helpers
config/         courts.json: which courts and camera paths exist
infra/          mediamtx.yml, docker-compose.yml, Caddyfile, env.example
scripts/        mediamtx (local server), sim (fake cameras), seed-user,
                checks/ (the replay browser audit, see its README)
```

## How replay works

MediaMTX keeps a rolling recording. The app indexes `RECORDINGS_DIR` and
serves each camera as HLS cut at keyframes. The live player reuses buffered
video for short rewinds. If an angle lacks the requested moment, the full
replay can seek across the retained recordings. All visible cameras share
one court clock. A missing recording can leave a gap in an individual angle.

Run `node --import tsx --test scripts/checks/transport-check.ts` for the
offline transport checks. See [the check guide](scripts/checks/README.md)
for browser tests and [the change log](COMMIT_LOG.md) for measured results.
