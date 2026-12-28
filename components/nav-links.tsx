"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type MouseEvent, type ReactNode } from "react";
import {
  LogOut,
  User,
  Users,
} from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { COURT_COOKIE, courtFromPath } from "@/lib/last-court";
import { useCourtSite } from "./site-mode";

/** The header's menu, the same on both websites (2026-12-22, the UX swarm; the court pages build it in padel_analytics
 *  inout/court_web/static/app.js siteMenu): Courts · Live game · Cameras · Replay · Results · Highlights · Clips, then Admin for
 *  admins. A player gets four: Live game · Results · Highlights · Players -- the rest are the referees' pages (C028).
 *  This VAR part's items are Links; the court part's (/court, another server behind the same address) are plain
 *  links: whole pages, no Next prefetch. Right of it: the language, then the person (My account, Accounts, Sign out
 *  with a question). Words, no pictures; the page one is on is white (app/globals.css, ".nav-a"). Below 700 px the menu
 *  keeps three items and "More" with the rest and the account; the bar scrolls sideways when it does not fit, the open
 *  tab in view.
 *  Replay and Cameras open the court of this page, else the one last opened, else a chooser (/replay, /cameras),
 *  never some other court in silence. The court's own touch screen has no menu (components/screen-bar.tsx).
 *
 *  Since 2026-12-10 (the load-time overhaul) this lives apart from components/motion.tsx and uses no animation
 *  library: the dashboard layout loaded motion (44 KB compressed) on every replay and live open just to slide the
 *  open tab's mark. No Next prefetch on the tabs either: the 10-16 page prefetches they fired while the replay and live pages
 *  started their players (measured 2026-12-10) competed with the first video; a tap loads the page then, one
 *  round trip later. */
export type SiteRole = "admin" | "staff" | "player";

type Item = { id: string; href: string; label: string; on?: boolean; court?: boolean };

const noSubscribe = () => () => {};
const readOrigin = () => window.location.origin;
const readCourtCookie = () => {
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${COURT_COOKIE}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
};

