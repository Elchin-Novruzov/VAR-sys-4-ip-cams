# How the big on-demand platforms make START and SEEK feel instant

Research notes, 2026-12-12. Topic: YouTube, Netflix, Vimeo, Twitch VODs, Disney / Prime where documented.
Scope: segment + keyframe durations, first segment and start-low ABR, preloading / prefetch, seek and scrub UX
(storyboards, trick play, I-frame playlists, BIF, keyframe snapping, low-res preview frames), buffer strategy,
transport (HTTP/2, HTTP/3, CDN, TCP), published targets, YouTube's in-page rewind.

Source labels:
- **[primary]** = the company's own docs, specs, standards, engineering posts, or player source code.
- **[3rd-party]** = reverse-engineering, academic measurement, or someone else's summary. Each one is flagged.
- **[not fetched]** = the page answered 403 to the fetch tool. The claim comes from a search-engine summary of
  that page and was not read verbatim.

---------------------------------------------------------------------------------------------------------

## 0. The answer in five lines

1. Nobody makes you wait for full-quality video before you see *something*. YouTube shows storyboard
   thumbnails. Apple requires I-frame playlists for scrubbing. Roku, Disney and WarnerMedia use JPEG tile
   playlists, and Twitch uses seek-preview sprites. The picture follows your finger from data that is
   tiny or already loaded.
2. Nobody sends a full-rate stream to a small player. They start low and switch up, and they size the
   stream to the player. Apple's default variant is 2000 kbit/s on Wi-Fi and 730 kbit/s on cellular.
   Netflix starts at the lowest rate. hls.js and Shaka assume 500 kbit/s before they have measured
   anything. YouTube's own help page says higher quality "may take longer to start".
3. Rewinding a few seconds is a seek inside data the player already holds (the MSE back buffer). It is
   not a new page or a new player.
