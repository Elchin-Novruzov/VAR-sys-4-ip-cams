"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";

/** Says so when the sign-in has ended (2026-12-21). A tablet left on the replay or the cameras past the session's end
 *  (8 hours, or 30 days with "keep me signed in") only showed "Recorder unreachable: HTTP 401" and "reconnecting ..."
 *  for ever: the referee took the cameras for broken. Asking the session every 30 s (and when the tablet wakes) also
 *  rolls it forward while somebody is watching. The banner has the way back: sign in, and the same page comes up. */
export function SessionWatch() {
  const t = useT();
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/auth/session", { cache: "no-store", credentials: "same-origin" });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as { user?: unknown } | null;
        if (!stopped) setEnded(!data?.user);
      } catch {
        /* no connection: another message says so, this one is about the sign-in */
      }
    };
    const timer = setInterval(check, 30_000);
    const wake = () => {
      if (!document.hidden) void check();
    };
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);
  if (!ended) return null;
  const back = `/login?callbackUrl=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  return (
    <div
      role="alert"
      className="alert fixed inset-x-0 z-50 flex flex-wrap items-center justify-center gap-3 px-3 py-2 text-sm"
      style={{ top: "var(--chrome-top)" }}
    >
      <span>{t("session.ended")}</span>
      <a href={back} className="btn btn-accent !min-h-10 !px-4">
        {t("login.title")}
      </a>
    </div>
  );
}
