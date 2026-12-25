import type { Metadata } from "next";
import Link from "next/link";
import { History, Radio, RotateCcw } from "lucide-react";
import { auth } from "@/auth";
import { clubMode } from "@/lib/club-mode";
import { getCourts } from "@/lib/courts";
import { camerasSeen, type CameraSeen } from "@/lib/court-presence";
import { mediamtxStatus } from "@/lib/mediamtx";
import type { CameraConfig, CourtConfig } from "@/lib/types";
import { CourtArt } from "@/components/brand";
import { CourtPcLink, LiveClock } from "@/components/control-room";
import { getT, type ServerT } from "@/lib/i18n/server";
import { camLabel } from "@/lib/i18n/translate";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("nav.control") };
}

export default async function CourtsPage() {
  const [courts, status, t, session] = await Promise.all([getCourts(), mediamtxStatus(), getT(), auth()]);
  // (on a court's own computer the live cameras are the staff's: proxy.ts)
  const live = !clubMode() || session?.user?.role === "admin" || session?.user?.role === "staff";
  const allCams = courts.flatMap((c) => c.cameras);
  const seen = await camerasSeen(allCams, status.publishing);
  const liveCams = allCams.filter((c) => seen.get(c.path) === "live").length;
  const onAir = liveCams > 0;
  // the court this club's court computer serves: its card gets START / Open game
  const pcCourt = process.env.COURT_PC_COURT || "court1";
  // one group per club (branch), in the file's order
  const groups = new Map<string, CourtConfig[]>();
  for (const court of courts) groups.set(court.club, [...(groups.get(court.club) ?? []), court]);
  const grouped = groups.size > 1;
  let n = 0;

  return (
    <div className="stage min-h-[calc(100dvh-var(--chrome-top))]">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6 sm:space-y-8">
        {/* ---- the page's name, the court clock and the one status line ---- */}
        <section className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <h1 className="display text-[clamp(3rem,7vw,4.5rem)] rise">{t("courts.title")}</h1>
          <div className="card p-4 sm:px-5 space-y-2 md:w-[26rem] rise" style={{ ["--d" as string]: "60ms" }}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs muted">{t("courts.clock")}</div>
                <LiveClock className="display text-5xl leading-none" />
              </div>
              <span className={`pill ${onAir ? "pill-live" : "pill-quiet"}`}>
                <span className={`dot ${onAir ? "live rec" : ""}`} />
                {onAir ? t("courts.onAir") : t("courts.offAir")}
              </span>
            </div>
            <p className="text-sm muted tabular-nums">
              {status.ok ? (
                <>
                  {t("courts.mediaOk")} · {t("courts.camsStreaming", { k: liveCams, n: allCams.length })}
                </>
              ) : (
                <span className="text-[var(--danger-text)]">{t("courts.mediaDown")}</span>
              )}
            </p>
          </div>
        </section>

        {/* ---- the courts ---- */}
        {[...groups].map(([club, list]) => (
          <section key={club} className="space-y-3" aria-label={club}>
            {grouped && <h2 className="eyebrow">{club}</h2>}
            <div className={`grid gap-4 sm:gap-5 items-start ${list.length === 1 ? "" : "md:grid-cols-2 lg:grid-cols-3"}`}>
              {list.map((court) => (
                <CourtCard
                  key={court.slug}
                  court={court}
                  seen={seen}
                  wide={list.length === 1}
                  heading={grouped ? "h3" : "h2"}
                  delay={120 + n++ * 60}
                  pcCourt={pcCourt}
                  live={live}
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
  wide,
  heading: Name,
  delay,
  pcCourt,
  live,
  t,
}: {
  court: CourtConfig;
  seen: Map<string, CameraSeen>;
  /** the only court of its club: picture and controls side by side on a wide screen */
  wide: boolean;
  heading: "h2" | "h3";
  delay: number;
  pcCourt: string;
  /** may this visitor open the live cameras */
  live: boolean;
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
      <div className="card overflow-hidden rise text-center" style={rise}>
        <div className="p-3 pb-0">
          <CourtArt rally={false} className={`block mx-auto opacity-30 ${wide ? "w-full max-w-[24rem]" : "w-full"}`} />
        </div>
        <div className="p-4 sm:p-5 space-y-1">
          <Name className="display text-3xl truncate">{court.name}</Name>
          <p className="text-sm muted">{t("cr.notConnectedCard")}</p>
        </div>
      </div>
    );
  }

  const hasVideo = court.cameras.some((c) => of(c) === "live" || of(c) === "recorded");
  // a club camera that was streaming within the replay buffer and is not now: the alarm staff need
  const dropped = !liveCount && varCams.some((c) => of(c) === "recorded");
  return (
    <div className={`card card-hover overflow-hidden rise ${wide ? "lg:grid lg:grid-cols-[1.2fr_1fr] lg:items-center" : ""}`} style={rise}>
      <Link
        href={hasVideo || !live ? `/courts/${court.slug}` : `/courts/${court.slug}/live`}
        className={`block relative p-3 pb-0 ${wide ? "lg:pb-3 lg:self-stretch" : ""}`}
        aria-label={hasVideo || !live ? t("courts.replayOf", { court: court.name }) : `${court.name} · ${t("courts.btnLive")}`}
      >
        {/* (the floor under the drawing; in the wide card it fills the card's height) */}
        <div
          className={`${others.length ? "@container " : ""}relative rounded-[var(--r-md)] overflow-hidden ${wide ? "lg:h-full lg:grid lg:content-center" : ""}`}
          style={{ background: "#0c1a10" }}
        >
          <CourtArt
            rally={false}
            className="w-full block"
            cams={{
              left: !!first && of(first) === "live",
              right: !!second && of(second) === "live",
              more: others.map((c) => of(c) === "live"),
            }}
          />
          <span className={`pill absolute left-3 top-3 backdrop-blur ${liveCount ? "pill-live" : dropped ? "pill-bad" : "pill-quiet"}`}>
            <span className={`dot ${liveCount || dropped ? "live" : ""}`} />
            {liveCount && others.length ? (
              // (a third camera's lamp hangs beside the pill: over a narrow drawing only the numbers, the words stay for a reader)
              <>
                <span className="@max-lg:sr-only">{t("courts.liveOf", { k: liveCount, n: court.cameras.length })}</span>
                <span className="@lg:hidden tabular-nums" aria-hidden>
                  {liveCount}/{court.cameras.length}
                </span>
              </>
            ) : liveCount ? (
              t("courts.liveOf", { k: liveCount, n: court.cameras.length })
            ) : dropped ? (
              t("lg.noSignal")
            ) : (
              t("courts.noStream")
            )}
          </span>
        </div>
      </Link>
      <div className={`p-4 sm:p-5 space-y-4 ${wide ? "lg:p-6" : ""}`}>
        <div className="flex items-end justify-between gap-3">
          <Name className="display text-4xl truncate min-w-0">{court.name}</Name>
          <span className="pill pill-quiet shrink-0">{t("courts.hoursReplay", { h: court.retentionHours })}</span>
        </div>

        <CameraList title={t("courts.varCams")} cams={varCams} of={of} t={t} />
        {detCams.length > 0 && <CameraList title={t("courts.detCams")} cams={detCams} of={of} t={t} compact />}

        <div className="grid grid-cols-2 gap-2 pt-1">
          {(hasVideo || !live) && (
            <Link href={`/courts/${court.slug}`} className={`btn btn-accent${live ? "" : " col-span-2"}`}>
              <History className="icon" aria-hidden />
              {t("courts.btnReplay")}
            </Link>
          )}
          {live && (
            <Link href={`/courts/${court.slug}/live`} className={`btn btn-ghost ${hasVideo ? "" : "col-span-2"}`}>
              <Radio className="icon" aria-hidden style={{ color: liveCount ? "var(--live)" : undefined }} />
              {t("courts.btnLive")}
            </Link>
          )}
          <CourtPcLink court={court.slug} fallback={pcCourt} />
        </div>
        {/* one tap to the last seconds, already playing */}
        {hasVideo && (
          <div className="space-y-1.5">
            <div className="text-xs muted">{t("courts.instant")}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {[10, 30, 60].map((s) => (
                <Link key={s} href={`/courts/${court.slug}?back=${s}`} className="btn btn-ghost !px-2 text-sm">
                  <RotateCcw className="icon" aria-hidden />
                  {s} {t("u.s")}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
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
