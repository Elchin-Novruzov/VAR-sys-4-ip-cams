# Browser side of fast start and seek with several videos at once

Research notes, 2026-12-12. Topic: what the browser does (hls.js / Shaka / dash.js settings, progressive
loading, preloading, WebCodecs, requestVideoFrameCallback, hardware decoders, MSE memory, HTTP/1.1 vs HTTP/2/3)
when six cameras must show a moment quickly, and what that means for the VAR replay and the court website.

Labels used below: **[primary]** = spec, vendor docs, player or browser source code read directly;
**[third-party]** = someone else's write-up; **[measured here]** = measured on this PC on 2026-12-12 (read-only);
**[inference]** = my reasoning from the above, not measured.

Read-only work: no repo file changed, no build, no browser, no server run. Downloaded source files sit in
`scratchpad/dl/` (hls.js v1.7.1 controllers, Shaka main, dash.js Settings.js, Chromium and WebKit files).

---

## 0. The numbers that set the floor (our own footage)

**[measured here]** Per-GOP byte statistics of the 4 Dec 2026 MediaMTX recordings
(`D:\padel_data\var_2026-12-04\...`, moof/trun parsed with `scratchpad/gop_sizes.py`, video track only):

| camera | codec, size, fps, bitrate | GOP | GOP bytes | IDR bytes (share) | bytes to show a random frame of the GOP |
|---|---|---|---|---|---|
| club `court1-north` | HEVC `hvc1` 2560x1440, 25 fps, 2.10 Mbit/s | 50 frames = 2 s | 524 KB | **350 KB (67 %)** | 83 % of the GOP (~435 KB) |
| detector `court1-det-local`, `-cam1`, `-pi3cam1` | H.264 `avc1` 1280x800, 60 fps, 4.00 Mbit/s | 60 frames = 1 s | 500 KB | **63-65 KB (13 %)** | 56 % of the GOP (~280 KB) |

So the first picture of a jump with six cameras (2 club + 4 detector) costs, before any lookahead:

| what is downloaded per camera | six cameras | at 20 Mbit/s | at 10 Mbit/s |
|---|---|---|---|
| the whole GOP (today) | 3.05 MB | 1.22 s | 2.44 s |
| IDR .. target frame only (exact frame) | ~2.0 MB | ~0.80 s | ~1.6 s |
| IDR only (the keyframe, up to 1-2 s from the target) | 0.96 MB | 0.38 s | 0.77 s |
| a small JPEG of the keyframe (est. 15-25 KB, 320-400 px wide) | ~0.1-0.15 MB | ~0.05 s + 1 RTT | ~0.1 s + 1 RTT |

[inference] Transfer time only (RTT, TCP slow start, decode, append not included). The team measured a paused
jump at 1.5-1.6 s and 4.2-5.0 MB on 20 Mbit/s (var-replay COMMIT_LOG 2026-12-11): the extra ~1.2-2 MB is the
paused lookahead (`AHEAD.paused = 1 s` always reaches into the next 1 s detector segment). On a LAN the same
jump is 0.25 s. **The floor on a shared 10-20 Mbit/s line is bytes; no player setting removes it. Only fewer
bytes before the first picture (thumbnails, keyframe-first, smaller tile renditions) or a closer server (LAN)
changes what the user feels.**

Viewer patience, for scale **[primary, Akamai/UMass study, 23 M views]**: viewers begin to abandon when a video
does not start within 2 s; beyond that each extra second adds ~5.8 % abandonment.
https://www.sciencedaily.com/releases/2012/11/121113134805.htm ,
https://groups.cs.umass.edu/ramesh/wp-content/uploads/sites/3/2019/12/Video-stream-quality-impacts-viewer-behavior-inferring-causality-using-quasi-experimental-designs.pdf

---

## 1. hls.js 1.x (we run 1.7.1, light build + one worker; latest is 1.7.5 of 2026-12-08)

Versions [primary, npm registry]: 1.7.0 2026-08-12, 1.7.1 2026-08-19, 1.7.4 2026-10-28, 1.7.5 2026-12-08.
`package.json` says `"hls.js": "^1.6.13"`, lockfile resolved 1.7.1.

### 1.1 Settings that matter for fast start and seek (defaults from docs/API.md and src/config.ts v1.7.1) [primary]
https://raw.githubusercontent.com/video-dev/hls.js/master/docs/API.md

- `maxBufferLength` 30 s: "If buffer length is/become less than this value, a new fragment will be loaded."
  Nothing in hls.js distinguishes paused from playing: the page must change it (we do, `setBudget`, read on the
  next 100 ms tick; `TICK_INTERVAL = 100` in stream-controller.ts).
- `maxMaxBufferLength` 600 s, `maxBufferSize` 60 MB. **Gotcha [primary, base-stream-controller.ts
  `getMaxBufferLength`]:** when the level has a bitrate, the lookahead is
  `min(max(8 * maxBufferSize / bitrate, maxBufferLength), maxMaxBufferLength)`. With 60 MB and 4 Mbit/s that is
  120 s, capped at our `maxMaxBufferLength` 40 s. Our 1 / 4 / 10 s budgets hold today only because a single media
  playlist gives the level `bitrate: 0` (playlist-loader.ts `singleLevel`), and `realBitrate` is only computed
  with `abrMaxWithRealBitrate` (default false; abr-controller.ts). **A multivariant playlist with BANDWIDTH (for
  renditions or I-frame variants) silently turns the budgets into 40 s** unless `maxBufferSize` is set near 0 or
  `maxMaxBufferLength` is moved with the budget.
