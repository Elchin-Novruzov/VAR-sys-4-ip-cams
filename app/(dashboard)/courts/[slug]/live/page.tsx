import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { camsCookie, chosenCameras } from "@/lib/chosen-cameras";
import { getCourt, liveCameras } from "@/lib/courts";
import { fromOutside } from "@/lib/entrance";
import { neverConnected } from "@/lib/court-presence";
import { CourtWaiting } from "@/components/court-waiting";
import { knownOffsets } from "@/lib/offsets";
import { liveOpening, openingScript } from "@/lib/live-opening";
import type { CourtConfig } from "@/lib/types";
import { LiveGrid } from "@/components/live-grid";

export const dynamic = "force-dynamic";

export default async function CourtLivePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  // The offsets come with the page, so every tile starts on the same moment of the court clock: the page used to
  // ask /api/replay/state for them after it had hydrated (which also brought six replay indexes up to date), and the
  // tiles started before the answer. lib/offsets.ts answers from memory; with none read yet (the server just
  // started and the database has not answered within 300 ms) the page starts without them and its 6 s camera poll
  // brings them -- the poll leaves them out until they are known, never sends made-up zeros.
  const [court, offsets] = await Promise.all([getCourt(slug), knownOffsets()]);
  if (!court) notFound();
  // no camera has ever connected: one calm line instead of black tiles and dead buttons
  if (await neverConnected(court)) return <CourtWaiting court={court} />;
  // The club's cameras always get a tile; the detector cameras only while the
  // detector PC is publishing them (most of the time it is not at the court).
  // The grid asks /api/live/cameras and picks up a detector camera that
  // starts while the page is open.
  const live = await liveCameras(court);
  const known = offsets ? courtOffsets(court, offsets) : {};
  // outside the club: the one or two cameras this visitor chose, and beside them the list to choose from
  if (fromOutside(await headers())) {
    const shown = chosenCameras(live, (await searchParams).cams, (await cookies()).get(camsCookie(slug))?.value);
    return <>{await opening(shown, known)}<LiveGrid court={{ ...court, cameras: shown }} offsets={known} choice={live} /></>;
  }
  return <>{await opening(live, known)}<LiveGrid court={{ ...court, cameras: live }} offsets={known} /></>;
}

/** The first script of the page: the pictures are on their way before its own scripts are (lib/live-opening.ts). */
async function opening(cameras: CourtConfig["cameras"], offsets: Record<string, number>) {
  const o = await liveOpening(cameras, offsets);
  return o && <script dangerouslySetInnerHTML={{ __html: openingScript(o) }} />;
}

/** This court's cameras' offsets only. */
function courtOffsets(court: CourtConfig, all: Record<string, number>): Record<string, number> {
  return Object.fromEntries(court.cameras.filter((c) => typeof all[c.path] === "number").map((c) => [c.path, all[c.path]]));
}
