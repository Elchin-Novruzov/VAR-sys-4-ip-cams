import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { RotateCcw } from "lucide-react";
import { auth } from "@/auth";
import { clubMode } from "@/lib/club-mode";
import { getCourts } from "@/lib/courts";
import { camerasSeen, type CameraSeen } from "@/lib/court-presence";
import { SCREEN_COOKIE, screenSlug } from "@/lib/court-screen";
import { COURT_COOKIE } from "@/lib/last-court";
import { mediamtxStatus } from "@/lib/mediamtx";
import type { CameraConfig, CourtConfig } from "@/lib/types";
import { CourtArt } from "@/components/brand";
import { CourtKeys, CourtState, LiveClock } from "@/components/control-room";
import { getT, type ServerT } from "@/lib/i18n/server";
import { camLabel, clubLabel } from "@/lib/i18n/translate";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("nav.control") };
}

export default async function CourtsPage() {
  const [courts, status, t, session, jar] = await Promise.all([getCourts(), mediamtxStatus(), getT(), auth(), cookies()]);
  const club = clubMode();
  const role = session?.user?.role;
  // (a court's own screen has a player's account, whoever signed it in)
  const kiosk = !club && !!screenSlug(jar.get(SCREEN_COOKIE)?.value);
  const admin = role === "admin" && !kiosk;
  const staff = admin || (role === "staff" && !kiosk);
  // (on a court's own computer the live cameras are the staff's: proxy.ts)
  const live = !club || staff;
  const allCams = courts.flatMap((c) => c.cameras);
  const seen = await camerasSeen(allCams, status.publishing);
  const liveCams = allCams.filter((c) => seen.get(c.path) === "live").length;
  const onAir = liveCams > 0;
  // one group per club (branch), in the file's order; a court's own screen has those of its own branch
  const own = kiosk ? courts.find((c) => c.slug === jar.get(COURT_COOKIE)?.value) : undefined;
  const groups = new Map<string, CourtConfig[]>();
  for (const court of courts) if (!own || court.club === own.club) groups.set(court.club, [...(groups.get(court.club) ?? []), court]);
  const grouped = groups.size > 1;
  let n = 0;

  return (
    <div className="stage min-h-[calc(100dvh-var(--chrome-top))]">
      <div className="cc-page">
        {/* ---- the page's name and the court clock; the state of the cameras' server is an admin's ---- */}
        <header className="cc-top rise">
          <h1 className="display">{t("courts.title")}</h1>
          <div>
            <span className="sr-only">{t("courts.clock")}</span>
            <LiveClock className="cc-clock display" />
            {admin && status.ok && (
              <p className="cc-line muted tabular-nums">
                <span className={`dot ${onAir ? "on" : ""}`} aria-hidden />
                {t("courts.mediaOk")} · {t("courts.camsStreaming", { k: liveCams, n: allCams.length })}
              </p>
            )}
            {!status.ok && <p className="cc-line text-[var(--danger-text)]">{t(admin ? "courts.mediaDown" : "cr.noVideo")}</p>}
          </div>
        </header>

        {/* ---- the courts ---- */}
        {[...groups].map(([name, list]) => (
          <section key={name} className="space-y-3" aria-label={clubLabel(t.lang, name)}>
            {grouped && <h2 className="eyebrow">{clubLabel(t.lang, name)}</h2>}
            <div className={`cc-list ${list.length === 1 ? "is-one" : ""}`}>
              {list.map((court) => (
                <CourtCard
                  key={court.slug}
                  court={court}
                  seen={seen}
                  heading={grouped ? "h3" : "h2"}
                  delay={60 + n++ * 60}
                  now={{ court: { slug: court.slug, name: court.name }, all: courts.map((c) => ({ slug: c.slug, name: c.name })), fallback: process.env.COURT_PC_COURT || "court1" }}
                  here={own === court}
                  live={live}
                  staff={staff}
                  admin={admin}
                  t={t}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function CourtCard({
  court,
  seen,
  heading: Name,
  delay,
  now,
  here,
  live,
  staff,
  admin,
  t,
}: {
  court: CourtConfig;
  seen: Map<string, CameraSeen>;
  heading: "h2" | "h3";
  delay: number;
  /** what the court computer is asked with (components/control-room.tsx) */
  now: Parameters<typeof CourtState>[0];
  /** the court this screen stands at */
  here: boolean;
  /** may this visitor open the live cameras */
  live: boolean;
  staff: boolean;
  admin: boolean;
  t: ServerT;
}) {
  const of = (c: CameraConfig) => seen.get(c.path) ?? "recorded";
  const varCams = court.cameras.filter((c) => (c.group ?? "var") === "var");
  const detCams = court.cameras.filter((c) => c.group === "detector");
  const liveCount = court.cameras.filter((c) => of(c) === "live").length;
  const [first, second, ...others] = varCams;
  const rise = { ["--d" as string]: `${delay}ms` };

  // no camera has ever connected: a quiet card with nothing to press that leads to an empty page
  if (court.cameras.every((c) => of(c) === "never")) {
    return (
      <div className="card cc cc-none rise" style={rise}>
        <div className="cc-art">
          <CourtArt rally={false} className="block w-full" />
        </div>
        <Name className="cc-name display">{court.name}</Name>
        <p className="cc-cams muted">{t("cr.notConnectedCard")}</p>
      </div>
    );
  }

  const hasVideo = court.cameras.some((c) => of(c) === "live" || of(c) === "recorded");
  // the club's cameras that were streaming within the replay buffer and are not now: the alarm staff need (detector cameras stop after every game)
  const lost = varCams.filter((c) => of(c) === "recorded");
  const replay = hasVideo || !live ? `/courts/${court.slug}` : null;
  return (
    <div className={`card cc rise ${here ? "is-here" : ""}`} style={rise}>
      <Link
        href={replay ?? `/courts/${court.slug}/live`}
        prefetch={false}
        className="cc-art"
        aria-label={replay ? t("courts.replayOf", { court: court.name }) : `${court.name} · ${t("courts.btnLive")}`}
      >
        <CourtArt
          rally={false}
          className="w-full block"
          cams={{ left: !!first && of(first) === "live", right: !!second && of(second) === "live", more: others.map((c) => of(c) === "live") }}
        />
        <CourtState {...now} />
      </Link>
      <Name className="cc-name display">
        {court.name}
        {here && <em>{t("cr.here")}</em>}
      </Name>
      <CourtKeys {...now} replay={replay} live={live ? `/courts/${court.slug}/live` : null} onAir={liveCount > 0} />
      {/* one tap to the last seconds, already playing: a referee's */}
      {staff && hasVideo && (
        <div className="cc-back">
          <span className="muted">{t("courts.instant")}</span>
          {[10, 30, 60].map((s) => (
            <Link key={s} href={`/courts/${court.slug}?back=${s}`} prefetch={false} className="btn btn-ghost">
              <RotateCcw className="icon" aria-hidden />
              {s} {t("u.s")}
            </Link>
          ))}
        </div>
      )}
      <p className={`cc-cams ${lost.length ? "is-lost" : "muted"}`}>
        <span className={`dot ${lost.length ? "live" : liveCount ? "on" : ""}`} aria-hidden />
        {lost.length ? t("cr.lost", { cams: lost.map((c) => camLabel(t.lang, c.label)).join(", ") }) : liveCount ? t(liveCount === 1 ? "cr.camWorks" : "cr.camsWork") : t("courts.noStream")}
        {staff && <span className="cc-hours muted">{t("courts.hoursReplay", { h: court.retentionHours })}</span>}
      </p>
      {admin && (
        <div className="cc-more">
          <CameraList title={t("courts.varCams")} cams={varCams} of={of} t={t} />
          {detCams.length > 0 && <CameraList title={t("courts.detCams")} cams={detCams} of={of} t={t} compact />}
        </div>
      )}
    </div>
  );
}

function CameraList({
  title,
  cams,
  of,
  t,
  compact = false,
}: {
  title: string;
  cams: CameraConfig[];
  of: (c: CameraConfig) => CameraSeen;
  t: ServerT;
  compact?: boolean;
}) {
  if (!cams.length) return null;
  const on = cams.filter((c) => of(c) === "live").length;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs muted">
        <span>{title}</span>
        <span className="tabular-nums">{t("courts.streamingK", { k: on, n: cams.length })}</span>
      </div>
      <ul className={compact ? "flex flex-wrap gap-1.5" : "grid gap-1.5"}>
        {cams.map((cam) => {
          const state = of(cam);
          const live = state === "live";
          // inside the detector group the "Detector · " prefix says nothing
          const label = camLabel(t.lang, compact ? cam.label.replace(/^Detector\s*·\s*/, "") : cam.label);
          // a club camera that dropped is red; detector cameras stop after every game, which is not a fault
          const lost = !compact && state === "recorded";
          return (
            <li
              key={cam.path}
              className={
                compact
                  ? "pill pill-quiet !font-medium"
                  : "flex items-center gap-2.5 text-sm rounded-[var(--r-md)] px-3 py-2 border border-[var(--line)]"
              }
              style={compact && live ? { color: "var(--text)", borderColor: "var(--line-strong)" } : undefined}
            >
              <span className={`dot ${live ? "on" : lost ? "live" : ""}`} />
              <span className="truncate">{label}</span>
              {!compact && (
                <span className={`ml-auto shrink-0 text-xs ${lost ? "text-[var(--danger-text)]" : "muted"}`}>
                  {live ? t("courts.streaming") : state === "never" ? t("cr.camNever") : t("courts.noSignal")}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
