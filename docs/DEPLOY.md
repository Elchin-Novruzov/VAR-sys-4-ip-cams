# Deploy on a VPS

2026-12-13 · Implemented and documented by Codex · Project credit **Codex 6.3 Astra Ultra mode**

The base deployment provides the VAR website, MediaMTX and HTTPS.
Camera replay uses the local recording volume. The companion court
service supplies game pages, tracking jobs, player reports and 3D.

## Courtside requirements

- **Live video.** Preserve HLS query strings and streaming responses
  through the proxy. The supplied MediaMTX config advertises low-latency
  HLS with 200 ms parts. Eligible HTTP/2 and HTTP/3 clients can use them.
  Whole segments are expected on HTTP/1 and constrained connections.
- **Replay.** The web image includes ffmpeg for keyframe previews.
  `THUMBS=request` creates them on demand and `THUMBS=0` disables
  previews. Either setting leaves the underlying video available.
- **Court integration.** The bundled Caddy example routes to the VAR app.
  Integrated installations also route `/court/*` to the companion service
  through its authenticated gateway. Preserve that route when updating
  the host proxy. The 3D viewer needs `/court/static/sync3d.js`,
  `/court/static/court3d.js` and POST and GET on `/court/api/calls/3d`.
  The score chip on the live and replay pages needs GET and POST on
  `/court/api/score` and the live feed `/court/api/events` (a long-lived
  stream: no response buffering on that route).
  Allow a status GET to wait for a stage change. Older controllers can
  still answer short polls. See [HANDOVER.md](../HANDOVER.md) §§4 and 7.
- **Release check.** Sign in and open **Cameras**, pause a rewind and
  choose **Full replay** below the video. Check the timestamp after switching angles. Plain
  playback can read marks and previews without starting a 3D job.
  With court integration, select a recorded call and choose **3D**.
  Verify that the progress display gives way to the court model and
  **Go to contact** returns to the chosen instant. A working camera
  replay alone does not verify the companion service.

## Size

- The two-camera baseline is Ubuntu 24.04, 2 vCPU, 4 GB RAM and 40 GB
  disk. Size the recording volume for the actual camera count.
  Four hours at 4 Mbit/s takes about 7.2 GB per camera or 43.2 GB for
  six cameras, before filesystem overhead, previews and saved clips.
- A domain name with an A record pointing at the server (`var.yourclub.com`).
- Open inbound: 80, 443, 1935/tcp, 8890/udp. Nothing else.

## Steps

```bash
# on the server
curl -fsSL https://get.docker.com | sh
git clone https://github.com/Elchin-Novruzov/VAR-sys-4-ip-cams.git padel-var && cd padel-var   # the public snapshot is the var-replay folder itself
cp infra/env.example .env && nano .env                  # DOMAIN, PUBLISH_PASS, MONGODB_URI (same server as the labeling site, database var-replay), AUTH_SECRET, AUTH_URL
docker compose -f infra/docker-compose.yml --env-file .env up -d --build
docker compose -f infra/docker-compose.yml --env-file .env logs -f
```

Random secrets: `openssl rand -hex 32`.

Create the first login from any machine that has `MONGODB_URI` in
`.env.local`:

```bash
pnpm seed-user you@club.com "Your Name" a-strong-password admin
```

Then open `https://DOMAIN`, sign in, and follow `docs/CAMERA_SETUP.md`.

## Existing reverse proxy on the host

If the VPS already runs Caddy (or nginx) on ports 80/443 for other sites, do
not start the bundled `caddy` service. Start only the media server and the
site, with the site on the host loopback:

```bash
docker compose -f infra/docker-compose.yml -f infra/docker-compose.hostproxy.yml --env-file .env up -d --build mediamtx web
```

After an update that changed `infra/mediamtx.yml` (new camera paths, for
example), recreate the media server too -- `up -d` alone keeps it running
with the old file (a single-file bind mount into a prebuilt image; found
2026-10-26):

```bash
docker compose -f infra/docker-compose.yml -f infra/docker-compose.hostproxy.yml --env-file .env up -d --force-recreate mediamtx
```

Then give the host Caddy one site block (`/etc/caddy/Caddyfile`), and make
sure its global options do not say `auto_https off` — that disables
certificate management for every site; `auto_https disable_redirects` keeps
certificates and only drops the HTTP→HTTPS redirect, which is what an
HTTP-only site on the same box usually wanted:

