import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { preload } from "react-dom";
import { getCourt } from "@/lib/courts";
import { courtState } from "@/lib/replay-state";
import { openingPreloads } from "@/lib/replay-preload";
import { ReplayConsole } from "@/components/replay-console";

export const dynamic = "force-dynamic";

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
  // the cameras' state goes into the page (the body of /api/replay/state, plain JSON: server pages must not pass
  // functions to client components): the console creates its players at hydration instead of after a first poll,
  // one round trip and the state's work earlier (readers 2026-12-10). Failing here, the console asks as before.
  const initialState = await courtState(court).catch(() => null);
  // An immutable MP4 header per camera (~1 KB), downloaded beside hydration. hls.js
  // otherwise serializes this request behind the playlist and, on a follower,
  // the leader's entire first segment. The playlist still selects the real init
  // (a replay across a codec change may need an older one). Never guess the GOP.
  if (initialState) {
    for (const [camera, { initKey }] of Object.entries(initialState.cameras)) {
      if (initKey) preload(`/api/replay/${encodeURIComponent(camera)}/init/${initKey}.mp4`, {
        as: "fetch", crossOrigin: "anonymous",
      });
    }
    // The leading camera's first segment (and its init), computed as the page will (lib/replay-preload.ts): it
    // arrives while the scripts load and start, instead of one download after the playlist (2026-12-13).
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(await searchParams)) {
      for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) sp.append(k, one);
    }
    const ua = (await headers()).get("user-agent") ?? "";
    for (const url of await openingPreloads(court, initialState, sp.toString(), ua)) {
      preload(url, { as: "fetch", crossOrigin: "anonymous" });
    }
  }
  return <ReplayConsole court={court} initialState={initialState} />;
}
