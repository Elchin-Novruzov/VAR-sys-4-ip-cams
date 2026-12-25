"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";

/** What a page of this site says when an answer was "not signed in" (401): SessionWatch looks at once then, and not only
 *  at its next turn. */
export const SIGNED_OUT = "padel:signed-out";
/** It leads to the sign-in page by itself this often at most: a sign-in that does not hold must not send anybody round
 *  and round. Before that time is over the banner is there, with a button. */
const ONCE_MS = 60_000;
const KEY = "var.signin";

/** The sign-in page, and from there back to this one: the replay's address has the moment on screen in it. */
const signIn = () => `/login?callbackUrl=${encodeURIComponent(window.location.pathname + window.location.search)}`;

function justLed(): boolean {
  try {
    if (Math.abs(Date.now() - Number(sessionStorage.getItem(KEY) ?? 0)) < ONCE_MS) return true;
    sessionStorage.setItem(KEY, String(Date.now()));
    return false;
  } catch {
    return true; // (nothing can be kept here: nobody would know that it is the second time)
  }
}

/** Leads to the sign-in page when the sign-in has ended. A tablet left on the replay or the cameras past the session's end
 *  (8 hours, or 30 days with "keep me signed in") only showed "Recorder unreachable: HTTP 401" and "reconnecting ..."
 *  for ever: the referee took the cameras for broken (2026-12-21). Asking the session every 30 s (and when the tablet
 *  wakes, and when a page was told so) also rolls it forward while somebody is watching. */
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
        if (stopped) return;
        if (data?.user || justLed()) return setEnded(!data?.user);
        // (in this page's place: Back from the sign-in page leads to where he came from, not to a page without a picture)
        stopped = true;
        window.location.replace(signIn());
      } catch {
        /* no connection: another message says so, this one is about the sign-in */
      }
    };
    const timer = setInterval(check, 30_000);
    const wake = () => {
      if (!document.hidden) void check();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener(SIGNED_OUT, wake);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener(SIGNED_OUT, wake);
    };
  }, []);
  if (!ended) return null;
  return (
    <div
      role="alert"
      className="alert fixed inset-x-0 z-50 flex flex-wrap items-center justify-center gap-3 px-3 py-2 text-sm"
      style={{ top: "var(--chrome-top)" }}
    >
      <span>{t("session.ended")}</span>
      <a href={signIn()} className="btn btn-accent !min-h-10 !px-4">
        {t("login.title")}
      </a>
    </div>
  );
}