```
https://DOMAIN {
	encode gzip
	reverse_proxy 127.0.0.1:3000
}
```

`caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy`, and
then at once `systemctl is-active caddy`. No `flush_interval -1` in that block
(it stood here until 1 January 2027): with it Caddy 2.6.2, Ubuntu's build,
dies in the next reload while somebody watches, and every site on the box is
gone until it is started again. The live pictures go through at once without it.
Ports 80 and 443 must reach the host for the certificate to be issued.

No domain yet? `A-B-C-D.sslip.io` resolves to the IP `A.B.C.D` and gets a
normal certificate — e.g. `72-62-236-90.sslip.io`. Put that in `DOMAIN` and
`AUTH_URL` and move to a real name later by changing those two values and
the Caddy block.

## Prove the internet path before the club visit

For an isolated test court, set `PUBLISH_PASS` in the simulator environment
and supply local videos. Keep these sample publishers off active courts.

```bash
SIM_RTMP_HOST=var.yourclub.com SIM_SOURCES="court1-north=/path/a.mp4;court1-south=/path/b.mp4" pnpm sim
```

**Control room** should show both simulated feeds, with replay available
once the recorder has written enough footage.

## Operations

These commands run **on the server** (`ssh root@72.62.236.90`, or the
hosting panel's browser terminal), whose shell accepts `&&`. Pasted into
Windows PowerShell on a PC they fail — and `git reset --hard` must never run
in the development workspace.

- Deploying = the `git fetch … up -d --build` line below. `reset --hard origin/main` rather than
  `git pull`: the public repo is a snapshot that has been re-exported with a
  new history before, and `pull` then refuses unrelated histories. It only
  touches tracked files; `.env` is untracked and stays.
- Replay reads the recording files itself: the `web` container mounts the
  `recordings` volume read-only at `/recordings` (`RECORDINGS_DIR`).
  After a deploy, `https://DOMAIN/api/health` must show
  `"recordings": {"cameras": {"court1-north": <files>, ...}}`; `null` means
  the web container cannot see the volume.
- Retention is `recordDeleteAfter` in `infra/mediamtx.yml`; keep
  `retentionHours` in `config/courts.json` equal to it.
- Every compose command on the host-proxy VPS needs **both** files — the
  hostproxy file is an overlay and alone it fails with "service web has
  neither an image nor a build context":

  ```bash
  cd /root/padel-var
  docker compose -f infra/docker-compose.yml -f infra/docker-compose.hostproxy.yml --env-file .env ps
  docker compose -f infra/docker-compose.yml -f infra/docker-compose.hostproxy.yml --env-file .env logs --tail 50 mediamtx
  git fetch origin && git reset --hard origin/main && docker compose -f infra/docker-compose.yml -f infra/docker-compose.hostproxy.yml --env-file .env up -d --build mediamtx web   # deploy a new version
  ```

- Add a court or camera: edit `config/courts.json` and add the paths under
  `paths:` in `infra/mediamtx.yml`, then the `up -d --build` line above.
- Logs: the `logs` line above shows publishers connecting and
  disconnecting (`is publishing to path 'court1-north'`).
- Backups: saved clips live in the `clips` volume; the recordings volume is
  a rolling buffer and needs none.
- Never expose ports 8888, 9996 or 9997; the site proxies them with
  authentication.

## Replay shows nothing

`/api/health` → `recordings.cameras` lists the files the site sees per
camera. MediaMTX deletes a camera's folder when its newest file is older than
the retention window. With four-hour retention, `{}` can mean no camera
has streamed in the last four hours. Check **Control room** and the
[relay guide](../infra/club-relay/README.md). If cameras are streaming and
`{}` stays for more than a minute, the `web` container does not see
MediaMTX's volume:

```bash
docker inspect infra-web-1 --format '{{json .Mounts}}'      # the compose recordings volume at /recordings
docker compose -f infra/docker-compose.yml -f infra/docker-compose.hostproxy.yml --env-file .env exec web ls -la /recordings
```

(`exec mediamtx ls` does not work: the MediaMTX image has no shell.) More
symptoms: HANDOVER.md §8.