4. Likely next moments are fetched before the click: Netflix predictive caching and preview
   pre-buffering, YouTube inline playback, Instagram adjacent preload, Shaka `preload()`. Bytes sit as
   close to the viewer as possible (Netflix's appliances inside ISP networks, all-flash), over QUIC and
   BBR.
5. Nothing is encoded on the click path. Encoding happens once at ingest. A "clip" is a manifest over
   existing segments, as in Cloudflare's instant clips.

Our system already does better than all of them on segment granularity: 1 s and 2 s GOP segments,
against 2–6 s elsewhere. It already matches them on buffer budgets. It differs on points 1–5, and those
differences are what the owner feels.

---------------------------------------------------------------------------------------------------------

## 1. Segment and keyframe durations

| Who | Segment | Keyframe | Source |
|---|---|---|---|
| Apple HLS authoring spec (all Apple players) | target **6 s** (7.5, 7.6); a segment MUST NOT exceed the target by >0.5 s (7.7); segments MUST start with an IDR (7.4) | IDR **every 2 s** (1.13) | [primary] https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices |
| Apple LL-HLS | recommended part target **1 s** (14.2c); PART-HOLD-BACK ≥ 3× part target (14.3) | – | same |
| YouTube Live ingest | DASH ingest: media segments of about **1–5 s** (from a search summary of the DASH guide, not read verbatim) | **2 s recommended, do not exceed 4 s**; CBR | [primary] https://support.google.com/youtube/answer/2853702 , https://developers.google.com/youtube/v3/live/guides/encoding-with-dash |
| YouTube VOD delivery | **no fixed chunks**: "can request arbitrary byte ranges", "variable chunk lengths", redownloads of chunks fetched at low quality | not published | [3rd-party, measurement] Licciardello et al., PAM 2020, https://arxiv.org/abs/2001.02951 |
| YouTube web, 2025–26 | moving to **SABR** (server-side ABR over its "UMP" format). The server picks what to send; the client reports buffered ranges and the playhead. yt-dlp: "YouTube is forcing SABR streaming for this client" | – | [3rd-party] yt-dlp source `yt_dlp/extractor/youtube/_video.py`; https://priveetee.github.io/Docs-PipePipe/developer-guide/sabr-protocol.html |
| Netflix VOD (2013–14 experiments) | **4 s chunks**; 240 s playback buffer in the browser client | – | [primary, Netflix + Stanford] Huang et al., SIGCOMM 2014, https://arxiv.org/abs/1401.2209 |
| Netflix Live (2023–25) | **2 s segments** "to balance compression efficiency, infrastructure load, and latency". The manifest has "a segment template that is used by devices to map a wall-clock time to URLs on the CDN" | – | [primary, via a verbatim mirror] https://noise.getoto.net/2025/07/15/behind-the-streams-live-at-netflix-part-1/ (original: netflixtechblog.com "Behind the Streams: Live at Netflix. Part 1") |
| ZDF, SRF (EU broadcasters) | 10 s chunks | – | [3rd-party] PAM 2020 |
| Twitch VOD | not verified. Twitch is the slowest starter in PAM 2020 ("downloads nearly **20 seconds** of buffer before start") | – | [3rd-party] PAM 2020 |

**Our system:** detector copies use 1 s segments with a 1 s GOP. Club cameras use 2 s segments (the NVR keys
every 2 s). One GOP per segment. That is already **finer than every platform above**, so seek granularity is
not our problem. What we pay per jump is **bytes per GOP**: about 0.5 MB per camera, about 5 MB on six
cameras with lookahead.

---------------------------------------------------------------------------------------------------------

## 2. The first segment: start low, then switch up

- **Apple** [primary, same spec]
  - 1.32: "The default video variants SHOULD be the 2000 kbit/s (average bit rate) variant". The default is
    the *first variant listed*.
  - iOS 1.32a/b: 2000 kbit/s on Wi-Fi, **730 kbit/s on cellular**.
  - iOS 9.21: a cellular multivariant playlist MUST contain a variant of ≤ 192 kbit/s peak.
  - Example ladder (1.25), 16:9, H.264, kbit/s: 416×234 at 145; 640×360 at 365; 768×432 at 730 and 1100;
    960×540 at 2000; 1280×720 at 3000 and 4500; 1920×1080 at 6000 and 7800.
  - VOD peak SHOULD be ≤ **200 % of average** (1.30), which allows capped VBR. Live peak MUST be < 125 % of
    BANDWIDTH (1.29).
- **Netflix BBA** [primary, SIGCOMM 2014, https://arxiv.org/abs/1401.2209]
  - BBA-0/1 start at the **lowest rate, Rmin**, "the only safe rate given the buffer occupancy".
  - BBA-2 steps up like TCP slow start: the first chunk must download **8× faster than real time**. The
    factor falls linearly to 2× as the cushion fills.
  - The reservoir is 8–140 s. In the first 60 s, BBA-1 averaged 700 kb/s less than the control.
  - Rebuffers fell 10–20 % (BBA-2) and 20–28 % (BBA-1, peak hours).
  - A seek empties the buffer, so a buffer-based ABR restarts low after a seek.
- **YouTube** [primary, https://support.google.com/youtube/answer/91449]
  - Auto quality depends on "the speed of your internet connection" and screen/player size ("Higher-quality
    videos generally play better on larger screens").
  - "Higher picture quality: Uses more data so videos may take longer to start". "Data saver: … videos may
    start faster."
  - With the Media Capabilities API, YouTube stopped choosing resolutions the device cannot decode
    smoothly: mean time between rebuffers **+7.1 %**, average resolution −0.4 % [primary,
    https://web.dev/case-studies/youtube-media-capabilities].
- **Player defaults**
  - hls.js: `abrEwmaDefaultEstimate` **500 000 bit/s** before any sample. `startLevel` defaults to *the first
    level in the manifest*. `testBandwidth` only matters with `startLevel = -1`. `capLevelToPlayerSize`
    caps the level to the element size. [primary, https://github.com/video-dev/hls.js/blob/v1.7.4/docs/API.md]
  - Shaka: `abr.defaultBandwidthEstimate` 500 000 in the config tutorial's dump [primary,
    https://github.com/shaka-project/shaka-player/blob/main/docs/tutorials/config.md].
- **Measured across 10 platforms** [3rd-party, PAM 2020]: "most platforms' ABR simply waits for **one chunk**
  download to finish before beginning playback". Bitrate switching is heaviest during startup. YouTube
  offers 6.5 resolutions per video on average, TubiTV 3, Vimeo 4.2, Twitch 5.9.
- **Vimeo** [3rd-party, search summary of Vimeo Engineering's "Mimir" post, not fetched]: its ABR
  simulator gives a reward to higher quality in the first few segments, so some platforms buy a better
  first impression when bandwidth is known.

**Our system:** one level per camera and full rate in every tile: 4 detector streams at about 4 Mbit/s
1280×800/60 plus 2 club streams at 2.1 Mbit/s 2560×1440 H.265. Every platform above would show six small
tiles from a ~0.4–1 Mbit/s rung. That rung is 5–10× fewer bytes per jump.

---------------------------------------------------------------------------------------------------------

## 3. Preloading and prefetch

**Netflix**
- *Predictive caching*: models predict what the member will play next and cache part of it on the device
  before Play, "meaning the video starts sooner and/or plays at a higher quality". The objective is to
  maximise the chance of caching what is actually played, within cache and bandwidth limits.
  [3rd-party summary of Netflix TechBlog "Using Machine Learning to Improve Streaming Quality at Netflix"
  (C. Ekanadham, 2018): https://bizety.com/?p=5745 ; original [not fetched]
  https://netflixtechblog.com/using-machine-learning-to-improve-streaming-quality-at-netflix-9651263ef09f]
- Previews on web: the player instance is created during the UI animation of a focused title, and "while
  the **400 ms** animation is taking place, we are already pre-buffering the preview video". [not fetched]
  https://netflixtechblog.com/delivering-meaning-with-previews-on-web-3cedc0341b9e
- HTML5 player: when the title is known, playback starts before title metadata loads. Deferring that
  metadata made playback start **500–1200 ms sooner** in real use. [not fetched]
  https://netflixtechblog.com/html5-video-playback-ui-62cfdd9b5d19
- Modernized web player: video creation and buffering run alongside UI rendering. [not fetched]
  https://netflixtechblog.com/modernizing-the-web-playback-ui-1ad2f184a5a0
- Open Connect fills caches proactively in off-peak windows: "Because we can predict with high accuracy what
  our members will watch and what time of day they will watch it…" [primary,
  https://openconnect.netflix.com/Open-Connect-Overview.pdf]

**YouTube**
- Inline player: videos play muted as you browse Home and search. On desktop, "Inline playback" controls
  the hover previews. [primary, https://support.google.com/youtube/answer/7640367]

**Meta (Facebook, Instagram)**
- Both moved from "warmup (readying players) + prefetch (disk cache)" to Media3 `PreloadManager`. Warmup
  needed several player instances, "consumed significant memory and limited preloading to only a few
  videos".
- Facebook preloads the current video so it starts the moment scrolling pauses. Instagram Reels keeps the
  next reels ready in memory.
- **"If a device is under heavy load, preloading is paused to prioritize UI responsiveness."**
- Results are qualitative: faster starts, fewer stalls, more watch time. [primary, Android Developers
  Blog, 2026-03: https://android-developers.googleblog.com/2026/03/instagram-and-facebook-deliver-instant.html]

**Players**
- Shaka `player.preload(uri)`: "loads the manifest and first segments of the asset. It will not load the
  whole asset ahead of time." [primary,
  https://github.com/shaka-project/shaka-player/blob/main/docs/tutorials/preload.md]

**Web**
- web.dev "Fast playback with audio and video preload" (F. Beaufort) [primary, Google,
  https://web.dev/articles/fast-playback-with-preload]
  - Fetch the first segment ahead, e.g. a `Range: bytes=0-567139` request.
  - `<link rel=preload as=fetch>`: "If video is preloaded already, fetch will return immediately a response
    from the browser cache (memory cache)". Recommended only for small files, under 5 MB.
  - Keep "all first segments of videos" in a service-worker cache.
  - Respect battery level, `Save-Data` and cellular. MSE ignores the `preload` attribute.

**Amazon Fire TV guidance**
- "Pre-fetch licences before the viewer presses play". "Anything that does not have to happen before the
  first frame should not block it." Manifests are cached at the CDN edge. [primary, Amazon Developer blog,
  2026-07-22, https://developer.amazon.com/apps-and-games/blogs/2026/07/blueprint-series-pt6-streaming-experience]

**Our system**
- The live page prefetches only the replay page's *loading screen*, 3 s after the first live picture
  (`REPLAY_PREFETCH_MS`, `components/live-grid.tsx`). The "Instant replay 10/30/60 s" buttons are plain
  `Link`s with `prefetch={false}` to `/courts/<slug>?back=N`.
- Nothing about the moments people actually jump to is fetched ahead: line calls, −10 s, saved incidents.
- Replay segments are already served immutable (`Cache-Control: private, max-age=86400, immutable`,
  `lib/http.ts` `immutableBytes`), so a plain `fetch()` of a segment URL warms the HTTP cache for hls.js.

---------------------------------------------------------------------------------------------------------

## 4. Seek and scrub UX: storyboards, trick play, previews

### 4.1 YouTube storyboards
The format is reverse-engineered, but three independent open-source clients agree on it [3rd-party]:
- yt-dlp `_extract_storyboard`
- NewPipe `YoutubeStreamExtractor.getFrames()`
- Invidious `src/invidious/videos/storyboard.cr`

The player response carries `storyboards.playerStoryboardSpecRenderer.spec`. It is a URL template
`https://i.ytimg.com/sb/<id>/storyboard3_L$L/$N.jpg?sqp=…` followed by one `|`-separated block per level:
`width#height#count#columns#rows#interval_ms#name#sigh`. Invidious documents this example:

```
| 48 # 27 # 100 # 10 # 10 #     0 # default # rs$…   (L0: 100 thumbs over the whole video, ONE 10x10 sheet)
| 80 # 45 #  95 # 10 # 10 # 10000 # M$M     # rs$…   (L1: one thumb every 10 s here, 10x10 sheets = 800x450 px)
|160 # 90 #  95 #  5 #  5 # 10000 # M$M     # rs$…   (L2: same cadence, 5x5 sheets = 800x450 px)
```

- Long videos raise the interval. Some videos add a 320×180 level in 3×3 sheets.
- One sheet request brings 25–100 previews. L0 is a single image covering the whole video.
- Live streams have their own `playerLiveStoryboardSpecRenderer`. Invidious hard-codes **106×60, 3×3,
  every 5000 ms** for it [3rd-party]. YouTube keeps making thumbnails *while live*, so the DVR scrub bar
  shows previews.
- "Precise seeking": drag up while seeking for "a row of thumbnails below the progress bar" [primary,
  https://support.google.com/youtube/answer/12825599].
- Keyboard: J/L = ±10 s, ←/→ = ±5 s, `,` and `.` = one frame while paused, 1–9 = jump to 10–90 % [primary,
  https://support.google.com/youtube/answer/7631406].

### 4.2 Twitch seek previews
A VOD's GraphQL `seekPreviewsURL` points to a JSON array of sprite sets at several widths: `count`, `width`,
`height`, `rows`, `cols`, `images[]` [3rd-party, yt-dlp `extractor/twitch.py`].

### 4.3 Apple I-frame playlists
[primary, HLS authoring spec]
- 6.1: "I-frame playlists (`EXT-X-I-FRAME-STREAM-INF`) MUST be provided to support scrubbing and scanning
  UI."
- 6.2: "You SHOULD have **one frame per second dense** I-frame renditions." 6.3: the normal content's
  I-frames MAY be used, "but trick play performance is improved with a higher density".
- 6.5: I-frame bit rate = normal bit rate × I-frame fps ÷ 8.
- 6.7, average kbit/s at 1 fps: 640×360 = 45, 960×540 = 250, 1280×720 = 375. That is ~6 KB per 360p
  I-frame and ~47 KB per 720p I-frame.
- Appendix: "During trick play, the player tries to deliver **eight frames per second**."
- **I-frame image sequences** (6.17 and appendix): fMP4 with the `mjpg` codec, "**400 pixels wide**", "One
  key-frame every 1 to 2 seconds". Players should prefer video I-frames over image sequences.
- visionOS 6.19: scrub thumbnails are **160 px high**.

### 4.4 Image Media Playlists for HLS
v0.4, 2019. Authors from **Disney Streaming Services, Roku and WarnerMedia** [primary,
https://github.com/image-media-playlist/spec ; PDF read]. Tags:
- `EXT-X-IMAGE-STREAM-INF` (CODECS="jpeg", RESOLUTION = one tile)
- `EXT-X-IMAGES-ONLY`
- `EXT-X-TILES:RESOLUTION=640x360,LAYOUT=5x2,DURATION=6.006`: one JPEG holds 10 tiles = 60 s. Another
  sample uses 4×3 tiles of 2.002 s = 24 s per JPEG.

The sample master playlist has SD 240×135 and HD 640×360 thumbnail playlists. Live image playlists carry
PROGRAM-DATE-TIME and EXT-X-GAP. AWS MediaPackage passes them through, and in DASH it becomes an
`AdaptationSet contentType="image"` with `EssentialProperty schemeIdUri="http://dashif.org/guidelines/thumbnail_tile"`
[primary, https://docs.aws.amazon.com/mediapackage/latest/userguide/using-image-media-playlists.html].

### 4.5 Roku BIF, and the move to standards
Roku: "The standard HLS and DASH is now the recommended way to support trick play thumbnails". BIF (an
archive of JPEGs) is the *former* format. Its sample UI shows "a group of five Posters that represent
**5-second intervals**". [primary, https://github.com/rokudev/trickplay-samples]

### 4.6 DASH trick mode
A separate AdaptationSet with `EssentialProperty schemeIdUri="http://dashif.org/guidelines/trickmode"`,
whose value is the main video AdaptationSet's @id. Unified Streaming's packager tiles thumbnails by default
"every 5 seconds … 3 by 4 grid". [primary, https://docs.unified-streaming.com/documentation/package/trickplay.html]

### 4.7 Snap vs accurate seek
- Apple AVPlayer: "The player seeks within the range [time-beforeTolerance, time+afterTolerance], and may
  differ from the specified time for efficiency … **Sample accurate seeking may incur additional decoding
  delay** which can impact seeking performance." [primary,
  https://developer.apple.com/documentation/avfoundation/avplayer/seek(to:tolerancebefore:toleranceafter:)]
- `HTMLMediaElement.fastSeek()` seeks "quickly … with precision tradeoff". It is supported in Safari 8+
  (including iPadOS) and Firefox 31+, **not Chrome or Edge** [primary, MDN + browser-compat-data].
- The usual pattern: snap or show keyframe previews while dragging, then seek accurately on release.

### 4.8 The low-res picture holds the screen while the real frame loads
- hls.js `createIFramePlayer()` keeps "the last rendered frame … displayed until the next requested one is
  ready".
- hls.js `createImageIFramePlayer()` "load[s] JPEG keyframes from fMP4 I-Frame segments **without requiring
  MSE or a `<video>` element** … useful for thumbnail previews or trick-play, especially on devices limited
  to a single video decoder", rendering into an `<img>` via `attachImage()` [primary, hls.js v1.7.4 API.md].
- **Checked in our node_modules (hls.js 1.7.1):** both exist in `hls.d.ts`. In the **light build**
  (`dist/hls.light.mjs`, around lines 25906–25919, the one the site ships), `createIFramePlayer()` and
  `createImageIFramePlayer()` are stubs that `return null`. Using them means the full build, about +65 KB
  gzip (181 vs 116 KB). Plain JPEG sprites need no hls.js at all.

**Our system:** there are no thumbnails, storyboards or I-frame previews at all. On a drag or a jump, each
tile keeps the old picture until its full-quality GOP has arrived and decoded. That takes ~0.25 s on a LAN
and ~1.5 s on 20 Mbit/s, which is exactly what the owner calls "unbearably slow".

---------------------------------------------------------------------------------------------------------

## 5. Buffer strategy around the playhead and after a seek

- When to start playing:
  - Media3 (Android's reference player; current `release` branch): `DEFAULT_BUFFER_FOR_PLAYBACK_MS = 1000`,
    "for playback to start or resume following a user action such as a seek". After a rebuffer, 2000 ms.
    Min/max buffer 50 s. **Back buffer 0** (Android rewinds re-fetch by default). [primary,
    https://github.com/androidx/media/blob/release/libraries/exoplayer/src/main/java/androidx/media3/exoplayer/DefaultLoadControl.java]
  - Shaka: `bufferingGoal` 10 s, `rebufferingGoal` 0 (current default), `bufferBehind` 30 s. "The default
    values are very conservative." [primary, Shaka tutorials]
  - hls.js: `maxBufferLength` 30 s, `maxMaxBufferLength` 600 s, `maxBufferSize` 60 MB, `backBufferLength`
    **Infinity**, which leaves eviction to the browser. `frontBufferFlushThreshold` Infinity, so
    non-contiguous forward ranges are kept. [primary, hls.js API.md]
- Measured buffer targets [3rd-party, PAM 2020]: YouTube settles towards **~80 s** of buffer. Fandom
  settles around 20 s. YouTube uses < 60 % of the available bandwidth, a conscious cost choice according
  to the authors.
- Browser quotas [primary, https://developer.chrome.com/blog/quotaexceedederror]: Chrome 150 MB video /
  12 MB audio, Chromecast 30/2, Firefox 100/15, **Safari 290/14**. Safari frees frames "between 0 and 30
  seconds before the current time" first, then from the end back to 30 s after currentTime.
- iPad / ManagedMediaSource [primary, MDN]: "may evict content at any time for reasons such as memory or
  hardware limitations" and fires `bufferedchange`. In WebKit's design, `startstreaming` fires below
  ~10 s buffered ahead and `endstreaming` at ~30 s. A WebKit bug says MMS content should be evicted under
  memory pressure, including from **paused** elements.
- Amazon: "Three one-second stalls feel worse than a single three-second stall". "ABR favours a consistent
  picture over peak resolution." [primary, Fire TV blog]

**Our system** (`lib/replay-player.ts`):
- Lookahead: AHEAD 0.5 s on a jump, 1 s paused, 4 s for followers, 10 s for the leader.
- Back buffer: BEHIND 30 s leader / 20 s followers.
- Live tiles: back buffer 10 s (`BACK_BUFFER_S`).

These sit squarely inside industry practice. The remaining gains are **not** in buffer tuning. They are in
bytes per GOP (§2), previews (§4) and where the bytes come from (§7).

---------------------------------------------------------------------------------------------------------

## 6. YouTube's in-page rewind, and how it reuses what is buffered

- An MSE player keeps played media in the SourceBuffer until its own policy or the browser removes it.
  hls.js keeps everything by default (`backBufferLength: Infinity`); Shaka keeps 30 s. A J (−10 s) or a
  ←/→ (±5 s) lands inside `video.buffered`, so no request is made. The only cost is decoding from the
  previous keyframe: ~2 s GOPs on YouTube Live per its ingest guidance, 1–2 s for us.
- YouTube Live uses the **same player** for live and DVR. The scrub bar has live storyboards (§4.1), and
  rewinding is a seek, not a navigation.
- Media3's default back buffer is 0, so an Android app built on defaults *does* re-fetch on rewind. This
  is a deliberate memory trade-off.

**Our system:** the live page's "Instant replay" navigates to `/courts/<slug>?back=N`. That loads a new
route and creates six new hls.js players: playlist, init, and segment round trips on every camera. The
10 s of live video each tile already holds is thrown away.
`components/live-grid.tsx`: `BACK_BUFFER_S = 10`, Link with `prefetch={false}`.

---------------------------------------------------------------------------------------------------------

## 7. Transport: CDN and edge, HTTP/2, HTTP/3, TCP

### 7.1 Put the bytes next to the viewer
- Netflix Open Connect: "localizing Netflix traffic as close as possible to our members, limiting the network
  and geographical distances that our video bits must travel".
- OCAs are installed at IXPs and *inside* ISP networks. They are filled nightly with predicted content
  [primary, Open Connect Overview PDF].
- Current appliances are all-NAND ("Kioxia or Micron" SSDs), "Enough low cost NAND to reach 10GB/s of
  throughput", ~200 Gbps per storage appliance [primary, https://openconnect.netflix.com/en/appliances/].
  Even the *catalog* boxes are flash now.

### 7.2 QUIC / HTTP/3
- Google SIGCOMM 2017: QUIC cut YouTube rebuffer rates by **18.0 % (desktop) and 15.3 % (mobile)** and
  Google Search latency by 8.0 % (desktop) [primary,
  https://research.google/pubs/the-quic-transport-protocol-design-and-internet-scale-deployment/].
- Why it matters here: HTTP/2 multiplexes all streams over ONE TCP connection, so one lost packet stalls
  every stream on it. QUIC streams are independent. Six cameras over one HTTP/2 connection on club Wi-Fi
  is the case where this bites.
- Caddy serves `h1 h2 h3` **by default**. HTTP/3 "opens a UDP socket to serve QUIC connections", so UDP
  443 must be reachable [primary, https://caddyserver.com/docs/caddyfile/options].
- Safari 16+ has HTTP/3 enabled for all users since Sept 2024 [3rd-party, caniuse note].

### 7.3 BBR
- On YouTube, BBR reduced median RTT by **53 %** globally and by **> 80 %** in the developing world, with
  "significant improvement in all of YouTube's quality-of-experience metrics" [primary ACM Queue 2016, via
  the verbatim summary https://blog.acolyer.org/2017/03/31/bbr-congestion-based-congestion-control/].

### 7.4 Slow-start after idle
- Linux `net.ipv4.tcp_slow_start_after_idle` defaults to **1**: "time out the congestion window after an
  idle period" (RFC 2861) [primary, https://docs.kernel.org/networking/ip-sysctl.html].
- High Performance Browser Networking: "it is generally recommended to disable SSR on the server to help
  improve performance of long-lived HTTP connections". Its checklist: IW10 (RFC 6928), "Disable slow-start
  after idle", "Position servers closer to the user" [https://hpbn.co/building-blocks-of-tcp/].
- How this hits a VAR user: they pause, look for 2–30 s, then jump. Every jump after an idle pause starts
  again from ~10 segments (~14.6 KB). Slow start then needs about 6 RTTs to move 0.9 MB and 8 RTTs to move
  3.7 MB. At 60–90 ms RTT that is 0.4–0.7 s of ramp-up on every jump, unless the line itself is the
  bottleneck.

**Our system:** all replay and live bytes come from one VPS (host Caddy → Next.js) far from the club. A
tablet at the club pulls every byte over the club's internet line, and the same bytes already went *up*
that line from the club box and the court PC. It is one HTTP/2 connection per tablet, and the TCP settings
are likely Linux defaults (not checked on the server: no access, research only).

---------------------------------------------------------------------------------------------------------

## 8. Published targets

- Fire TV requirement: **time to first frame under 2 s on a cold start**, enforced. "The target tightens as
  hardware evolves." [primary, Amazon Developer blog 2026-07]
- Akamai and UMass (Krishnan & Sitaraman, IMC 2012, Akamai data): viewers start abandoning when startup
  exceeds **2 s**, and each extra second adds about **5.8 %** abandonment. Viewers are less patient on short
  clips. [3rd-party academic with Akamai data,
  https://groups.cs.umass.edu/ramesh/wp-content/uploads/sites/3/2019/12/Video-stream-quality-impacts-viewer-behavior-inferring-causality-using-quasi-experimental-designs.pdf]
- Nielsen (Miller 1968; Card et al. 1991) [https://www.nngroup.com/articles/response-times-3-important-limits/]:
  - **0.1 s** feels instantaneous.
  - **1 s** keeps the flow of thought. Beyond about 1 s, users start to lose the feeling of directly
    manipulating the data (paraphrase of the article).
  - 10 s is the limit of attention.
- No platform publishes a seek-latency target. In practice, scrubbing feedback has to meet the 0.1 s limit,
  which is why everyone uses local or preloaded images for it. Accurate frames after release need to
  arrive within ~1 s.

---------------------------------------------------------------------------------------------------------

## 9. No encoding on the click path

- YouTube, Netflix, Apple and Roku all encode at ingest, then package and cache. The click only moves
  bytes.
- Cloudflare Stream "instant clips" are "generated dynamically from the recording of a live stream". They
  are a manifest with `time` and `duration` (≤ 60 s) over existing segments, with no new storage, and are
  also offered as MP4 [primary, https://developers.cloudflare.com/stream/stream-live/live-instant-clipping/].

**Our system:** the court website's one-tap replay renders a new MP4 when the button is tapped. It reads
~75 MB of MJPEG, draws the ball and the call, and encodes with libx264. That takes ~1.5 s with the data in
memory and ~3–5 s from the hard disk. "Moments" render a 15 s grid of every camera the same way.

---------------------------------------------------------------------------------------------------------

## 10. What this means for our system

Our measured baseline:
- LAN: open 0.7–0.9 s, paused jump 0.25 s.
- 20 Mbit/s: open ~2.3 s (7.5 MB), jump ~1.5 s (5 MB).
- Six full-rate cameras need 21–25 Mbit/s, so a 10 Mbit/s line stalls.
- One GOP costs 0.5 MB per camera: detector 1 s × 4 Mbit/s, club 2 s × 2.1 Mbit/s.

The changes below are ordered by **what the owner will feel**. "Effort" is a rough size.

### A. Storyboards: a picture under the finger at once, and during every jump (medium)

What to build:
- **Server** (VPS, next to `lib/recordings.ts`): for each camera, decode only the keyframe of each segment
  (`ffmpeg -skip_frame nokey`). The keyframe is the first sample of every segment, so this is 1/s on the
  detectors and 1 per 2 s on the club cameras.
- Write two sizes:
  - **~160 px wide** for the scrub-bar bubble, in YouTube L2 style.
  - **~400 px wide** for in-tile previews, Apple's mjpg I-frame size.
- Pack them in **per-minute sprite sheets**: 60 tiles, e.g. 10×6. Estimated ~40–70 KB per sheet at 160 px
  and ~15–25 KB per single 400 px JPEG.
- Serve them immutable, with a small JSON index per camera and minute in the Twitch `seekPreviews` /
  YouTube spec style: width, height, cols, rows, interval, count, and the court-clock time of each tile,
  shifted by the camera offset like everything else.
- **Client:**
  - `components/scrubber.tsx` shows the thumbnail under the finger (YouTube hover preview / precise
    seeking).
  - While dragging, and from the moment a jump is committed, every tile shows its 400 px keyframe JPEG
    scaled into the tile.
  - The JPEG is removed on that tile's first real frame at the target (`seeked` + `requestVideoFrameCallback`,
    which `CameraPlayer` already tracks).
  - Load the sheet for the minute under the finger on demand, focused camera first. YouTube also loads
    storyboard sheets lazily.
- hls.js's own `createImageIFramePlayer` (mjpg I-frame variants) does the same in standard HLS, but the
  light build stubs it to `null`. Hand-made sprites avoid the full build.

Why: §4. YouTube, Apple, Roku, Disney and Twitch all do this, and it is the main reason their scrubbing
"feels instant" on any network.

Effect:
- The picture follows the finger **within ~0.1 s** on any line, often with 0 bytes when the sheet is
  already in the cache.
- After a jump, all six tiles show the right second at once. The sharp frame replaces it ~0.25 s later on
  a LAN, or ~0.4–1.5 s later on 20 Mbit/s.
- The wait becomes "blurry then sharp" instead of "frozen then jump" (YouTube's "start low, switch up",
  applied to frames).

Cost: CPU to decode ~5 keyframes/s on the shared VPS (4 × 1280×800 H.264 + 1 × 2560×1440 HEVC per second).
This needs a measurement first. Disk: ~5 MB per camera-hour at 160 px.

### B. A small rendition for grid tiles: cap to player size, start low, switch up (medium–large)

What to build:
- **Detectors:** a second NVENC output on the court PC. Suggested 640×400, 30 fps, ~0.5–0.8 Mbit/s, same
  1 s GOP, same timestamps. Scale on the GPU (`scale_cuda`) so the CPU stays under the 60 % rule. Check the
  driver's limit on concurrent NVENC sessions first: GeForce cards cap it, and four cameras × two outputs
  is eight sessions. If the limit is too low, encode the small copy for the grid on the VPS or on one
  machine per side.
- **Club cameras:** relay the camera or NVR **sub-stream** as a second path. The camera already encodes it,
  so it costs no CPU; check its resolution and bitrate in the Dahua configuration.
- Record both in MediaMTX. Serve a **multivariant playlist** per camera (low + full) with aligned segments.
- Grid tiles play the low level. The camera in focus or full screen, and the paused frame being examined,
  switch to full.
  - hls.js `currentLevel` set = immediate switch: it aborts, flushes and refetches at the current
    position.
  - Or a second `<video>` that crossfades in when its frame is ready.
  - Keep the low picture on screen until the full one is decoded; never black.
- Alternative with no encoding change: `capLevelToPlayerSize`, once two levels exist.

Why: §2. Apple's ladder puts 640×360 at 365 kbit/s and 1280×720 at 3000–4500. YouTube Auto weighs player
size, and Netflix starts at the lowest rate. Our six tiles are a few hundred pixels wide each, yet we send
1280×800/60 at 4 Mbit/s and 1440p HEVC into them.

Effect (estimates):
- One jump on six cameras: ~5 MB → **~0.5–0.8 MB**.
- 20 Mbit/s: jump ~1.5 s → **~0.4 s**, opening ~2.3 s → **~0.8–1 s**.
- 10 Mbit/s: jumps under ~0.7 s, and six tiles **play** at ~3.5–5 Mbit/s instead of 21–25, so the 10 Mbit/s
  stalls go away.
- The full-quality camera you focus on is the same sharpness as today.

### C. "Instant replay" as an in-place rewind (medium)

What to build:
- Best: make the live view the replay console at its live edge, YouTube Live's DVR model. The console
  already has a live mode 6 s behind the newest segment. −10 / −30 / −60 then becomes `seek()` inside the
  data the tiles already hold.
- With B in place, keep **60 s** of back buffer per tile (6 × 60 s × ~0.1 MB/s ≈ 36 MB). Today 20–30 s is
  the safe limit at full rate (~180 MB earlier on an iPad).
- If the pages stay separate:
  - raise the live tiles' `BACK_BUFFER_S` (10 s today) to at least the replay distance;
  - start the replay players' playlist, init and target-segment fetches on **pointerdown** of the button,
    before navigation (Netflix pre-buffers during a 400 ms animation);
  - defer everything that is not video until the first frame (Netflix gained 500–1200 ms by deferring
    metadata).

Why: §6. YouTube's J / ←, and every DVR, never reload the player to rewind.

Effect: instant replay goes from page load + six cold players (~1–2.5 s, plus network) to **~0.1–0.3 s**
(decode from the nearest keyframe), with 0 bytes. The trade-off: live sits ~6 s behind instead of ~4 s
unless the edge is tightened. Re-run the six-camera sync checks.

### D. Prefetch the likely next moments in idle gaps (small–medium)

What to build:
- The moments are already known: every new **line call** (the court PC's call times and overlay feed),
  the last 10–30 s, and saved incidents.
- When the console is paused or idle and no camera is waiting for a segment, `fetch()` the segment holding
  each new call (and the next one) for each shown camera, low rendition first if B exists. The URLs are
  immutable, so they land in the HTTP cache; `CameraPlayer` can map a wall time to `frag.url` from the
  playlist it already holds.
- Cap the budget, e.g. the last 5 calls. Stop the moment a jump or play needs the line; this keeps the
  "every byte ahead competes" rule (Meta pauses preloading under load).

Why: §3. Netflix predictive caching, Instagram adjacent preload, Shaka `preload()`, Media3 `PreloadManager`.

Effect: tapping a call or a saved moment shows every camera in **~0.1–0.2 s** from the cache, even on
10 Mbit/s.

### E. VPS transport tuning (small; needs the owner's OK; the VPS is shared)

Settings on the host where Caddy terminates TLS:
- `net.ipv4.tcp_slow_start_after_idle=0`
- `net.core.default_qdisc=fq` + `net.ipv4.tcp_congestion_control=bbr`
- Open **UDP 443** so Caddy's default HTTP/3 is actually reachable; check `Alt-Svc: h3` on responses.

Why: §7. With the defaults, every jump after a pause restarts TCP slow start. QUIC and BBR are what
YouTube runs.

Effect (estimates):
- ~0.2–0.5 s less on the first jump after any pause at 60–90 ms RTT; most visible once jumps are small
  (A, B).
- Fewer "one camera late" moments on lossy club Wi-Fi: no TCP head-of-line blocking across the six
  cameras. YouTube saw −15–18 % rebuffers from QUIC.
- Measure before and after with the existing throttled replay audit.

### F. An edge inside the club, the Open Connect lesson (large)

What to build: serve replay segments for **in-club** tablets from a box at the club (the club-box Pi 5 with
an SSD, or the court PC when it is on). Same timeline API, recordings kept locally. The VPS stays the
origin for remote viewers.

Why: §7. Netflix puts appliances inside ISPs so the bytes do not cross the backbone. Our in-club bytes
cross the club's internet line twice, up and back down.

Effect: in-club replay gets the **LAN numbers already measured** (open ~0.7–0.9 s, jump ~0.25 s, faster
still with A–D), whatever the club's line, and frees the uplink for the cameras.

### G. Encode for delivery, not for ingest (small, measure first)

What to build: the detector copies are NVENC **CBR** 4 Mbit/s (`tune ll`). Since these copies *are* the
delivered stream, try capped VBR, e.g. `-rc vbr -cq <q> -maxrate 4M -bufsize 4M`, 1 s GOP kept, and
compare VMAF and bytes per GOP on court footage (mostly static background). Apple allows a VOD peak of
200 % of average; capped VBR keeps the uplink bounded. Optionally set the club cameras' I-frame interval
to **1 s (25 frames)** if their bitrate cap allows; that halves a club camera's bytes per jump.

Why: §2. Netflix's per-title approach puts bits where the picture needs them; CBR spends the same bits on
an empty court.

Effect: estimated 20–40 % fewer bytes per jump and per second of playback at equal quality. This is an
estimate, to be measured like the 2026-12-10 encoder test.

### H. Court website: never encode on the tap (medium)

What to build:
1. **Render each call's replay right after the call**, in the background, newest first, one at a time,
   under the 60 % CPU rule. Pause when the PC is busy, as Meta pauses preloading. Keep the last N in RAM
   or on the SSD. The tap is then a file serve.
2. If a tap beats the pre-render:
   - show the **call frame at once**: the source is MJPEG, so that frame is already a JPEG with zero
     encode work;
   - stream the render as **fragmented MP4** while encoding (`-movflags frag_keyframe+empty_moov+default_base_moof`,
     short GOPs) into MSE, so the first frame comes after the first fragment, not after the whole encode.
3. Keep recent games' raw data on the SSD and move older games to the HDD, as Netflix serves from flash.
4. Longer term: the VAR site already draws overlays client-side, so a one-tap replay could be "seek the
   existing HLS + draw the call". That is a manifest-over-recordings clip, as in Cloudflare's instant
   clips.

Why: §9.

Effect: one-tap replay goes from ~1.5 s (memory) or ~3–5 s (HDD) to **~0.1–0.3 s** when pre-rendered, or
~0.3–0.6 s to first frame when streamed, with a picture on screen immediately either way. Moments get
the same treatment.

### I. Measure what the owner feels, like the platforms do (small)

What to build:
- Real-user timing on the tablets:
  - tap → first preview picture;
  - tap → sharp target frame on every shown camera (rVFC);
  - open → first frame;
  - stall count and stall seconds per minute.
- Report p50/p90 per network to the existing debug page or a small log endpoint.
- Targets from §8:
  - preview ≤ 0.1–0.2 s;
  - sharp frame ≤ 1 s on 20 Mbit/s;
  - open ≤ 2 s (the Fire TV bar);
  - avoid many short stalls rather than one longer one (Amazon).

Why: Netflix and YouTube A/B test every change on these metrics, and "I can feel this" needs a number.

Effect: every change above can be proven, or rejected, on the owner's own devices.

### Not worth doing (the platforms show it would not help)
- Shorter GOPs or segments: ours (1–2 s) are already finer than Apple (6 s segments, 2 s keyframes),
  YouTube Live (2–4 s) and Netflix (2–4 s). Shorter GOPs cost compression and give little at this size.
- More buffer tuning: AHEAD/BEHIND are within Shaka, hls.js and Media3 norms.
- `fastSeek()`: Safari only. The cost we pay is network, not decode.

---------------------------------------------------------------------------------------------------------

## 11. What I could not verify (so do not lean on it)
- Netflix TechBlog posts (Medium) answered 403 to the fetch tool, and fetching them with a browser user
  agent was refused. The 400 ms preview pre-buffer, the 500–1200 ms from deferring metadata, and the
  "video creation in parallel with UI" point come from search-engine summaries of those posts. Predictive
  caching comes from a third-party write-up of the 2018 post.
- YouTube's storyboard, SABR and live-storyboard details are reverse-engineered by yt-dlp, NewPipe and
  Invidious. Google does not document them.
- I found no Twitch VOD segment length, Vimeo or Prime Video startup figure, or Disney+ player numbers.
  Disney's documented trick-play approach is the Image Media Playlist spec it co-wrote. Prime is covered
  only by the Fire TV guidance (TTFF < 2 s).
- No platform publishes a seek-latency target. The ≤ 0.1 s preview and ≤ 1 s sharp-frame targets in §10
  come from Nielsen's limits plus what the platforms visibly do.
- Effects in §10 are estimates from our own measured numbers (bytes per GOP, 20/10 Mbit/s runs) and
  simple arithmetic. Each needs a measurement on the real site.

## 12. Source index (all fetched or searched 2026-12-12)
- Apple HLS authoring spec: https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices
- Image Media Playlist for HLS v0.4 (Disney Streaming, Roku, WarnerMedia): https://github.com/image-media-playlist/spec
- AWS MediaPackage image playlists / DASH thumbnail_tile: https://docs.aws.amazon.com/mediapackage/latest/userguide/using-image-media-playlists.html
- Unified Streaming trick play: https://docs.unified-streaming.com/documentation/package/trickplay.html
- Roku trickplay samples: https://github.com/rokudev/trickplay-samples
- yt-dlp YouTube extractor (storyboards, SABR): https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/youtube/_video.py
- yt-dlp Twitch extractor (seek previews): https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/twitch.py
- NewPipe storyboards: https://github.com/TeamNewPipe/NewPipeExtractor (YoutubeStreamExtractor.getFrames)
- Invidious storyboards: https://github.com/iv-org/invidious/blob/master/src/invidious/videos/storyboard.cr
- SABR (community docs): https://priveetee.github.io/Docs-PipePipe/developer-guide/sabr-protocol.html
- YouTube Help: precise seeking https://support.google.com/youtube/answer/12825599 ; shortcuts https://support.google.com/youtube/answer/7631406 ; quality https://support.google.com/youtube/answer/91449 ; inline player https://support.google.com/youtube/answer/7640367 ; live encoder settings https://support.google.com/youtube/answer/2853702
- YouTube + Media Capabilities: https://web.dev/case-studies/youtube-media-capabilities
- web.dev fast playback with preload: https://web.dev/articles/fast-playback-with-preload
- Netflix BBA (SIGCOMM 2014): https://arxiv.org/abs/1401.2209
- Netflix ML / predictive caching (3rd-party summary): https://bizety.com/?p=5745
- Netflix web posts [not fetched]: https://netflixtechblog.com/html5-video-playback-ui-62cfdd9b5d19 , https://netflixtechblog.com/delivering-meaning-with-previews-on-web-3cedc0341b9e , https://netflixtechblog.com/modernizing-the-web-playback-ui-1ad2f184a5a0
- Netflix Live, 2 s segments (mirror): https://noise.getoto.net/2025/07/15/behind-the-streams-live-at-netflix-part-1/
- Netflix Open Connect: https://openconnect.netflix.com/Open-Connect-Overview.pdf , https://openconnect.netflix.com/en/appliances/
- PAM 2020, ABR in the wild (YouTube, Twitch, Vimeo…): https://arxiv.org/abs/2001.02951
- Meta + Media3 PreloadManager: https://android-developers.googleblog.com/2026/03/instagram-and-facebook-deliver-instant.html
- Media3 DefaultLoadControl: https://github.com/androidx/media/blob/release/libraries/exoplayer/src/main/java/androidx/media3/exoplayer/DefaultLoadControl.java
- Shaka buffering / preload / config: https://github.com/shaka-project/shaka-player/tree/main/docs/tutorials
- hls.js API (v1.7.4 docs; installed 1.7.1 checked): https://github.com/video-dev/hls.js/blob/v1.7.4/docs/API.md
- Chrome MSE quotas: https://developer.chrome.com/blog/quotaexceedederror
- ManagedMediaSource: https://developer.mozilla.org/en-US/docs/Web/API/ManagedMediaSource
- fastSeek: https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/fastSeek + https://github.com/mdn/browser-compat-data
- AVPlayer seek tolerance: https://developer.apple.com/documentation/avfoundation/avplayer/seek(to:tolerancebefore:toleranceafter:)
- QUIC (SIGCOMM 2017): https://research.google/pubs/the-quic-transport-protocol-design-and-internet-scale-deployment/
- BBR (ACM Queue 2016; summary): https://queue.acm.org/detail.cfm?id=3022184 , https://blog.acolyer.org/2017/03/31/bbr-congestion-based-congestion-control/
- Linux sysctls: https://docs.kernel.org/networking/ip-sysctl.html ; HPBN TCP chapter: https://hpbn.co/building-blocks-of-tcp/
- Caddy protocols: https://caddyserver.com/docs/caddyfile/options ; HTTP/3 support: https://caniuse.com/http3
- Fire TV streaming experience (TTFF < 2 s): https://developer.amazon.com/apps-and-games/blogs/2026/07/blueprint-series-pt6-streaming-experience
- Krishnan & Sitaraman: https://groups.cs.umass.edu/ramesh/wp-content/uploads/sites/3/2019/12/Video-stream-quality-impacts-viewer-behavior-inferring-causality-using-quasi-experimental-designs.pdf
- Nielsen response times: https://www.nngroup.com/articles/response-times-3-important-limits/
- Cloudflare Stream instant clips: https://developers.cloudflare.com/stream/stream-live/live-instant-clipping/

Our code, read only:
- var-replay/lib/replay-player.ts: AHEAD/BEHIND budgets, hls.js config
- var-replay/components/live-grid.tsx: BACK_BUFFER_S = 10, instant replay Link with `?back=N` and prefetch={false}, REPLAY_PREFETCH_MS
- var-replay/lib/http.ts: immutableBytes, `Cache-Control: private, max-age=86400, immutable`
- var-replay/infra/mediamtx.yml: hlsSegmentCount 7, hlsSegmentDuration 1s, hlsPartDuration 200ms
- var-replay/node_modules/hls.js/dist/hls.light.mjs around lines 25906–25919: createIFramePlayer / createImageIFramePlayer return null in the light build

Downloaded reference files (untrusted, read only, each in its own folder):
scratchpad/dl_ytdlp, dl_newpipe, dl_invidious, dl_imgpl, dl_pam2020, dl_media3, dl_bcd