- `backBufferLength` Infinity (Mux recommends 30 s generally, 10 s for live without DVR [third-party]
  https://mux.com/blog/an-hls-js-cautionary-tale-qoe-and-video-player-memory ); `frontBufferFlushThreshold`
  Infinity (ranges ahead of the playhead are kept: a VAR jumping back and forth keeps both places buffered).
- `maxBufferHole` 0.1 s; `nudgeOffset` 0.1 s, `nudgeMaxRetry` 3; `highBufferWatchdogPeriod` 2 s;
  `detectStallWithCurrentTimeMs` 1250 ms; `nudgeOnVideoHole` true.
- `maxFragLookUpTolerance` 0.25 s. [primary, `getFragmentAtPosition`] the tolerance is forced to 0 for a backward
  seek, near the end, **while the media is paused**, and before the start fragment, so paused VAR jumps load the
  exact segment. A *playing* forward jump landing in the last 0.25 s of a 1 s segment can pick the next segment
  (the gap controller then jumps ahead <= 0.25 s). Our EXTINF are exact, so ~1 frame (0.02) would be safe.
- `startFragPrefetch` false: "Start prefetching start fragment although media not attached yet."
  (stream-controller `doTickIdle` loads the start fragment without media when this is on): a preload hook.
- `startPosition` -1 / `hls.startLoad(pos)`; `startOnSegmentBoundary` false (live start alignment).
- `testBandwidth` true (only with `startLevel = -1` and several levels); `abrEwmaDefaultEstimate` 500 kbit/s;
  `maxStarvationDelay` 4 s and `maxLoadingDelay` 4 s (the ABR picks a level whose first fragment arrives within
  4 s: far too lenient if we ever want "start low after a jump").
- `progressive` false, "experimental" (see 1.4). `lowLatencyMode` true by default (we set false).
- `fragLoadPolicy`: TTFB 10 s, max load 120 s, 4 timeout retries, 6 error retries 1-8 s.
- `enableWorker` true / `workerPath`; `preferManagedMediaSource` **false** in 1.7.1 (MMS only when `MediaSource`
  is missing, i.e. iPhone iOS 17.1+; an iPad with iPadOS 17+ uses classic MSE).

### 1.2 What a seek does (src/controller/base-stream-controller.ts v1.7.1) [primary]
- `onMediaSeeking`: if a fragment is loading and the seek lands outside it, the load is aborted when the seek is
  past the fragment, or when the fragment "isn't nearly downloaded". `isFragmentNearlyDownloaded` used
  `bitsRemaining = stats.total - stats.loaded` (bytes) divided by a bits/s estimate: **the 150 ms threshold was
  really ~1.2 s, and with no Content-Length a backward seek never aborted** - fixed in 1.7.4 (PR #8097,
  https://github.com/video-dev/hls.js/pull/8097 ). Our segments do send Content-Length (lib/http.ts
  `immutableBytes`), and `CameraPlayer.seek` does its own stopLoad/startLoad, so we are not hurt by it now.
- The init segment and the media segment are requested **in parallel** (`Promise.all([fragmentLoader.load(frag),
  keyLoadingPromise, initDataPromise])`). Opening = playlist round trip, then init || segment.
- `stopLoad()` during a fragment load: in 1.7.1 the aborted load's error path set the state back to IDLE, so
  "2 fragment loads started after stopLoad()" on the next tick - fixed in 1.7.4 (PR #8125,
  https://github.com/video-dev/hls.js/pull/8125 ). Our console stops held followers and hidden tiles with
  `stopLoad()` (`setLoading(false)`), so this is on our path; [inference] in our flow the stray load mostly
  happens as one aborted request when a held follower is seeked on release.
- 1.7.4 also: "Load the start fragment again when its request is aborted before anything is buffered" (#8115),
  "Keep the timing of later progressive chunks of a segment" (#8058), "Do not wait for previously loaded playlist
  to reload on switch unless stale" (#8107). https://github.com/video-dev/hls.js/releases/tag/v1.7.4
- 1.7.5: "Keep the first fMP4 frame when seeking back to 0 after starting mid-stream in Chromium" (#8211),
  "Fix MediaSource.duration remaining Infinity on WebKit ..." (#8230), "Fix paused seeks never completing when
  they land in an unbuffered hole inside a partially buffered LL-HLS segment" (#8168).
  https://github.com/video-dev/hls.js/releases/tag/v1.7.5

### 1.3 Cost of six hls.js instances [primary, src/demux/inject-worker.ts v1.7.1]
- Instances with the same `workerPath` **share one transmux worker** (`workerStore[path].clientCount++`). Our six
  players share one worker (same blob URL from `hlsWorkerConfig()`).
- Per instance: a 100 ms tick, a live playlist reload timer (6 cameras x 1 reload / target duration 2 s =
  3 small requests/s with `_HLS_skip` deltas), event plumbing. [inference] Small next to decode and network.
- Live playlists without `#EXT-X-ENDLIST` are only "expired" after their whole window + a target duration
  (level-details.ts `expired`), so a stopped 4 h replay playlist does not force a reload before loading.

### 1.4 Progressive mode (showing data before the whole segment arrives) [primary]
- Uses the fetch loader and hands chunks to the demuxer as they arrive. **The fMP4 demuxer only releases data up
  to the start of the last complete `moof`** (`segmentValidRange` in utils/mp4-tools.ts needs >= 2 moofs;
  mp4demuxer.ts keeps the rest as `remainderData`). With our one moof+mdat per segment, progressive gives no
  earlier picture at all. To gain anything the server would have to emit several moof+mdat chunks per GOP
  (e.g. the IDR alone first, then P-frame chunks).
- Known problems: #6764 "Irregular fmp4 fragment durations with progressive" (fixed by #8058, 1.7.4, durations
  4.07/2.0/2.07/3.93 s became 6 s each in the PR's test) - very likely the "half-parsed segment's duration copied
  into the refreshed live playlist" that var-replay saw; #5697 multi-moof progressive regression **still open**;
  #7327 "loads too many chunks when seeking (progressive)"; #6054 frag not aborted on frequent seeks (fixed
  #6066); #8065 AES-128 broken (open). https://github.com/video-dev/hls.js/issues/6764 ,
  https://github.com/video-dev/hls.js/pull/8058 , https://github.com/video-dev/hls.js/issues/5697

### 1.5 ManagedMediaSource (Safari 17 macOS, iOS 17.1) [primary]
- WebKit fires `startstreaming` below 10 s buffered ahead and `endstreaming` at 30 s (WebKit
  UnifiedWebPreferences.yaml `ManagedMediaSourceLowThreshold` 10, `...HighThreshold` 30;
  https://bugs.webkit.org/show_bug.cgi?id=253295 ). The UA may evict any time (`bufferedchange`).
- hls.js pauses buffering on `endstreaming` (not while seeking) and resumes on `startstreaming` and on every
  `seeking` - a workaround for WebKit bug 321919 ("startstreaming is not emitted when seeking", fixed in WebKit
  2026-08-17, release not named): https://bugs.webkit.org/show_bug.cgi?id=321919 . Our budgets stay far below
  30 s, so `endstreaming` should not fire for us.
- Browser support [primary, MDN browser-compat-data]: ManagedMediaSource Safari 17, iOS 17.1, not Chrome/Firefox.

### 1.6 I-frame / trick-play API in hls.js 1.7 (full build only; our light build leaves it out) [primary]
- `hls.iframeVariants`, `hls.createIFramePlayer()` (a second `<video>` that buffers only I-frames, `loadMediaAt
  (time)`), and **`hls.createImageIFramePlayer()`**: "load JPEG keyframes from fMP4 I-Frame segments without
  requiring MSE or a `<video>` element. This is useful for thumbnail previews or trick-play, especially on devices
  limited to a single video decoder." It renders the `mdat` JPEG into an `<img>` as a blob URL
  (image-iframe-stream-controller.ts). `iframeCacheLimit` 2 MB. A newer `loadMediaAt` cancels a pending one.
- Needs a multivariant playlist with `#EXT-X-I-FRAME-STREAM-INF` (image variant: `CODECS="mjpg"`). Present in
  1.7.1 (src/hls.ts `createImageIFramePlayer`).

---

## 2. Shaka Player and dash.js (for comparison; what they tune)

**Shaka (lib/util/player_configuration.js, externs/shaka/player.js, main branch) [primary]**
- `rebufferingGoal` 0, `bufferingGoal` 10, `bufferBehind` 30, `evictionGoal` 1, `gapDetectionThreshold` 0.5,
  `stallThreshold` 1 s / `stallSkip` 0.1 s, `startAtSegmentBoundary` false, `segmentPrefetchLimit` 1 (2 in LL),
  `updateIntervalSeconds` 1 (0.1 in LL).
- `inaccurateManifestTolerance` **2 s** by default ("If we are within 2 seconds of the start of a live segment,
  fetch the previous one"): an extra segment per seek near a boundary unless set to 0 (the LL default) when the
  manifest times are exact.
- On a seek to an unbuffered time, `StreamingEngine.seeked()` **clears that stream's whole buffer** and aborts the
  operation in progress (`forceClearBuffer_`) - unlike hls.js, which keeps other ranges. For a VAR rocking between
  two moments hls.js's behaviour is the better one.
- `player.preload(uri, startTime)`: loads the manifest and init segment, and for VOD "the one [segment]
  containing that position"; for live only the init. "Intended for reducing start-time latency".
  https://github.com/shaka-project/shaka-player/blob/main/lib/player.js

**dash.js (src/core/Settings.js, development) [primary]**
- `bufferTimeDefault` 18 s, `bufferTimeAtTopQuality` 30 s (60 long form), `bufferToKeep` 20 s,
  `bufferPruningInterval` 10 s, `fastSwitchEnabled` null (= on for non-low-latency: after an up-switch the new
  quality is appended near current time, "current time + (1.5 * fragment duration)"), `initialBufferLevel` NaN,
  `smallGapLimit` 1.5 s, `jumpGaps`/`jumpLargeGaps` true, `avoidCurrentTimeRangePruning` false.
  https://github.com/Dash-Industry-Forum/dash.js/blob/development/src/core/Settings.js

None of the three has a separate "paused" buffer goal: every player that keeps paused downloads small does it
the way we do (changing the goal from the page).

---

## 3. Showing a frame before the whole segment arrives

- **LL-HLS parts** [primary, Apple HLS Authoring Spec]: recommended part target 1 s, at least 3x P95 RTT;
  PART-HOLD-BACK >= 3x part target. hls.js loads parts only near the live edge (`shouldLoadParts`), not for a
  random jump 3 minutes back in a 4 h timeline.
  https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices
- **CMAF chunks over chunked transfer**: each chunk is a moof+mdat; a player that parses chunks as they stream in
  can append the IDR chunk first. hls.js does this only in progressive mode and only up to the last complete moof
  (section 1.4).
- **Byte ranges / I-frame playlists** [primary, Apple spec]: 6.1 "I-frame playlists MUST be provided to support
  scrubbing and scanning UI"; 6.2 "one frame per second dense I-frame renditions"; 6.3 the I-frames of the normal
  content MAY be used; 6.10 fMP4 I-frame segments must include their moof; 6.17 + appendix: I-frames MAY be
  `mjpg` image sequences, "400 pixels wide", "one key-frame every 1 to 2 seconds"; visionOS thumbnails 160 px
  high. Also 1.13 "Key frames (IDRs) SHOULD be present every two seconds", 7.4 segments start with an IDR,
  7.5 target duration 6 s.
- **Roku / AWS MediaLive "Image Media Playlist" (EXT-X-IMAGE-STREAM-INF, EXT-X-IMAGES-ONLY)** [primary]: "a series
  of JPEG files, one file for every video segment". https://docs.aws.amazon.com/medialive/latest/ug/trick-play-roku.html
- **YouTube** uses JPEG sprite sheets ("storyboards", several levels, `width#height#count#cols#rows`) for the scrub
  preview [third-party, yt-dlp parser `_extract_storyboard`]:
  https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/youtube/_video.py
- **Our server can already cut any frame range that starts on a keyframe** [primary, var-replay
  lib/recordings.ts `segment(name, from, to)`: requires `s.sync[from]`, `to - from <= MAX_SEGMENT_SAMPLES`]:
  `seg/<file>/<g>-<g+1>.m4s` = the IDR alone (65 KB / 350 KB), `seg/<file>/<g>-<t+1>.m4s` = exactly up to the
  target frame. No server change is needed to experiment with keyframe-first or exact partial GOPs.
- **Safari and progressive MP4 without MSE** [primary, Apple Safari Web Content Guide]: "HTTP servers hosting media
  files for iOS must support byte-range requests". A growing, chunked MP4 played by `<video src>` is a Chrome-only
  trick; on iPad stream fragments into MSE instead.
  https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/CreatingVideoforSafarioniPhone/CreatingVideoforSafarioniPhone.html

---

## 4. Preloading before the click

- web.dev [primary, Google]: MSE ignores the `preload` attribute; preload the first segment with
  `<link rel="preload" as="fetch">` and fetch the same URL for MSE: "If video is preloaded already, fetch will
  return immediately a response from the browser cache"; only for small files (< 5 MB); mind Data Saver / cellular.
  https://web.dev/articles/fast-playback-with-preload
- React 19 `preload(href, { as: "fetch", crossOrigin, fetchPriority })` emits the same hint from a Server Component
  or an event handler; `crossOrigin` is required for `fetch` [primary, react.dev preload.md].
  https://react.dev/reference/react-dom/preload
- Our segments and inits are immutable and cacheable: `Cache-Control: private, max-age=86400, immutable` with
  Content-Length (lib/http.ts `immutableBytes`) [primary]. So a `fetch(url, {priority: "low"})` on hover or
  pointerdown warms the HTTP cache for the hls.js request that follows.
- hls.js `startFragPrefetch` (start fragment before `attachMedia`) and Shaka `preload()` are the players' own
  preload hooks (sections 1.1, 2).
- The live page already prefetches the replay route's code 3 s after its first picture (`REPLAY_PREFETCH_MS`),
  not its media; "Instant replay" is a Next `<Link>` to `/courts/<slug>?back=10|30|60`, a new set of players.

---

## 5. WebCodecs for frame-accurate instant scrubbing (what editors do, and the cost)

- Support [third-party aggregation of MDN data, caniuse]: Chrome/Edge 94+, Firefox 130+ desktop (not Android),
  Safari 16.4-18.x partial (video interfaces), full in 26. https://caniuse.com/webcodecs
- Mechanics [primary, MDN]: a decoder must start at a key frame; "seeking to a specific timestamp requires finding
  the nearest preceding key frame and decoding every frame in order up to the target".
  https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Video_processing_concepts
- Kapwing [primary case study, web.dev]: frame extraction through `<video>` "wasn't reliable and we often saw
  degraded app responsiveness"; moved to WebCodecs; "We can't cache every potential thumbnail on load, so quick
  decode on timeline pan/zoom is critical"; 90 % of media requests served locally (IndexedDB).
  https://web.dev/case-studies/kapwing . Clipchamp (W3C 2021 talk): adopted WebCodecs in its in-browser editor,
  had to split synchronous FFmpeg into per-frame async calls; asked for HEVC decode.
  https://www.w3.org/2021/03/media-production-workshop/talks/soeren-balko-clipchamp-webcodecs.html
- Chrome WebCodecs team (Dale Curtis, HN 2023) [primary person, informal]: on Android "frames only work in
  sequential order since they must be released to an output texture"; "we're at the mercy of hardware decode
  implementations"; `optimizeForLatency` may help; feed inputs one by one until you get the outputs you need.
  https://news.ycombinator.com/item?id=38071823
- HEVC in Safari WebCodecs: `isConfigSupported` has returned true while decoding failed (WebKit bug 262950); treat
  it as a hint [primary bug]. https://bugs.webkit.org/show_bug.cgi?id=262950
- Memory [inference from frame sizes]: a decoded 1280x800 NV12 frame is 1.5 MB, 2560x1440 is 5.5 MB; caching one
  second of one 60 fps detector camera is ~92 MB. Editors get "instant" scrubbing from **local** files plus
  decoded-frame caches; our bottleneck is bytes over the network, which WebCodecs does not reduce.
- Cost for us [inference]: own demux (easy: one moof+mdat per segment), own clock / sync / canvas rendering for six
  streams, frame lifetime (`close()`), a hardware decoder session per camera like `<video>`, a fallback for older
  Safari, and HEVC uncertainty on iPad. Worth it only for a narrow job (decode the IDR-only segment into a canvas
  for a keyframe peek, or a decoded-frame ring for back-stepping on the focused camera).

## 6. requestVideoFrameCallback [primary]
- Spec https://wicg.github.io/video-rvfc/ : fires "the next time a frame is presented to the compositor", before
  rAF callbacks; best effort ("can occasionally be fired one v-sync late"); rate = min(video fps, display rate);
  metadata `mediaTime`, `presentedFrames`, `expectedDisplayTime`, `processingDuration`.
- Support: Chrome/Edge 83, Safari 15.4 (macOS and iOS), Firefox 132 (MDN BCD via caniuse).
- We already use it for `frameTime`. It is also the right clock for "time to first picture" telemetry.

---

## 7. Hardware decoders and several videos at once

- **Decode load of our grid [inference]:** 2 x (2560x1440x25) + 4 x (1280x800x60) = 184 + 246 = **430 Mpx/s**,
  ~0.86 of one 4K60 stream (498 Mpx/s); doubles at 2x speed. Fine for an iPad A14 or a recent PC (to be checked on
  the device); marginal for mid-range Android SoCs rated around 4K30 (~250 Mpx/s).
- **Chrome per-page player cap** [primary, Chromium review + reports]: creation blocked past 75 players per frame
  (desktop) / 40 (mobile) since 2021 (later reported raised to 1000 for a while) - not our problem with six.
  https://groups.google.com/a/chromium.org/g/feature-media-reviews/c/ej_x3Ovqltw
- **Chrome idle suspend** [primary, Chromium source, main branch]:
  `content/renderer/media/renderer_web_media_player_delegate.cc`: `idle_timeout_ = 15 s`, checked every 5 s; with
  more than 8 idle players (2 on low-end devices) cleanup is immediate. `IsIdleMediaSuspendEnabled()` returns true
  by default. `web_media_player_impl.cc`: a paused, stale player is suspended (`idle_suspended = can_auto_suspend &&
  is_stale && paused_ && !seeking_ && !fullscreen && !needs_first_frame_`) unless it is "the dominant visible
  content" or full screen; resuming means `pipeline_controller_->Resume()` (decoders re-created, re-seek,
  preroll). "We do not treat playback_rate_ == 0 as paused." [inference] So a grid tile paused 15-20 s pays a
  pipeline resume on the next step/jump/play; cost not measured here (chrome://media-internals shows it).
- **Chrome decoder caps**: VA-API (Linux/ChromeOS) max 16 concurrent decoders (10 on some boards) [primary
  commit https://chromium.googlesource.com/chromium/src/+/c74bb01a2889afdfdd1e06f0144fb7b02e2e00a2 ]; Windows uses
  D3D11VideoDecoder, no documented count cap (DXVA fallback on blocked GPUs) [primary, chromium media-dev list].
  Android: `MediaCodecInfo.CodecCapabilities.getMaxSupportedInstances()` "is a hint for an upper bound ... the
  actual number ... may be less as it depends on the available resources at time of use" [primary, Android docs].
- **iPad / Safari**: no authoritative published count of concurrent decodes; Apple's iPad (10th gen) spec lists
  A14, HEVC and H.264, no limits (https://support.apple.com/en-us/111840 ). The only number found is a 2012 blog
  ("4") - obsolete. Test on the club iPad with six tiles and `getVideoPlaybackQuality()`.
- **HEVC (club cameras)**: Chrome 107+ decodes HEVC with a hardware decoder; on Windows/Linux there is no software
  fallback [third-party but widely cited: https://github.com/StaZhu/enable-chromium-hevc-hardware-decoding ,
  https://www.streamingmedia.com/Articles/Editorial/Featured-Articles/Google-Chrome-Plays-HEVC-What-Does-it-Mean-155572.aspx ].
  Chrome on Windows uses D3D11VA and needs nothing installed; Edge needs the HEVC Video Extension; GPUs from
  Intel HD4400/HD515, NVIDIA GTX645/GT635, AMD RX460 up; Android 5+. Firefox on Windows: HEVC by default from
  about Fx133-134 via Media Foundation with a hardware decoder (Mozilla bug tracker, HEVC meta bug
  https://bugzilla.mozilla.org/show_bug.cgi?id=1842838 and related; some Windows installs need the HEVC Video
  Extension). Safari:
  HEVC in MSE on macOS/iPadOS with hardware. A PC without HEVC hardware shows the club tiles black or errors.

## 8. MSE / ManagedMediaSource memory limits

- Chrome [primary, media/base/demuxer_memory_limit.h]: per SourceBuffer video 150 MB default, 80 MB medium,
  30 MB low-end, 15 MB on <=512 MB Android Go; audio 12 / 5 / 2 / 1 MB.
- WebKit [primary, Source/WebCore/page/cocoa/SettingsBaseCocoa.mm]: **iOS family 165 MB per SourceBuffer**
  ("lower memory limits, enforced by jetsam ... roughly half the limit on macOS"), macOS 304 MB; split 90 % video /
  10 % audio (SourceBuffer.cpp). Safari often evicts instead of throwing QuotaExceededError
  (https://developer.chrome.com/blog/quotaexceedederror ).
- Our budget [inference]: detector 0.5 MB/s, club 0.26 MB/s; leader 30 s back + 10 s ahead = 20 MB, a detector
  follower ~12 MB, a club camera ~6 MB: ~70 MB for six cameras. Within the per-buffer caps; on iPad the whole
  tab's memory (jetsam) is the real limit, which is why 60 s each (~180 MB) was too much.

## 9. Connections: HTTP/1.1, HTTP/2, HTTP/3, priorities

- Chromium [primary, net/socket/client_socket_pool_manager.cc]: 6 connections per host for HTTP/1.1 (255 for
  WebSockets), 256 per pool. MDN: over HTTP/1.x each EventSource holds one of the 6 per browser+domain, across all
  tabs; over HTTP/2 the stream limit is negotiated (default 100). https://developer.mozilla.org/en-US/docs/Web/API/EventSource
- **[measured here]** The VAR site negotiates **h2** (TLS 1.3 ALPN) and advertises **`Alt-Svc: h3=":443";
  ma=2592000`** (Caddy). Whether UDP 443 reaches Caddy was not tested. The court website on the LAN is uvicorn,
  HTTP/1.1, and its pages hold an EventSource (`/api/events`, app.js and watch.js).
- HTTP/2 prioritisation differs per browser [third-party, Cloudflare 2019]: Chrome = ordered list (one resource
  completes before the next of the same priority), **Safari = parallel, bandwidth split by weight**, Firefox =
  groups, old Edge = none. https://blog.cloudflare.com/better-http-2-prioritization-for-a-faster-web/
  Go's x/net HTTP/2 server switched its default to round-robin (golang/go#58804), the bundled net/http kept the
  priority scheduler for a while (golang/go#64216): what Caddy 2.6.2 (our server) does is version-dependent and
  unverified here. [inference] On an iPad, six segment requests sent together finish together.
- `fetch(..., { priority })` [primary, MDN BCD]: Chrome 101, Firefox 132, Safari 17.2. hls.js's default loader is
  XHR (no priority hint).
- QUIC/HTTP/3 [primary]: Google, SIGCOMM 2017: YouTube rebuffer rate -18.0 % desktop, -15.3 % mobile
  (https://research.google/pubs/the-quic-transport-protocol-design-and-internet-scale-deployment/ ); Meta 2020:
  video stalls -20 %, mean time between rebuffers +22 % (https://engineering.fb.com/networking-traffic/how-facebook-is-bringing-quic-to-billions/ ).

## 10. Grids in video conferencing (Meet / Teams / Jitsi): small tiles get small streams

- Jitsi team (webrtcHacks): thumbnails get the sender's lowest simulcast layer, the stage gets the high one; "Last
  N" stops forwarding video that is not shown [third-party, from the Jitsi engineers]
  https://webrtchacks.com/suspending-simulcast-streams/
- Cloudflare RealtimeKit [primary docs]: simulcast "for example, 720p, 360p, and 180p"; "The SFU selects the best
  layer for each receiver based on available bandwidth and tile size"; 240p at 24 fps = 130-520 kbit/s per tile,
  15 tiles 1.9-7.8 Mbit/s. https://developers.cloudflare.com/realtime/realtimekit/best-practices/video-and-simulcast/

---

## 11. Where our system stands against all this

What already matches best practice: one GOP per segment; IDR-starting independent segments; immutable segment
caching with Content-Length; a paused budget set from the page; leader-first loading after a jump; followers that
settle before they download; the shared worker; small back buffers; h2 in front.

What is still off, in the order the user feels it:
1. **Every tile waits for full-quality bytes before it shows anything.** Six cameras need ~3 MB for a first
   picture; YouTube/Netflix/Apple show a thumbnail or a low rendition first, and conferencing grids never send a
   full stream to a small tile.
2. **Scrubbing seeks the real videos** instead of showing keyframe images (YouTube storyboards, Apple I-frame
   playlists, Roku/AWS image playlists all exist for exactly this).
3. **Instant replay is a page change** with new players, although the live tiles already hold the last ~10 s.
4. **The court website's one-tap replay renders the whole MP4 first** (faststart rewrite), then polls every
   700 ms, then the `<video>` starts loading.
5. Smaller items: hls.js 1.7.1 lacks fixes on paths we use; the paused lookahead pulls a second GOP per detector;
   Chrome suspends paused grid tiles after 15 s; HTTP/3 may be advertised but blocked; HEVC tiles depend on GPU
   support; no field telemetry of how long tablets at the club really wait.

---

## 12. What this means for our system (concrete changes, expected effect)

Numbers marked "est." are arithmetic from section 0, not measurements of a built change.

1. **Keyframe thumbnails for every segment (the YouTube storyboard / Apple I-frame / Roku image-playlist pattern).**
   One small JPEG per GOP (1 s detectors, 2 s club), 320-400 px wide, made from the IDR only (`ffmpeg -skip_frame
   nokey`; one 1440p HEVC IDR every 2 s per club camera and one 800p H.264 IDR per second per detector: a few % of
   one core, est.), served immutable. The page uses them (a) **in every tile while the scrubber is dragged**, with
   no video seeks until the finger settles, (b) **the instant a jump or the opening starts**, as the tile's picture
   until rVFC reports the exact frame (label it as the keyframe's time). Optionally as a standards path: a
   multivariant playlist with `#EXT-X-I-FRAME-STREAM-INF:CODECS="mjpg"` played by hls.js's
   `createImageIFramePlayer()` (full build; draws into an `<img>`, needs no MSE and no extra decoder - important on
   an iPad already decoding six streams). Effect (est.): a picture in every tile ~0.1 s after a jump on 20 Mbit/s
   (~0.1 MB instead of 3 MB), and a scrubber that follows the finger like YouTube's. Effort: medium.

2. **Grid tiles at tile size, full quality only where someone looks (start-low / simulcast pattern).** A second,
   small stream per camera (detectors: a second NVENC output on the court PC, e.g. 640x400; club: the NVR's sub
   stream) for the grid; the maximized, zoomed or frame-stepped camera switches to the full stream. If built as
   hls.js levels, keep the budgets authoritative (`maxBufferSize` ~0 or `maxMaxBufferLength` = budget: the
   `getMaxBufferLength` gotcha in 1.1) and either align keyframes or treat the two as separate players with a
   crossfade. Effect (est.): six playing tiles ~3-5 Mbit/s instead of 21-25 (no stalls on 10 Mbit/s); a jump's
   first pictures ~0.4-0.6 MB instead of ~3 MB (~0.2-0.3 s on 20 Mbit/s); decode load ~70-90 Mpx/s instead of
   430 (phones, iPads, 2x speed). Effort: large.

3. **Instant replay in place on the live page.** For "10 s", seek the six live `<video>` elements back inside their
   own buffer (raise `BACK_BUFFER_S` from 10 to 20-30 s, ~76 MB for 30 s on six cameras, est.); pause the live sync
   steering meanwhile; go to the replay page only for older moments or "for anything disputed". hls.js leaves the
   MediaSource duration at the playlist end (`liveDurationInfinity: false`), so buffered back-buffer positions are
   seekable. Effect: the moment the user just watched is back on screen in ~0.1-0.3 s with zero bytes, instead of a
   page change and ~2.3 s on 20 Mbit/s - the "show me wherever I am" request. Effort: medium.

4. **Start the replay's downloads before the click / during hydration.** (a) In the replay page's server component,
   `preload(initUrl and openingSegmentUrl, { as: "fetch", crossOrigin: "anonymous" })` for each shown camera (the
   server already computes the opening moment and the epochs for `initialState`); (b) on pointerdown or hover of
   "Instant replay 30 s / 60 s" and of a point in the points strip, `fetch(url, { priority: "low" })` the
   segments (or thumbnails) of that moment into the HTTP cache. Effect: the media download overlaps the page's own
   JavaScript download, parse and hydration (hls.js alone sat 0.3-0.45 s in that gap before the team's 2026-12-10
   fix) and the 100-300 ms between touch and click; est. 0.2-0.5 s off a cold open. Effort: small to medium.

5. **Upgrade hls.js 1.7.1 -> 1.7.5 (pin it).** Fixes on paths we use: `stopLoad()` during a load restarting loads
   (#8125: our held followers and hidden tiles), backward-seek abort units (#8097), start fragment aborted before
   buffering (#8115), progressive chunk timing (#8058), first fMP4 frame on seek in Chromium (#8211), WebKit
   duration (#8230). Effect: fewer stray and aborted requests competing with the picture being waited for, more
   robust seeking; re-measure bytes per jump with the existing check scripts. Effort: small.

6. **Paused lookahead only where it pays.** With 1 s detector segments `AHEAD.paused = 1 s` almost always fetches the
   next GOP (~0.5 MB per detector per paused jump; ~1.2-2 MB of the measured 4.2-5.0 MB). Fetch it for the focused
   camera, or when a frame step reaches the last ~0.3 s, or on Play. Effect (est.): ~35-40 % fewer bytes per paused
   jump, so the next jump does not queue behind the previous lookahead. Effort: small.

7. **On iPad, release followers one at a time.** Safari splits HTTP/2 bandwidth between parallel streams, so five
   followers released together all finish at the end. A small queue (focused camera, then the other angle of the
   same end, ...) makes pictures appear one by one; total time unchanged. Effect (inference, verify on the iPad):
   the second picture at ~1/5 of the follower time instead of at its end. Effort: small.

8. **Scrub without seeking the videos; keyframe-only while moving.** With thumbnails (item 1) show images during a
   drag; without them, seek to segment starts (= IDRs, decode one frame), or `fastSeek()` where it exists (Safari 8+,
   Firefox 31+, not Chrome), and do the exact seek when the finger stops. Aborted XHRs still waste the bytes
   already in flight. Effect: a drag that keeps up with the finger and leaves the line free. Effort: small.

9. **Measure, then defeat, Chrome's idle suspend of paused tiles.** After 15-20 s paused, non-dominant grid tiles are
   suspended and the next step/jump/play re-creates their decoders. Check chrome://media-internals on the club
   devices; if it costs > ~100 ms, either "pause" by `playbackRate = 0` (Chrome does not count it as paused; check
   Safari and hls.js stall detection) or wake the pipelines on `pointerdown` of the bar and Play. Effect: removes a
   resume delay on the first action after a long look at a paused frame (the typical VAR moment), mainly on
   Android/Chrome. Effort: small.

10. **Make sure HTTP/3 really works.** Caddy advertises h3; open UDP 443 at the VPS firewall/provider if it is closed
    and confirm "h3" in DevTools' Protocol column. Effect: QUIC cut YouTube rebuffers 15-18 % and Meta's video
    stalls 20 %; no TCP head-of-line blocking for six parallel streams on club Wi-Fi. (TCP slow-start-after-idle on
    the VPS, HANDOVER §10.3, also hits a jump after a long pause.) Effort: small.

11. **Ask the network for the right order.** A ~50-line fetch-based hls.js loader that sends `priority: "high"` for a
    jump's or opening's segment and `"low"` for lookahead (Chrome 101+, Safari 17.2+, Firefox 132+). Effect depends
    on the server honouring priorities (unverified for Caddy 2.6.2); measure before keeping. Effort: small.

12. **Field telemetry, like every big platform keeps.** Per camera: open -> first frame and jump -> exact frame (rVFC
    `presentedFrames`/`mediaTime`), stalls, `getVideoPlaybackQuality().droppedVideoFrames`, the protocol
    (`PerformanceResourceTiming.nextHopProtocol`), `navigator.connection.downlink` where present; post to the server
    in batches. Effect: the owner's "I can feel it" becomes numbers from the club tablets, and each change above can
    be judged on the real line. Effort: small.

13. **Decoder budget and HEVC fallback.** Check `MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L150.90"')`
    up front and say clearly when the club cameras cannot play (or use the H.264 sub stream of item 2); when
    dropped frames climb or speed > 1x, keep only the focused camera playing. Effect: no unexplained black club
    tiles on PCs without HEVC hardware; smooth play on mid-range devices. Effort: small to medium.

14. **Court website one-tap replay.** (a) Replace the 700 ms poll loop (`showReplay` in court_web/static/app.js) by a
    "ready" event on the existing `/api/events` stream or a long-poll: est. -0.35 s on average. (b) Encode fragmented
    MP4 and stream it while rendering (fetch + MSE / ManagedMediaSource on iPhone; Safari will not play a growing
    MP4 through `<video src>`), so slow motion starts when the first fragment exists instead of after the whole
    render and the faststart rewrite: est. from 1.5-5 s to well under 1 s if the renderer emits frames in order.
    (c) Pre-render the newest call's replay as soon as the call arrives when the PC is under its CPU limit, so the
    tap shows it at once. On the LAN the site is HTTP/1.1: each open tab holds one of the browser's six connections
    with its EventSource. Effort: (a) small, (b) medium, (c) small to medium.

15. **Not now:** hls.js `progressive: true` (no gain with one moof per segment; multi-moof progressive had timing bugs
    until 1.7.4 and #5697 is still open) and a WebCodecs player (the bottleneck is bytes, not decoding; six decoded
    frame caches do not fit an iPad). Revisit WebCodecs only for a one-off keyframe peek or a focused-camera
    back-step cache.