export function NavLinks({
  replayHref,
  liveHref,
  courts,
  role,
  name,
  email,
  signOut,
  club,
  noCalls,
  children,
}: {
  replayHref: string;
  liveHref: string;
  courts: string[];
  role: SiteRole;
  name: string;
  email: string;
  /** a server action */
  signOut: () => Promise<void>;
  /** On a court's own computer (lib/club-mode.ts): the accounts are in the court website's Admin, and signing out
   *  ends both websites' sign-in. */
  club: boolean;
  /** No court here has line cameras (CourtConfig.calls). */
  noCalls?: boolean;
  /** the language switch: it stands between the menu and the person */
  children: ReactNode;
}) {
  const path = usePathname();
  const t = useT();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [path]);
  // Replay and Cameras open the court of this page; on a page with none (Courts, Clips, Accounts) the court last
  // opened (the cookie this effect writes: read again at every render, so a tap on Clips and back is remembered), else
  // what the server worked out from the cookie (the chooser on a first visit)
  const pathCourt = courtFromPath(path);
  const here = pathCourt && courts.includes(pathCourt) ? pathCourt : null;
  useEffect(() => {
    if (here) try { document.cookie = `${COURT_COOKIE}=${here}; path=/; max-age=31536000; SameSite=Lax`; } catch { /* ignore */ }
  }, [here]);
  const remembered = useSyncExternalStore(noSubscribe, readCourtCookie, () => null);
  const court = here ?? (remembered && courts.includes(remembered) ? remembered : null);
  if (court) { replayHref = `/courts/${court}`; liveHref = `/courts/${court}/live`; }
  // more tabs than fit: the last visible one fades out, so a user sees the strip goes on
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const update = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    const watch = new ResizeObserver(update);
    watch.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      watch.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, []);

  const site = useCourtSite();
  // the players' own pages can stand at another address: the link says where their "Back" leads (the court website's toPlayers)
  const origin = useSyncExternalStore(noSubscribe, readOrigin, () => "");
  const from = origin ? `?from=${encodeURIComponent(new URL(site, origin).href)}` : "";
  const player = role === "player";
  const all: (Item | false)[] = [
    !player && { id: "courts", href: "/courts", label: t("nav.courts"), on: path === "/courts" },
    { id: "game", href: `${site}/#/live`, label: t("nav.game"), court: true },
    !player && { id: "cameras", href: liveHref, label: t("nav.cameras"), on: path === "/cameras" || /^\/courts\/[^/]+\/live$/.test(path) },
    !player && { id: "replay", href: replayHref, label: t("nav.replay"), on: path === "/replay" || /^\/courts\/[^/]+$/.test(path) },
    { id: "results", href: `${site}/#/games`, label: t("nav.games"), court: true },
    !noCalls && { id: "highlights", href: `${site}/#/highlights`, label: t("nav.highlights"), court: true },
    // (a player's own: lib/clips.ts clipsOf)
    { id: "clips", href: "/clips", label: t("nav.clips"), on: path === "/clips" || path.startsWith("/clips/") },
    player && { id: "players", href: `${site}/u${from}`, label: t("nav.players"), court: true },
    role === "admin" && { id: "admin", href: `${site}/#/admin`, label: t("nav.admin"), court: true },
  ];
  const links = all.filter((l): l is Item => !!l);
  // on a phone: these three in the bar, everything else behind "More"
  const short = player ? ["game", "results", "players"] : ["game", "cameras", "replay"];
  const rest = links.filter((l) => !short.includes(l.id));
  const moreOn = rest.some((l) => l.on) || path.startsWith("/accounts");

  // the menu behind "More" (phone) and the person's button: open on the page it was opened on, so any navigation shuts it
  const [openAt, setOpenAt] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const open = openAt === path;
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const toggle = (e: MouseEvent<HTMLButtonElement>) => {
    opener.current = e.currentTarget;
    setAsking(false);
    setOpenAt(open ? null : path);
  };
  const close = () => setOpenAt(null);
  // The court website first: it gave this visitor his way in, and still signed in there it would do so again. It is
  // asked the way its own pages ask it (static/app.js), and gets four seconds; then this site's sign-out (app/logout),
  // which leads to the court website's front page
  const [leaving, setLeaving] = useState(false);
  const leaveClub = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setLeaving(true);
    await Promise.race([
      fetch("/court/api/logout", { method: "POST", headers: { "X-Padel": "1" }, credentials: "same-origin" }).catch(() => undefined),
      new Promise((done) => setTimeout(done, 4000)),
    ]);
    if (site === "/court") return form.submit();
    // He came from another address and is signed in there: out here first, then there (its page #/logout). A form may not
    // lead to another address (next.config.ts), so not with this one
    await fetch("/logout", { method: "POST", credentials: "same-origin", redirect: "manual" }).catch(() => undefined);
    window.location.assign(`${site}/#/logout`);
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpenAt(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenAt(null);
      opener.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const row = ({ id, href, label, on, court: isCourt }: Item) => {
    return isCourt ? (
      <a key={id} href={href} className="hm-row display" onClick={close}>
        {label}
      </a>
    ) : (
      <Link key={id} href={href} prefetch={false} aria-current={on ? "page" : undefined} className="hm-row display" onClick={close}>
        {label}
      </Link>
    );
  };

  return (
    <>
      <nav
        ref={nav}
        aria-label={t("nav.menu")}
        className={`flex items-center gap-0.5 min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-[699px]:justify-around ${
          more ? "[-webkit-mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)] [mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)]" : ""
        }`}
      >
        {links.map(({ id, href, label, on, court: isCourt }) => {
          const cls = short.includes(id) ? "nav-a" : "nav-a is-more";
          return isCourt ? (
            <a key={id} href={href} className={cls}>
              {label}
            </a>
          ) : (
            <Link key={id} href={href} prefetch={false} aria-current={on ? "page" : undefined} className={cls}>
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="ml-auto flex items-center gap-1 shrink-0">
        {children}
        <div
          ref={box}
          className="contents"
          onBlur={(e) => {
            if (e.relatedTarget && !box.current?.contains(e.relatedTarget as Node)) close();
          }}
        >
          <button
            type="button"
            className={moreOn ? "nav-more is-on" : "nav-more"}
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={toggle}
          >
            {t("nav.more")}
          </button>
          <button
            type="button"
            className={`btn nav-profile ${path.startsWith("/accounts") ? "is-on" : ""}`}
            aria-label={t("menu.you", { name })}
            title={name}
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={toggle}
          >
            <User className="h-5 w-5 shrink-0" aria-hidden />
            <span className="hidden 2xl:inline max-w-40 truncate">{name}</span>
          </button>
          {open && (
            <div id="site-menu" className="header-menu fade">
              {rest.length > 0 && (
                <div className="hm-phone">
                  {rest.map(row)}
                  <div className="hm-sep" />
                </div>
              )}
              <div className="hm-who">
                <div className="font-semibold">{name}</div>
                {email && email !== name && <div className="muted text-xs">{email}</div>}
              </div>
              <a className="hm-row" href={`${site}/#/account`} onClick={close}>
                <User className="h-5 w-5 shrink-0" aria-hidden />
                {t("menu.account")}
              </a>
              {role === "admin" && !club && (
                <Link
                  className="hm-row"
                  href="/accounts"
                  prefetch={false}
                  aria-current={path.startsWith("/accounts") ? "page" : undefined}
                  onClick={close}
                >
                  <Users className="h-5 w-5 shrink-0" aria-hidden />
                  {t("hdr.accounts")}
                </Link>
              )}
              <div className="hm-sep" />
              {asking ? (
                <form
                  {...(club ? { action: "/logout", method: "post", onSubmit: leaveClub } : { action: signOut })}
                  className="space-y-2 px-2 pt-1 pb-1.5"
                >
                  <p className="text-sm px-1">{t(club ? "hdr.signOutAskClub" : "hdr.signOutAsk")}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className="btn btn-ghost" autoFocus onClick={() => setAsking(false)}>
                      {t("c.cancel")}
                    </button>
                    <button type="submit" disabled={leaving} className="btn !border-[var(--line-strong)] !bg-[var(--panel-2)]">
                      {t("hdr.signOut")}
                    </button>
                  </div>
                </form>
              ) : (
                <button type="button" className="hm-row" onClick={() => setAsking(true)}>
                  <LogOut className="h-5 w-5 shrink-0" aria-hidden />
                  {t("hdr.signOut")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/** A keyboard user's first Tab: past the header's dozen stops, and on a court's replay or live page to the player's
 *  buttons. Shown only while focused (`.skip-link`). */
export function SkipLinks() {
  const path = usePathname();
  const t = useT();
  const player = /^\/courts\/[^/]+(\/live)?$/.test(path);
  const toControls = (e: MouseEvent) => {
    e.preventDefault();
    document.querySelector<HTMLElement>(".control-deck button:not(:disabled), .ls-transport button:not(:disabled)")?.focus();
  };
  return (
    <>
      <a href="#main" className="skip-link">
        {t("skip.content")}
      </a>
      {player && (
        <a href="#main" className="skip-link" onClick={toControls}>
          {t("skip.controls")}
        </a>
      )}
    </>
  );
}
