/** Can this browser show a camera's pictures at all? The club's security cameras send H.265. Chrome, Edge, Safari and
 *  Firefox show it where the computer or the phone has a decoder for it; a browser without one was told nothing: the
 *  replay stood on a blurred preview for ever, the live page said "No signal" as if the camera were broken (2026-12-24).
 *  The pages ask here, and say it once over the pictures (components/cannot-show.tsx).
 *
 *  Found out in two ways:
 *  - beforehand: hls.js asks the browser for the format that the playlist or the first segment names, and gives up with an
 *    error of its own when the answer is no;
 *  - afterwards: a browser that said yes and then fails at the pictures, ERRORS times in a row without showing one. Not
 *    when this page has already shown a picture of the same format: then the browser can, and the trouble is another one
 *    (a damaged segment, more cameras at once than the device has decoders for).
 *  Never for good: the players go on trying, and the first picture takes it back.
 *
 *  Browser only: import it from client components. */

import type Hls from "hls.js";

const ERRORS = 3;
/** Time for hls.js to repair a picture error by itself (ms). */
const REPAIR_MS = 500;
/** The formats ("hvc1", "avc1") this page has shown a picture of. */
const seen = new Set<string>();
/** Picture errors in a row without a picture, per camera; Infinity when the browser itself said no. */
const failures = new Map<string, number>();

/** Whether this browser was found not to show the camera (`camera`: any name the player uses for it, see watchFormat). */
export function cannotShow(camera: string): boolean {
  return (failures.get(camera) ?? 0) >= ERRORS;
}

/** Watches one player of `camera` in `video`. Call it before the player's own error listener is added, so that
 *  `cannotShow` already knows when that one asks. `onStuck`: a picture error that hls.js did nothing about (it hears
 *  nothing of the one a Firefox without a decoder reports): the player has to. Returns what ends the watch. */
export function watchFormat(camera: string, video: HTMLVideoElement, hls: Hls, H: typeof Hls, onStuck: () => void): () => void {
  const { MANIFEST_INCOMPATIBLE_CODECS_ERROR, BUFFER_ADD_CODEC_ERROR } = H.ErrorDetails;
  let format = "";
  let repair: ReturnType<typeof setTimeout> | undefined;
  hls.on(H.Events.BUFFER_CODECS, (_e, tracks) => {
    format = (tracks.video ?? tracks.audiovideo)?.codec?.slice(0, 4) ?? "";
  });
  hls.on(H.Events.ERROR, (_e, data) => {
    // (the second one also when the device has no room for one more camera: that is another error's name)
    const no = data.details === MANIFEST_INCOMPATIBLE_CODECS_ERROR || (data.details === BUFFER_ADD_CODEC_ERROR && data.error.name === "NotSupportedError");
    if (no) failures.set(camera, Infinity);
  });
  const onPicture = () => {
    seen.add(format);
    failures.delete(camera);
  };
  const onError = () => {
    // 3 and 4: the pictures could not be decoded, or not be read at all (1 and 2: loading was ended or broke off)
    if ((video.error?.code ?? 0) < 3) return;
    if (!seen.has(format)) failures.set(camera, (failures.get(camera) ?? 0) + 1);
    clearTimeout(repair);
    repair = setTimeout(() => video.error && onStuck(), REPAIR_MS);
  };
  video.addEventListener("loadeddata", onPicture);
  video.addEventListener("error", onError);
  return () => {
    clearTimeout(repair);
    video.removeEventListener("loadeddata", onPicture);
    video.removeEventListener("error", onError);
  };
}

/** A saved clip (a plain file): is it the browser that refuses its pictures? Asked when it fails: the element gives the
 *  same error when the file did not come, so one byte of it is asked for. And asked when its first moment is there: the
 *  camera's sound is in the file too, and Chrome plays that alone, over a black picture. */
export async function refusesFile(video: HTMLVideoElement): Promise<boolean> {
  if (video.readyState >= 2) return video.videoWidth === 0;
  if ((video.error?.code ?? 0) < 3) return false;
  const res = await fetch(video.currentSrc, { headers: { Range: "bytes=0-0" } }).catch(() => null);
  return res?.status === 206;
}
