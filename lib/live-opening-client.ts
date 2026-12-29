import type Hls from "hls.js";
import type { HlsConfig, Loader, LoaderCallbacks, LoaderConfiguration, LoaderContext } from "hls.js";

/** What the first script of a live or replay page has asked for already (lib/live-opening.ts): the live lists' text; the pieces, and the
 *  replay's lists, on their way. */
type Held = { at: number; text: Partial<Record<string, string>>; media: Partial<Record<string, Promise<ArrayBuffer | null>>> };
declare global {
  interface Window { __padelOpening?: Held }
}

/** After this long (ms) the lists are old: a tile that starts later asks for its own. */
const FRESH_MS = 5000;

/** hls.js's settings that let it take the first lists and pieces from the page instead of asking for them. Each is given once; everything
 *  else, and one that did not come, goes to the server as before. */
export function openingLoaders(H: typeof Hls): Partial<HlsConfig> {
  const held = typeof window === "undefined" ? undefined : window.__padelOpening;
  if (!held || performance.now() - held.at > FRESH_MS) return {};
  const Base = H.DefaultConfig.loader as unknown as new (config: HlsConfig) => Loader<LoaderContext>;
  class FromPage extends Base {
    private gone = false;
    load(context: LoaderContext, config: LoaderConfiguration, callbacks: LoaderCallbacks<LoaderContext>) {
      const u = new URL(context.url, location.href), key = u.pathname + u.search;
      const text = held!.text[key], media = held!.media[key];
      if ((text === undefined && !media) || (text !== undefined && performance.now() - held!.at > FRESH_MS)) return super.load(context, config, callbacks);
      delete held!.text[key];
      delete held!.media[key];
      void Promise.resolve(text ?? media).then((data) => {
        if (this.gone) return;
        if (data == null) return super.load(context, config, callbacks);
        const list = context.responseType !== "arraybuffer", now = performance.now();
        const body = list && typeof data !== "string" ? new TextDecoder().decode(data) : data;
        const size = typeof body === "string" ? body.length : body.byteLength;
        // (a list's times are the download's own: hls.js reads from them how old it is. A piece counts as one from the browser's memory: how
        // fast the line is, the player learns from the next one)
        Object.assign(this.stats, { loaded: size, total: size });
        Object.assign(this.stats.loading, { start: list ? held!.at : now, first: list ? held!.at : now, end: now });
        // (the whole address, as a download has it: from a short one hls.js cannot ask the server to say when the next piece is there, and the
        // tiles then stood 0.7-1.4 s apart)
        callbacks.onSuccess({ url: u.href, data: body, code: 200 }, this.stats, context, null);
      });
    }
    abort() {
      this.gone = true;
      super.abort();
    }
    destroy() {
      this.gone = true;
      super.destroy();
    }
  }
  return { pLoader: FromPage as unknown as HlsConfig["pLoader"], fLoader: FromPage as unknown as HlsConfig["fLoader"] };
}
