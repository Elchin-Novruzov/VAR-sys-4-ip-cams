"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Download, Loader2, Share2 } from "lucide-react";
import { useT } from "@/lib/i18n/client";

/** More than this is not put through the phone's memory to be shared: it is downloaded. */
const SHARE_MAX = 160e6;

/** Two buttons under a video that is made for a phone: Share (the phone's own sheet: WhatsApp, Instagram, and on an iPhone "Save Video") and
 *  Download. `url`: the video, `&download=1` behind it is the file. Under a point, under a chosen part (components/game-videos.tsx) and under a
 *  saved clip. While the video is fetched the button says how far it is and nothing more: a sentence there pushed the page wider, and nobody saw
 *  that it wants a second tap (2026-12-26). */
export function ShareVideo({ url, bytes, main = false, className = "gv-acts" }: { url: string; bytes: number; main?: boolean; className?: string }) {
  const t = useT();
  const canShare = useCanShare() && bytes < SHARE_MAX;
  const [say, setSay] = useState<{ key: "gm.getting" | "gm.tap"; p: number } | null>(null);
  const file = useRef<File | null>(null);
  const save = useRef<HTMLAnchorElement>(null);
  const gone = useRef<AbortController | null>(null);
  useEffect(() => () => gone.current?.abort(), []);

  const send = async () => {
    try {
      await navigator.share({ files: [file.current!] });
      setSay(null);
    } catch (e) {
      const why = (e as Error).name;
      // (a phone that wants a fresh tap for its sheet gets one; closed without sending: nothing to do)
      setSay(why === "NotAllowedError" ? { key: "gm.tap", p: 100 } : null);
      if (!["NotAllowedError", "AbortError"].includes(why)) save.current?.click();
    }
  };
  const share = async () => {
    if (file.current) return send();
    if (gone.current) return;
    const stop = (gone.current = new AbortController());
    setSay({ key: "gm.getting", p: 0 });
    try {
      const r = await fetch(url, { signal: stop.signal });
      if (!r.ok || !r.body) throw new Error("gone");
      const all = Number(r.headers.get("Content-Length")) || bytes;
      const name = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "padel.mp4";
      const parts: BlobPart[] = [];
      const from = r.body.getReader();
      for (let got = 0; ; ) {
        const { done, value } = await from.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        setSay({ key: "gm.getting", p: Math.min(99, Math.round((100 * got) / all)) });
      }
      file.current = new File(parts, name, { type: "video/mp4" });
      gone.current = null;
      await send();
    } catch {
      gone.current = null;
      if (stop.signal.aborted) return;
      setSay(null);
      save.current?.click();
    }
  };
  // an iPhone keeps a video among its photos only by way of the share sheet; everywhere else Download is the short way
  const shareFirst = useIphone() && canShare;
  const lime = (first: boolean) => (main && first ? " btn-accent" : "");
  return (
    <div className={`${className}${main ? " is-main" : ""}${shareFirst ? "" : " is-turned"}`}>
      {canShare && (
        <button type="button" className={`btn${lime(shareFirst)}`} onClick={share}>
          {say?.key === "gm.getting" ? <Loader2 className="icon animate-spin" aria-hidden /> : <Share2 className="icon" aria-hidden />}
          <span className="tabular-nums" aria-live="polite">{say ? t(say.key, { p: say.p }) : t("gm.share")}</span>
        </button>
      )}
      <a ref={save} className={`btn${lime(!shareFirst)}`} href={`${url}&download=1`} download>
        <Download className="icon" aria-hidden />
        {t("gm.download")}
      </a>
    </div>
  );
}

const never = () => () => {};
function useCanShare(): boolean {
  return useSyncExternalStore(never, sharesFiles, () => false);
}
let shares: boolean | undefined;
function sharesFiles(): boolean {
  if (shares !== undefined) return shares;
  try {
    shares = !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], "a.mp4", { type: "video/mp4" })] });
  } catch {
    shares = false;
  }
  return shares;
}
/** An iPhone or iPad: a video gets among its photos only by way of the share sheet. */
export function useIphone(): boolean {
  return useSyncExternalStore(
    never,
    () => sharesFiles() && (/iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)),
    () => false,
  );
}

/** "12 MB", "1.2 GB": rounded, it is said as "about". */
export function sizeOf(bytes: number, t: ReturnType<typeof useT>): string {
  const mb = bytes / 1e6;
  return mb >= 1000 ? `${(mb / 1000).toFixed(1)} ${t("gm.gb")}` : `${mb < 10 ? Math.max(1, Math.round(mb)) : Math.round(mb / 5) * 5} ${t("u.mb")}`;
}
