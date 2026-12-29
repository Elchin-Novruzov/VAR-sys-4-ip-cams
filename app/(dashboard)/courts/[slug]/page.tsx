import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cookies, headers } from "next/headers";
import { preload } from "react-dom";
import { camsCookie, chosenCameras } from "@/lib/chosen-cameras";
import { getCourt } from "@/lib/courts";
import { fromOutside } from "@/lib/entrance";
import { getT } from "@/lib/i18n/server";
import { neverConnected } from "@/lib/court-presence";
import { CourtWaiting } from "@/components/court-waiting";
import { courtState } from "@/lib/replay-state";
import { isHere } from "@/lib/replay-opening";
import { openingScript } from "@/lib/live-opening";
import { openingPreloads } from "@/lib/replay-preload";
import { readMarks } from "@/lib/marks";
import { ReplayConsole } from "@/components/replay-console";

export const dynamic = "force-dynamic";

/** The court PC sent calls or points inside the replay buffer: the console then keeps the point strip's place from
 *  the start, so the rows do not move under a finger when they arrive (UX C138). */
async function marksKept(slug: string, hours: number): Promise<boolean> {
  const since = Date.now() - hours * 3600_000;
  return (await readMarks(slug).catch(() => [])).some((g) => g.marks.some((m) => m.t > since));
}

/** "Replay · Court 1": with four courts, the tab and the screen say which one is reviewed (UX C118). */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const court = await getCourt((await params).slug);
  return court ? { title: `${(await getT())("nav.replay")} · ${court.name}` } : {};
}

export default async function CourtReplayPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const court = await getCourt(slug);
  if (!court) notFound();
  if (await neverConnected(court)) return <CourtWaiting court={court} />;
  // the cameras' state goes into the page (the body of /api/replay/state, plain JSON: server pages must not pass
  // functions to client components): the console creates its players at hydration instead of after a first poll,
  // one round trip and the state's work earlier (readers 2026-12-10). Failing here, the console asks as before.
  const initialState = await courtState(court).catch(() => null);
  const marksExpected = await marksKept(court.slug, court.retentionHours);
  // outside the club: the one or two cameras this visitor chose, and beside them the list to choose from. (The state
  // stays every camera's: the court PC's calls are on their clocks.)
  const query = await searchParams;
  const choice = fromOutside(await headers()) ? court.cameras.filter((c) => isHere(c, initialState?.cameras ?? {})) : null;
  const shown = choice
    ? { ...court, cameras: chosenCameras(choice, query.cams, (await cookies()).get(camsCookie(slug))?.value, query.camera) }
    : court;
  // An immutable MP4 header per camera (~1 KB), downloaded beside hydration. hls.js
  // otherwise serializes this request behind the playlist and, on a follower,
  // the leader's entire first segment. The playlist still selects the real init
  // (a replay across a codec change may need an older one). Never guess the GOP.
  let ask: string[] = [];
  if (initialState) {
    for (const [camera, { initKey }] of Object.entries(initialState.cameras)) {
      if (choice && !shown.cameras.some((c) => c.path === camera)) continue;
      if (initKey) preload(`/api/replay/${encodeURIComponent(camera)}/init/${initKey}.mp4`, {
        as: "fetch", crossOrigin: "anonymous",
      });
    }
    // The leading camera's first segment (and its init), computed as the page will (lib/replay-preload.ts): it
    // arrives while the scripts load and start, instead of one download after the playlist (2026-12-13).
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) sp.append(k, one);
    }
    const ua = (await headers()).get("user-agent") ?? "";
    // (not after a choice of cameras, which draws this page again while it plays: the opening is long over then, and
    // the segment would go out through the club's line for nothing)
    if (!(choice && query.cams)) {
      const { first, script } = await openingPreloads(shown, initialState, sp.toString(), ua);
      for (const url of first) preload(url, { as: "fetch", crossOrigin: "anonymous" });
      ask = script;
    }
  }
  return <>
    {ask.length > 0 && <script dangerouslySetInnerHTML={{ __html: openingScript({ text: {}, media: ask }) }} />}
    <ReplayConsole court={shown} initialState={initialState} marksExpected={marksExpected} {...(choice ? { choice } : null)} />
  </>;
}
