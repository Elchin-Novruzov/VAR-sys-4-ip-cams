import { fetchHls } from "./mediamtx";
import { livePlan, partDelay, type Cadence } from "./live-transport";
import type { CameraConfig } from "./types";

/**
 * The live page's first downloads, known when its HTML is written (2026-12-29, the founder: "live streaming should load 30x faster").
 *
 * The first picture used to wait for a chain, one trip to this server after the other (80 ms each from Baku): the page, its scripts, the
 * camera's list, the list of its pieces, the header, the piece with the whole picture, then the 0.2 s pieces up to the moment shown, up to
 * ten of them: 1.6 to 2.4 s. This server stands beside the media server and reads both lists in a few milliseconds. So the page brings the
 * lists' text with it, and its first script (openingScript) asks for the header and all the pieces at once, before the page's own
 * scripts are here. lib/live-opening-client.ts hands them to hls.js, which asks as it always did.
 *
 * Everything is a guess that costs nothing when it misses: hls.js asks the server itself for whatever is not here.
 */
export type LiveOpening = {
  /** address -> the list's text */
  text: Record<string, string>;
  /** the headers and pieces to download now */
  media: string[];
};

/** Longer than this the page does not wait for the lists: it opens as before. */
const WAIT_MS = 250;

export const hlsUrl = (camera: string, file: string) => `/api/video/hls/${encodeURIComponent(camera)}/${file}`;

type Lists = { camera: CameraConfig; text: Record<string, string>; media: string; list: string; cadence: Cadence };

async function lists(camera: CameraConfig): Promise<Lists | null> {
  const read = async (file: string) => {
    const [name, search] = file.split("?");
    const res = await fetchHls(camera.path, name, search ? "?" + search : "");
    if (res.ok) return res.text();
    void res.body?.cancel().catch(() => {});
    return null;
  };
  const main = await read("index.m3u8");
  // (one quality: what our media server writes. Anything else is hls.js's to choose from)
  const uris = (main ?? "").split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  if (!main || uris.length !== 1 || /^[a-z]+:|^\//i.test(uris[0])) return null;
  const list = await read(uris[0]);
  if (!list) return null;
  const num = (re: RegExp) => Number(re.exec(list)?.[1] ?? 0);
  const cadence = {
    segment: num(/#EXT-X-TARGETDURATION:(\d+)/),
    partDelay: partDelay({
      canBlockReload: /CAN-BLOCK-RELOAD=YES/.test(list), partTarget: num(/PART-TARGET=([\d.]+)/), partHoldBack: num(/PART-HOLD-BACK=([\d.]+)/),
    }),
  };
  const media = hlsUrl(camera.path, uris[0]);
  return { camera, text: { [hlsUrl(camera.path, "index.m3u8")]: main, [media]: list }, media, list, cadence };
}

/** The header and the pieces from the last whole picture before `delay` seconds behind the newest one on. Empty: that picture lies in a
 *  part of the list that has no small pieces any more. */
export function openingPieces(list: string, delay: number): string[] {
  const map = /#EXT-X-MAP:.*?URI="([^"]+)"/.exec(list)?.[1];
  const parts: { uri: string; seconds: number; whole: boolean }[] = [];
  for (const line of list.split(/\r?\n/)) {
    if (!line.startsWith("#EXT-X-PART:")) continue;
    const uri = /URI="([^"]+)"/.exec(line)?.[1], seconds = Number(/DURATION=([\d.]+)/.exec(line)?.[1]);
    if (!uri || !(seconds > 0) || /GAP=YES|BYTERANGE/.test(line)) return [];
    parts.push({ uri, seconds, whole: /INDEPENDENT=YES/.test(line) });
  }
  let behind = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    behind += parts[i].seconds;
    if (behind >= delay && parts[i].whole) return map ? [map, ...parts.slice(i).map((p) => p.uri)] : [];
  }
  return [];
}

/** For the cameras the live page opens with. Null: nothing can be said, the page opens as before. Never throws. */
export async function liveOpening(cameras: CameraConfig[], offsets: Record<string, number>): Promise<LiveOpening | null> {
  try {
    const all = Promise.all(cameras.map((c) => lists(c).catch(() => null)));
    const got = await Promise.race([all, new Promise<null>((r) => setTimeout(r, WAIT_MS, null))]);
    const here = got?.filter((x) => x !== null) ?? [];
    if (!here.length) return null;
    // the same rule as the page's own (components/live-grid.tsx), so the pieces are the ones it will ask for
    const plan = livePlan(cameras, offsets, Object.fromEntries(here.map((x) => [x.camera.path, x.cadence])), true);
    if (!plan.parts) return null;
    return {
      text: Object.assign({}, ...here.map((x) => x.text)),
      media: here.flatMap((x) => openingPieces(x.list, plan.delay[x.camera.path]).map((uri) => new URL(uri, "http://x" + x.media)).map((u) => u.pathname + u.search)),
    };
  } catch {
    return null;
  }
}

/** The page's first script: asks for the pieces while the page's own scripts are still on their way. Only over HTTP/2 and up, where they
 *  travel side by side, and where the page uses the small pieces at all (preferParts). */
export function openingScript(o: LiveOpening): string {
  const data = JSON.stringify(o).replace(/</g, "\\u003c");
  return `(function(o){try{var n=performance.getEntriesByType("navigation")[0],c=navigator.connection||{};` +
    `if(!n||!/^h[23]/.test(n.nextHopProtocol)||c.saveData||/^(slow-)?[23]g$/.test(c.effectiveType||""))return;` +
    // (one that never comes is given up, and the player asks for it itself)
    `var a=window.AbortSignal&&AbortSignal.timeout?function(){return AbortSignal.timeout(15000)}:function(){};` +
    `var m=window.__padelOpening={at:n.responseStart,text:o.text,media:{}};` +
    `o.media.forEach(function(u){m.media[u]=fetch(u,{credentials:"same-origin",signal:a()}).then(function(r){return r.ok?r.arrayBuffer():null}).catch(function(){return null})})}catch(e){}})(${data})`;
}
