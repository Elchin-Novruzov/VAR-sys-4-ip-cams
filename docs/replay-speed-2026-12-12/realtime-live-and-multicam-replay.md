# Real-time / live delivery and multi-camera sports replay: what the big systems do, and what it means for the padel VAR

Research notes, 2026-12-12. Reading only (no code changed, nothing run but web reads and repo reads).
Marking: **[P]** primary source (company docs/blog, spec, standard, product page, transcript); **[3P]** third-party
claim or analysis; **[search]** wording taken from a search-engine extract of the cited page because the page body
could not be fetched; **[inference]** my own reasoning/arithmetic, not a source claim.

Our system as read in the repo (for mapping): `var-replay/components/live-grid.tsx` (live = MediaMTX HLS, whole
segments, `lowLatencyMode: false`, one common delay 2.5-3 s, `BACK_BUFFER_S = 10`), `var-replay/lib/replay-player.ts`
(replay = one HLS timeline per camera, `capLevelToPlayerSize: false`, AHEAD/BEHIND budgets), `var-replay/infra/mediamtx.yml`
(`hlsVariant: lowLatency`, `hlsSegmentCount: 7`, `hlsSegmentDuration: 1s`, `hlsPartDuration: 200ms`, `hlsAlwaysRemux: yes`,
`webrtc: no`, `playback: yes`, record parts 1 s / files 15 s), the live page's "Instant replay" buttons are a
`<Link href=/courts/<slug>?back=10|30|60>` (a new page with new players), HANDOVER §10 open items already list "tile
renditions", "thumbnails while scrubbing", "links to a moment". The court PC's one-tap replay
(`padel_analytics/inout/court_web/clips.py`) cuts each clip on request with `drawn_replay.py` (3 s before -> 1.5 s
after the contact), one at a time, below-normal priority, pausing above 60 % CPU, cached in `<run>/clips/`.
Note: detector-copy settings differ by court profile -- 1280x800 / 60 fps / ~4 Mbit/s in the 2026-12-11 measurements,
but the club court "col" sends 960 px / 25 fps / 1000 kbit/s (HANDOVER, "120 fps view", 2026-12-07).

---------------------------------------------------------------------------------------------------------------------

## 0. The short answer

Every large system that shows many synchronized videos at once does three things we do not:

1. **It never sends a tile more pixels than the tile can show.** Meet, Teams, Zoom, Discord, LiveKit, IVS send several
   layers per camera and forward to each viewer only the one that fits each tile; Zoom fits 49 tiles in 4 Mbit/s.
   Pro replay (EVS) browses many angles from **proxies**, and the NFL sends **at most four** synchronized angles to the
   referee's tablet. Full resolution goes only to the view in focus. We send six full streams to every tile: ~20-25
   Mbit/s and ~430 Mpx/s of decoding with the 60 fps copies, several times what a 6-up iPad grid can display.
2. **Rewinding is a seek inside the player you are already watching.** On YouTube Live and Twitch the last seconds are
   already in the player's buffer; the DVR window is part of the same playlist. EVS replays from the record train that
   was recording all along. We open a new page with six new players and download again what the live tiles just had.
3. **Nothing is encoded on the click path.** EVS "clips" are in/out marks on an always-recording, intra-frame record
   train on SSD; graphics are overlaid live; YouTube transcodes before anyone watches. The court PC's one-tap replay
   decodes ~75 MB of lossless MJPEG from a hard disk and re-encodes it with x264 after the tap.

Our live delay (~2.5-4 s) is already where Apple now recommends LL-HLS (1 s parts, hold-back >= 3 parts), and inside
YouTube's "ultra-low" (< 5 s) and IVS (< 5 s, sometimes < 3 s). The time is better spent on replay.

---------------------------------------------------------------------------------------------------------------------

## Part A: real-time and live

### A1. Video calls: simulcast / SVC, the receiver picks the layer, and how many tiles get HD

The common design: the sender encodes several **layers** (simulcast = independent encodes at several resolutions; SVC =
one layered bitstream). A forwarding server (SFU) sends each receiver the layer that fits that receiver's **tile size**
and **bandwidth**, never transcoding. Hidden tiles get nothing. Only the speaker, the pinned tile or the screen share
gets a high layer.

**Google Meet [P]** (https://knowledge.workspace.google.com/admin/meet/prepare-your-network-for-meet-meetings-and-live-streams,
reached from https://support.google.com/a/answer/1279090):
- Average per participant (large organisations): video 1 Mbps out / **1.3 Mbps in**; small orgs: 1080p up to 3.6 Mbps,
  720p up to 1.7 Mbps, **group meeting up to 4.0 Mbps in**. So a whole tiled meeting is received in ~4 Mbps.
- **Per-tile bitrates** (Meet live streams, min/max kbit/s): **180p 80/200, 360p 200/500, 540p 400/1000, 720p 600/1500**.
  Screen share 360p 250/500, 720p 750/1500, 1800p 1300/2600.
- "If your network doesn't have enough bandwidth, Meet lowers the video definition."
- Meet hardware page **[search]** (https://support.google.com/a/answer/4541234): inbound 2.6 Mbps with 2 participants,
  3.2 Mbps with 5, 4.0 Mbps with 10; outbound 3.2 Mbps. Inbound grows far slower than the number of tiles.
- Layout **[P]** (https://support.google.com/meet/answer/9292748): Tiled shows up to **49** people, **16 by default**;
  "When you use tiles in your layout, you may experience performance issues, like your video freezing" -> "Reduce the
  number of tiles"; a selection may not be saved "due to performance limitations on your computer's processor".
  That is decoder/CPU-limit handling in the product: fewer tiles on weak machines.
- Codec **[3P]** (Philipp Hancke, webrtcHacks, https://webrtchacks.com/the-hidden-av1-gift-in-google-meet/): Meet uses
  VP9 SVC (L3T3_KEY) for webcams, switched on/off by the number of participants; SVC "forces a fallback to software
  decoding" because hardware decoders cannot decode it; pre-call AV1 at 320x180 L1T2.

**Microsoft Teams [P]** (https://learn.microsoft.com/microsoftteams/prepare-network, updated 2026-12-09):
- Video, meetings, kbit/s up/down per endpoint: **minimum 150/200, recommended 2,500/4,000, best 4,000/4,000**;
  one-to-one 150 / 1,500 / 4,000.
- "Teams ... can deliver HD video quality in under 1.5 Mbps." Up to 1080p30 when bandwidth allows.
- Minimum tier: video calls up to 240p, **"Large Gallery video up to 540p"**; recommended: up to 1080p, Large Gallery up
  to 1080p, "depending on your network conditions ... optimized accordingly".
- Older Microsoft table **[search]**: "HD group video calling (540p videos on 1080p screen)" at 1 Mbps up / 2 Mbps down.

**Zoom [P]** (https://developers.zoom.us/docs/video-sdk/system-requirements/, the Video SDK page):
- Group: 720p 2.6/1.8 Mbps, 1080p 3.8/3.0 Mbps (up/down); **gallery view receiving: 2.0 Mbps (25 views), 4.0 Mbps (49
  views)** = about **80 kbit/s per tile** [inference: 4.0/49]; so only the large/active video can be 720p-1080p
  [inference].
- Zoom's routers ("MMR") switch streams and do not transcode; Zoom calls it multi-bitrate encoding **[search, Zoom blog]**
  (https://www.zoom.com/de/blog/zoom-can-provide-increase-industry-leading-video-capacity/); "SVC" is a **[3P]** label.
- 49-tile gallery is gated on CPU ("if your computer does not meet the CPU requirements, this option is unavailable")
  **[3P university summaries of the Zoom support article]**.

**Discord Go Live [P]** (https://discord.com/blog/how-it-all-goes-live-an-overview-of-discords-streaming-technology):
- "the service will only relay video to a participant on the call if they are watching it"; a streamer sends nothing
  until at least one viewer watches.
- Codec renegotiated whenever someone joins/leaves so **every viewer can decode it**; hardware encoders/decoders
  preferred; "the streamer will not transmit more data than what the slowest connection can support" (no simulcast).
- No multi-second buffer: quality and latency are traded instead.

**LiveKit (open-source SFU, a readable reference implementation) [P]** (https://livekit.com/blog/livekit-one-dot-zero):
- *Adaptive stream*: the client watches each video element with **ResizeObserver** and **IntersectionObserver**; on a
  size change the server sends "the closest-matching simulcast layer for that element's new dimensions"; a hidden,
  off-screen or covered element: the server "pauses the associated track". One track in several elements: the largest wins.
- *Dynacast*: the publisher pauses layers nobody needs; no subscriber -> it stops publishing that track.
- Measured claim: a 25-person meeting that "ordinarily pull[s] down 45Mbps" drops to **about 4 Mbps (92 % less)**.

**Amazon IVS real-time (Twitch's sibling service) [P]**
(https://docs.aws.amazon.com/ivs/latest/RealTimeUserGuide/real-time-streaming-optimization.html):
- Default web layers: **high 1.7 Mbps @ 30 fps, mid 700 kbps @ 20 fps, low 200 kbps @ 15 fps**; 1280x720 input ->
  720p / **640x360** / **320x180**. Mobile: 900 kbps @ 15 fps and 100 kbps @ 15 fps (no mid layer).
- Simulcast costs the **publisher** more upload ("you will see an increase in upload bandwidth usage by the publisher,
  potentially with less video freezing for viewers"). Subscribers choose with `preferredLayerForStream`.
- Keep one connection open while switching streams ("RealTimeConnection") to cut time-to-video.

**Jitsi [P]** (https://jitsi.org/blog/improving-performance-on-very-large-calls-introducing-ssrc-rewriting/):
- Shows at most **25 tiles**; the client sends "receiver video constraints" per source (e.g. `maxHeight: 360`) when the
  layout changes; the bridge's allocator picks what to forward under those constraints and the bandwidth.
- Limiting signalled sources (50) limits "the number of audio and video decoders created by the WebRTC engine"; browsers
  also hit "transceiver and SDP parser limits", "mobile devices most affected".

**Decoder limits, in numbers**
- **Android Media Performance Class [P]** (https://source.android.com/docs/compatibility/17/mpc): concurrent hardware
  video decoder sessions required: MPC 10/20/30: **2 / 4 / 6 at 720p30**; MPC 31: 6 at 720p30; MPC 33: **6 at
  1080p30**; MPC 34-37: 6 (3 x 1080p30 + 3 x 4K30), <= 1 dropped frame/s; decoder init <= 40 ms. Even a top-class
  device only *guarantees* 6 x 1080p30 (~373 Mpx/s [inference]); our six full streams are ~430 Mpx/s with the 60 fps
  copies [inference: 2 x 2560x1440x25 + 4 x 1280x800x60].
- **Apple multiview API, WWDC25 session 302 [P]** (https://developer.apple.com/videos/play/wwdc2025/302/):
  `AVPlaybackCoordinationMedium` keeps several AVPlayers in step ("rate changes and time jumps ... stalling,
  interruptions, and startup synchronization"); `networkResourcePriority = .high/.low` per player; the system weighs
  "number of other players, video layer size, hardware constraints"; under poor networks "the close-up view ... will
  switch down to a lower resolution first ... The more important bird's-eye view ... will maintain a high-definition
  resolution." AirPlay and Lightning adapters carry only one video stream.
- **Browsers**: Media Capabilities `decodingInfo()` returns `supported`, `smooth`, `powerEfficient` for a given
  codec/size/fps/bitrate, types `file` | `media-source` | `webrtc` **[P]**
  (https://developer.mozilla.org/en-US/docs/Web/API/MediaCapabilities/decodingInfo). hls.js has
  `capLevelOnFPSDrop` (drop and cap the level when dropped frames exceed `fpsDroppedMonitoringThreshold`, default 0.2
  over `fpsDroppedMonitoringPeriod` 5000 ms) and `capLevelToPlayerSize` ("limit levels usable in auto-quality by the
  HTML video element dimensions", device-pixel-ratio aware, `maxDevicePixelRatio` / `ignoreDevicePixelRatio`) **[P]**
  (https://github.com/video-dev/hls.js/blob/master/docs/API.md, via Context7, v1.7.4 docs).
- **MSE buffer quotas [search, Chrome developer blog]** (https://developer.chrome.com/blog/quotaexceedederror):
  per SourceBuffer, Chrome **150 MB video** / 12 MB audio (upper bounds that shrink under memory pressure), Firefox 100
  MB, Safari 290 MB, Chromecast 30 MB. iOS **ManagedMediaSource** (iPadOS 17.1+) "can evict content at any time" and
  fires `bufferedchange` **[search, WebKit bug 252735]** (https://bugs.webkit.org/show_bug.cgi?id=252735). A long back
  buffer of six full-quality cameras is exactly what an iPad may throw away.

### A2. Live streaming: LL-HLS, LL-DASH, LHLS, segment/part sizes, DVR

**Apple HLS Authoring Specification [P]** (https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices), verbatim:
- 1.13 "Key frames (IDRs) SHOULD be present every two seconds." 7.5 "Target durations SHOULD be 6 seconds."
- 8.11 live playlists: at least six segments; 8.12 "SHOULD provide at least 15 minutes of content in a live (linear)
  playlist" (tvOS: 120 min) -> the DVR window is part of the live playlist.
- **14.2a/b/c**: Part Target Duration >= P95 RTT, SHOULD be >= 3 x P95 RTT, "**The RECOMMENDED Part Target Duration is
  one second.**" **14.3** PART-HOLD-BACK >= 3 x Part Target -> ~3 s behind live with Apple's own recommendation.
  14.4 Playlist Delta Updates for windows > 2 minutes (we already serve `CAN-SKIP-UNTIL=30`).
- **6.1** "I-frame playlists (EXT-X-I-FRAME-STREAM-INF) MUST be provided to support scrubbing and scanning UI."
  **6.2** "one frame per second dense I-frame renditions"; 6.3 may reuse the normal I-frames; 6.7 dense I-frame bit
  rates at 1 fps, e.g. H.264 640x360 **45 kbit/s**, 960x540 250, 1280x720 375.
- 8.22 all variants SHOULD (tvOS: MUST) have segment boundaries at the same points in time (switchable renditions).
- 1.25 example H.264 ladder: **416x234 145 kbit/s, 640x360 365, 768x432 730/1100, 960x540 2000, 1280x720
  3000/4500**, 1920x1080 6000/7800 (VOD-grade numbers; static CCTV needs far less [inference]).

**Low-Latency HLS mechanics [P]** (https://developer.apple.com/documentation/http-live-streaming/enabling-low-latency-http-live-streaming-hls):
partial segments (example: 200 ms parts inside 6 s segments, parts removed > 3 target durations from the edge),
blocking playlist reload (`_HLS_msn`, `_HLS_part`), `EXT-X-PRELOAD-HINT`, delta updates (`_HLS_skip`), rendition
reports for quick switching between renditions at the live edge.

**MediaMTX 1.20.1 [P]** (mediamtx.yml / conf.go via Context7): defaults `hlsVariant: lowLatency`, `hlsSegmentDuration: 1s`,
`hlsPartDuration: 200ms`, **`hlsSegmentCount: 7` -- "Segments allow to seek through the stream. Their number doesn't
influence latency."**, `hlsAlwaysRemux` avoids the start-up delay. WebRTC/WHEP reading is built in; codecs AV1, VP9,
VP8, H265, H264; "**H265** ... Chrome supports publishing and reading H265 tracks only on Windows and only when a capable
GPU is present"; H.264 with B-frames is not WebRTC-compatible (our NVENC copies have none). Chrome 136 ships HEVC in
WebRTC as a hardware-only decoder; Safari 18 already had it **[search]** (https://groups.google.com/a/chromium.org/g/blink-dev/c/3h8lL8a377c).

**YouTube Live [P]**
- Latency modes (https://support.google.com/youtube/answer/7444635): Normal (all features); **Low: "less than 10 seconds"**;
  **Ultra-low: "less than 5 seconds"**, no 4K, "may increase the chances that your viewers get buffering".
- Encoder (https://support.google.com/youtube/answer/2853702): keyframe "Recommended 2 seconds", "Do not exceed 4
  seconds"; 720p60 H.264 3/8 Mbps (min/recommended), 1440p30 H.264 7/21; YouTube transcodes the ladder itself.
- DVR (https://support.google.com/youtube/answer/9296823): viewers "pause, rewind, and continue during the live
  stream"; "may be limited or unavailable for streams longer than 12 hours". The rewind is a seek in the same player.

**Twitch / IVS**
- Twitch segments ~2 s; low-latency mode prefetches segments listed ahead of time (`#EXT-X-TWITCH-PREFETCH`, an
  LHLS-style tag) **[3P]** (Streamlink docs https://sources.debian.org/src/streamlink/7.3.0-2/docs/cli/plugins/twitch.rst;
  https://docs.rs/crate/twitch-hls-client/1.0.2/source/src/hls.rs).
- **Enhanced Broadcasting [P]** (https://blog.twitch.tv/en/2024/01/08/introducing-the-enhanced-broadcasting-beta): the
  rendition ladder is encoded **on the streamer's NVIDIA GPU** instead of by server transcodes ("higher quality
  stream", lower latency "for all resolutions", transcodes are "expensive" and not guaranteed for every streamer);
  NVIDIA **[search]** (https://blogs.nvidia.com/blog/twitch-multiencode-av1-livestreaming): "up to three resolutions
  simultaneously at up to 1080p", later up to 5. This is our situation: the court PC's GPU can make the ladder.
- IVS low-latency **[search]** (https://docs.aws.amazon.com/ivs/latest/LowLatencyUserGuide/streaming-config.html):
  end-to-end "under five seconds", "can be less than three"; IDR 2 s "(or 1 second, for even lower end-to-end
  latency)"; with 2 s IDR the stream-start latency is ~6-7 s; third-party players (incl. iOS Safari) ~10 s.

**LHLS (Periscope / Twitter) and LL-DASH**
- Periscope's LHLS: HTTP/1.1 chunked transfer, segments listed in the playlist before they exist; replaced an RTMP
  path used for the first ~100 viewers **[P title/abstract, body 403]** (https://medium.com/@periscopecode/introducing-lhls-media-streaming-eb6212948bef);
  ~2-5 s latency **[3P Dolby]** (https://optiview.dolby.com/resources/blog/streaming/evolution-of-ll-hls/).
- LL-DASH: chunked CMAF over chunked transfer, `availabilityTimeOffset`, a `ServiceDescription` target latency;
  ~2-4 s **[3P]**; chunks <= 1 s **[3P Bitmovin]** (https://developer.bitmovin.com/playback/docs/low-latency-web).

**What A2 says about "rewind a live stream instantly"** [inference from the above]: YouTube/Twitch-style DVR is one
player, one playlist whose window includes the past (Apple: >= 15 min for linear), and a back buffer already in memory.
"Instant" rewinds are seeks into data already appended to the SourceBuffer; only older targets cost a download, of one
segment, inside the same player. hls.js keeps played media for `backBufferLength` seconds (default Infinity; the browser
may evict) **[P]**.

---------------------------------------------------------------------------------------------------------------------

## Part B: multi-camera sports viewing and professional replay

### B1. Consumer multi-view: one composited stream, or separate synced streams

- **YouTube TV multiview [P]** (https://blog.youtube/news-and-events/multiview-on-youtube-tv/): composited **on
  YouTube's servers** -- "We moved the processing requirements to happen on YouTube's servers", "their device sees
  only one live feed, instead of two or four" -- reusing the compositor of "go live together"; reason: otherwise it
  needs "a high-powered device" and they wanted every TV. Up to 4. Support page **[P]**
  (https://support.google.com/youtubetv/answer/13418774): custom combinations now possible; "older devices ... may see
  reduced picture quality"; not in a web browser; one tap to full screen. Preset combos exist because each combination
  costs data-center compute **[search, YouTube help]**.
- **AWS Elemental Dynamic Multiview (Sept 2026) [P, vendor]** (https://aws.amazon.com/about-aws/whats-new/2026/09/aws-elemental-dynamic-multiview-video/):
  server composes viewer-chosen tiled layouts on demand, "entirely in the compressed domain ... without re-encoding",
  sources encoded once, output plain HLS/DASH that existing players play.
- **F1 TV Premium (2025) [search, AWS blog]** (https://aws.amazon.com/blogs/media/f1-sets-new-standard-in-sports-streaming-with-f1-tv-premium-using-aws/,
  body not fetchable): up to **24 feeds**; "F1 makes sure timecodes are aligned across all 24 feeds"; MediaLive uses
  "embedded timecode, epoch locking, and the input source clock to align channels"; **HEVC tile encoding**; goal:
  "server-side video synchronization between feeds, so that play head alignment on the client was not required";
  multiview only on iOS/tvOS devices and Chrome. Summary **[P]** (https://aws-news.com/article/2025-04-30-f1-sets-new-standard-in-sports-streaming-with-f1-tv-premium-using-aws):
  "advanced feed synchronization using timecode alignment".
- **Apple TV multiview (MLS / MLB, tvOS 16.5, 2023) [P]** (https://www.apple.com/newsroom/2023/05/multiview-now-available-for-mls-season-pass-and-friday-night-baseball/):
  up to **four** streams, one shown prominently or 2-4 split, one click to full screen. Developer side: WWDC25 above
  (coordination medium + per-player network priority; the focused view keeps HD).
- **Twitch Squad Stream** (2019, retired Dec 2023 **[search, Twitch blog]** https://blog.twitch.tv/2023/12/13/retiring-squad-stream):
  up to 4 creators in one window, each channel openable on its own.

### B2. Professional replay and VAR

- **Hawk-Eye SMART (Sony) [P]** (https://www.hawkeyeinnovations.com/officiating): "synchronised system enables capture
  and playback of video and audio for officials to review independently", "visually lossless video capture".
  **NFL [P]** (https://operations.nfl.com/officiating/instant-replay/art-mcnally-gameday-central/): "Since 2021, the NFL
  has used Hawk-Eye to review multiple time-synchronized angles"; AMGC "can access every camera angle that the TV network
  records"; "**Up to four selected synchronized camera angles can be sent to the tablet** during replay reviews";
  stations driven by Xbox controllers; average review 1 min 25 s (2024). FA Cup 2018 VAR trial: 12-15 angles + 4 per
  goal **[search, SVG]**. IPL 2024 "Smart Replay": **8 Hawk-Eye high-speed cameras**; the TV umpire gets a
  **split screen** (side-on + front-on together) directly from two Hawk-Eye operators in the same room, the broadcast
  director removed from the chain **[3P news]** (https://www.espncricinfo.com/story/ipl-2024-introduces-smart-replay-system-for-quicker-more-accurate-reviews-1425406).
- **EVS replay servers [P]**:
  - XT-VIA records **intra-frame** codecs -- "HD/FHD: XAVC-I, AVC-I, DNxHD or ProRes; UHD: XAVC-Intra, DNxHR" -- and
    makes **"PROXY: MJPEG or H.264"**; up to 6 UHD / 12+ HD channels **[search, EVS datasheet / product page]**
    (https://evs.com/sites/default/files/2022-12/XT-VIA%20datasheet%20-%20dec%202022.pdf). Every frame decodes on its own.
  - LSM-VIA (https://evs.com/en/product/lsm): jog dial and lever, slow-motion and super-slow-motion control, "**Instant
    access to any record train in the network**", "Browse all cameras from all servers without delay", "**A single
    operator position can access up to 16 multi-cam proxy feeds in one layout**" (stacked to 48), gateway "8 remote
    clients per gateway; 40 streams per client", shotbox clip playout.
  - Xeebra, the EVS VAR system (https://evs.com/en/product/xeebra): "**up to 16 HD camera angles simultaneously, each
    one perfectly synchronized**", 16 / 4 / 2 / full-screen views, "Up to 3 clients per server", storage a **5-drive
    SSD RAID**, "EVS controller for accurate browsing control (frame by frame)", pinch and zoom, SMPTE 2110 / NDI / SRT,
    FIFA-certified VAR and offside lines.
- **FIFA Quality Programme for VAR [P]** (https://inside.fifa.com/news/fifa-certifies-var-systems-under-new-global-quality-standard):
  synchronicity = stroboscope flashes must "appear on the same frames across all camera feeds"; latency of the live
  feed "minimal to no delay"; a review screen with "a three-second delay"; video quality by VMAF against the native feed.
- **Hudl** [P] (https://www.hudl.com/sideline-instant-replay-system, https://www.hudl.com/blog/exciting-multi-angle-improvement-introduced-to-hudl-replay):
  Sideline = local private wireless network, angles on iPads "in a matter of seconds" [search, hudl.com/products/sideline];
  Focus Replay goes through the
  cloud ("a short delay"); angles switched by swiping. No numbers published.
- **Veo** [P] (https://support.veo.com/hc/en-us/articles/10288769409425): one AI "Follow-cam" stream by default; the
  panoramic "Interactive" view on request (90 days). Pixellot is the same model. Not multi-angle sync.

### B3. Scrubbing aids (how a scrub bar shows pictures before any video arrives)

- Apple: I-frame playlists MUST exist for scrubbing; 1 fps dense; ~45 kbit/s at 640x360 (above) **[P]**.
- YouTube storyboards: sprite sheets, e.g. **160x90 thumbnails, 5x5 per sheet, one every 10 s** (tier string
  `160#90#95#5#5#10000`); tiers 180p / 90p / 45p / 27p (`sb0`-`sb3` in yt-dlp) **[3P, reverse-engineered]**
  (https://git.linux.ucla.edu/lug/invidious/commit/cd2daf4adb1cbefcfe1e9a451a66617121afc42a, https://www.github.com/po5/thumbfast/issues/111).
- HLS image media playlists (Roku/AWS): `EXT-X-IMAGE-STREAM-INF` + `EXT-X-IMAGES-ONLY`, JPEG per segment; AWS example
  **312x176 every 6 s, ~131 kbit/s** **[P]** (https://docs.aws.amazon.com/mediapackage/latest/userguide/using-image-media-playlists.html).
- DASH-IF IOP 6.2.6: image adaptation set, `EssentialProperty thumbnail_tile` "5x5" grids **[3P summaries]**.

### B4. Keeping several angles frame-synced

- Broadcast/VAR: cameras genlocked, timecode embedded, all feeds ingested into one server (SMART, Xeebra) and played
  from its clock; FIFA checks "same frames across all feeds".
- Streaming: align at the encoder (F1: common timecode, **epoch-locked** encoders so segment boundaries fall on the same
  instants), or composite server-side (YouTube TV, AWS): the client then has nothing to align.
- Client-side: Apple's coordination medium (above); on the web the W3C Timing Object / timingsrc **MediaSync** seeks
  for large drift and nudges `playbackRate` for small drift; author-reported errors ~7-10 ms; "IOS devices have issues
  with the implementation of variable playbackrate" **[3P / project docs, search]**
  (https://webtiming.github.io/timingsrc/doc/background_mediasync.html). Our replay followers use +-20 % rate nudges and
  the live tiles 0.9-1.1x: **not yet measured on an iPad** (HANDOVER §10 says Safari/iPad untested).

### B5. The direct answers to the topic's questions

| Question | What the big systems do |
|---|---|
| One composited stream or separate? | Composited when the device is a TV with one decoder (YouTube TV; AWS Dynamic Multiview; HEVC tiles at F1). Separate streams when the client is capable (Apple TV/iOS, F1 on Chrome, EVS/Hawk-Eye workstations), with sync from a common timecode + a coordinator. |
| Proxies for the grid, full on focus? | Yes, everywhere. EVS: MJPEG/H.264 proxies, 16 proxy feeds per operator layout. Conferencing: simulcast layers per tile. Apple: the priority view keeps HD, others drop first. |
| How many decoders? | Pro workstations: 16 HD angles (Xeebra). Referee tablet: 4 synced angles (NFL). Apple TV: 4. YouTube TV: 1. Android guarantee: 6 hardware sessions at 720p30-1080p30 depending on class. Meet: 16 tiles default, 49 max, fewer when slow. |
| Frame sync | Genlock + timecode + one server (pro); epoch-locked encoders (F1); compositing (YouTube TV); coordinator for player rates/seeks (Apple). FIFA tests same-frame sync. |
| Instant jog/shuttle | Everything is already recorded locally (SSD RAID, record trains); intra-frame recording so any frame decodes alone; proxies for browsing; hardware jog/lever; clips are marks, not renders. |
| Tile resolution/bitrate | Meet tiles 180p 80-200 kbit/s, 360p 200-500, 540p 400-1000, 720p 600-1500; Zoom ~80 kbit/s per tile at 25-49 tiles; Teams Large Gallery <= 540p at minimum; IVS 640x360 @ 700 kbit/s 20 fps and 320x180 @ 200 kbit/s 15 fps; Apple ladder 416x234 145 kbit/s, 640x360 365 kbit/s. |

---------------------------------------------------------------------------------------------------------------------

## What this means for our system

What we already do that matches the big systems (keep it): one-GOP segments and loading only the target's segment on a
jump (Apple's independent segments); playlist delta updates (Apple 14.4); hidden tiles stop downloading (LiveKit/Discord);
transmuxing in a worker; the club tiles first (an Apple-style priority); a live delay of ~2.5-4 s, which is what Apple's
current LL-HLS recommendation gives (1 s parts, hold-back >= 3 parts) and inside YouTube's ultra-low (< 5 s).

What is wrong, in order of how much the owner feels it, and the change for each:

### 1. Tiles get full streams -> give every tile a picture sized to the tile, and the full stream only to the camera in focus (simulcast / proxy model)
- **Change.** A second, smaller copy of each camera, recorded and served like the main one:
  - club cameras: the NVR/camera **sub stream** (Dahua `.../cam/realmonitor?channel=N&subtype=1` **[3P]**), set at the
    device to **H.264** (not H.265: wider browser support, Firefox has no HEVC), ~**960x540 @ 25 fps, ~0.6-0.8
    Mbit/s** (Meet's 540p tile: 0.4-1.0 Mbit/s), keyframe every 1-2 s; relayed as its own path (e.g. `court1-north-sub`).
  - detector cameras, where the copy is still 1280x800/60/4 Mbit/s: a second `h264_nvenc` output from the same capture,
    ~**960x600 @ 30 fps, ~0.8 Mbit/s**, keyframes forced on the same instants as the full copy (Twitch Enhanced
    Broadcasting: the GPU makes the ladder). Where the court already sends 960 px / 25 fps / 1 Mbit/s ("col"), that copy
    already *is* the proxy; the full picture is the 120 fps view the court PC makes on demand. That is LiveKit's "dynacast"
    model: full quality leaves the court only when someone focuses.
  - page: grid tiles play the proxy; maximize / zoom / "the camera the clock follows" swaps that tile to the full stream
    **at the same court-clock moment, keeping the proxy picture on screen until the full one has its first frame** (like
    Meet moving a person to the stage). With keyframe-aligned NVENC pairs this can be a 2-level master playlist and hls.js
    `capLevelToPlayerSize: true` (receiver-driven, DPR-aware); the NVR's sub stream is not keyframe-aligned with its main
    stream, so for the club cameras the explicit swap is the safe way. Size the proxy to the tile's *device* pixels
    (a 6-up iPad tile is ~390 CSS px = ~780 device px wide [inference]), so nothing looks softer than today at the size
    it is shown -- the owner rejected "20 pixels" on 2026-12-11; this is not that.
- **Expected effect** [inference, arithmetic on our own numbers]: six tiles ~4.6-5.4 Mbit/s instead of ~21-25 (60 fps
  copies) or ~8 (the "col" copies), so six cameras play on a 10 Mbit/s line; an opening/jump moves ~0.75-0.9 MB (one
  proxy GOP per camera) instead of ~5-7.5 MB: on 20 Mbit/s roughly 0.5-0.8 s to all six pictures instead of 1.5 s
  (jump) / 2.3 s (open); the focused camera's full picture follows ~0.25 s later on top of the proxy. Decoding ~85-95
  Mpx/s instead of ~430 (60 fps copies) or ~240 ("col": the two HEVC 1440p streams are most of it) -> less heat/battery
  on the iPad and inside the Android "6 x 1080p30" guarantee. A 60 s back buffer of six proxies is ~35-40 MB instead of
  ~150-190 MB.
- **Cost.** More upload from the club (IVS warns of this): ~+1.4 Mbit/s for two sub streams; ~+3.2 Mbit/s for four
  detector proxies where the copies are 60 fps / 4 Mbit/s. NVENC: GeForce cards are limited to **8 concurrent encode
  sessions per system** (NVENC Application Note, SDK 12.2 **[search]**, https://docs.nvidia.com/video-technologies/video-codec-sdk/12.2/nvenc-application-note/index.html):
  4 copies + 4 proxies = 8, so check the court PC's driver/GPU before adding more NVENC jobs.

### 2. "Instant replay" opens a new page -> make it a seek in the players already on screen (YouTube Live DVR model)
- **Change.**
  - Fast path: live tiles keep >= 60 s behind the playhead (`BACK_BUFFER_S` 10 -> 60-70; affordable once the grid is
    proxies, ~35 MB on six), and "<- 10 / 30 / 60 s" seeks every tile back by the same court-clock amount, pauses the
    live steering, and plays from there. A YouTube-style bar over the last minute or two, and "LIVE" to go back.
  - The playlist window has to cover the rewind: MediaMTX `hlsSegmentCount` 7 -> ~70-130 ("Segments allow to seek ...
    doesn't influence latency"), or hand the same `<video>` elements over to the replay timeline (`/api/replay/...`) at
    the target moment, keeping the current frame on screen meanwhile. Check hls.js behaviour when the playhead sits
    behind a sliding window (it was not tested here). VPS RAM for a 70 s window at full quality on six cameras is
    ~180 MB [inference]; MediaMTX `hlsDirectory` keeps it on disk instead.
  - "Open in VAR console" (frame steps, Align, zoom, drawings) opens the console **at that moment** (`?at=`), i.e. "show
    me wherever I am". Longer term: live and replay become one page whose "LIVE" is just a position (YouTube).
- **Expected effect**: a rewind shows a picture within a frame or two and downloads nothing (data already in memory),
  instead of a page load (0.7-0.9 s on the LAN, ~2.3 s on 20 Mbit/s today); a rewind past the buffer costs one segment
  per camera inside the same page (~0.25 s LAN, ~0.4-0.6 s on 20 Mbit/s with proxies [inference]).
- **Caveat**: iPad ManagedMediaSource may evict back-buffered data under memory pressure (keep it small: proxies), so the
  fallback (one segment per camera) must stay.

### 3. The court PC's one-tap replay renders after the tap -> render at the event, then stop rendering on the click path at all (EVS model)
- **Step 1 (small):** start the replay of the newest call (what the "LAST CALL" card offers) as soon as its span is on
  disk (clips.py already waits `SETTLE` = 1 s), cancel it if a newer call supersedes it, and let the tap find a finished
  file. The frames were written seconds earlier and are most likely still in the OS file cache [inference: the measured
  1.5 s "in memory" vs 3-5 s "from the hard disk"], so the eager render is also the fast one. Same for a "moment" when
  ★ is pressed. Measure: a render started 3 s after the call vs 10 min after.
- **Step 2 (medium):** keep the already-encoded H.264 copy the court PC streams to the VAR site also on the local SSD (a
  `tee` of the same encode as fMP4, no second encode), cut the replay span with `-c copy` (milliseconds, no decode), and
  draw the ball, wall, BOX and call in the browser on a canvas synced with `requestVideoFrameCallback` -- the VAR site
  already draws the court PC's overlays this way. Show that at once; swap in the 120 fps drawn render when it is ready
  (start fast, upgrade later, as YouTube does with quality).
- **Expected effect**: tap -> playing in ~0.2-0.5 s on the club LAN with no spinner, instead of 1.5-5 s; no CPU spike
  during a game; the hard disk leaves the click path (Xeebra replays from a 5-drive SSD RAID; EVS clips are marks).

### 4. No pictures while dragging the scrubber -> storyboards / an I-frame track
- **Change.** One small JPEG/WebP per second per camera (from each GOP's keyframe; decoding keyframes only is a few
  percent of one core [inference]), ~160x90 (16:9) / 192x120 (16:10), packed into sprite sheets (e.g. 10x6 = 60 s per
  sheet, a few hundred KB), immutable caching. Show them under the finger while dragging (all shown cameras), fetch real
  video only on release or after ~200-250 ms of dwell. Apple requires this for scrubbing (1 fps dense I-frames);
  YouTube uses 160x90 sprite sheets.
- **Expected effect**: dragging shows the right picture at every position immediately, with ~0 video bytes; only the
  final position loads (one segment per camera). This closes HANDOVER §10 item 6 ("thumbnails while scrubbing").

### 5. Treat the focused camera as the priority and handle weak decoders like Meet/Zoom do (small)
- When a camera is maximized/zoomed, the others drop to the proxy or pause (LiveKit adaptive stream, Apple
  `networkResourcePriority`); in a fight for bandwidth the focused camera keeps its picture and the others give way.
- Decoder-limit handling: hls.js `capLevelOnFPSDrop: true` on tiles; Media Capabilities `decodingInfo({type:'media-source'})`
  for HEVC 1440p25 and H.264 800p60 before giving a device full streams (`smooth`/`powerEfficient` false -> proxies only,
  at most one or two full tiles); default to 4 angles on a referee tablet, like the NFL.
- **Expected effect**: no stalls/freezes from decoder overload on cheaper tablets and phones; the camera being judged
  never loses quality when the line gets busy.

### 6. Club tablets fetch every byte through the club's internet from a remote server -> an on-site edge (EVS/Hawk-Eye model, large)
- Venue systems record and serve on site (EVS servers, Xeebra, Hawk-Eye at the stadium) and only centralise over
  dedicated links. Our own measurements show what a LAN buys: replay opens in ~0.7-0.9 s and jumps in ~0.25 s on a LAN,
  ~2.3 s / ~1.5 s on 20 Mbit/s. Serving the club's tablets from a box at the club (the court PC already runs a local VAR
  for rehearsals; or the planned Pi "club box" with an SSD) and keeping the VPS for remote viewers and share links would
  give the tablets LAN numbers whatever the club's internet does, and the detector copies would not have to cross the
  internet twice. Large change; decide after 1-4.

### 7. Live latency: leave it; WebRTC only if sub-second live is ever required
- We are at ~2.5-4 s, = Apple's recommended LL-HLS (1 s parts x 3) and YouTube ultra-low (< 5 s). Do not go back to
  200 ms parts (we measured 5-6 requests/s per camera and more stalls; Apple itself now recommends 1 s parts).
- Meet/Teams-class sub-second live means WebRTC (MediaMTX WHEP is built in; detector H.264 has no B-frames, fine; the
  club H.265 needs Chrome 136+ with a hardware decoder or Safari 18+; a UDP port on the VPS; no DVR, so instant replay
  would have to come from the replay timeline). Low priority.

### 8. Epoch-lock the detector encoders (small)
- Force NVENC keyframes on wall-clock second boundaries (F1/MediaLive "epoch locking"), for the full copy and the proxy
  alike: the detector cameras' segments then start on the same court-clock instants, the proxy and full copy are
  switchable renditions, and a jump needs the same segment on every detector camera. Small gain in sync and switching
  smoothness; the NVR cannot be locked.

### 9. Measure on the device that matters
- HANDOVER §10: Safari/iPad untested. On an iPad 10th gen: dropped frames (`getVideoPlaybackQuality`) with six full vs
  six proxy tiles; ManagedMediaSource evictions (`bufferedchange`) with 10 s vs 60 s back buffers; whether +-20 % rate
  nudges stutter (timingsrc warns about iOS playbackRate); time from tap to picture for rewinds and swaps.
