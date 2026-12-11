import { notFound } from "next/navigation";
import { getCourt } from "@/lib/courts";
import { courtState } from "@/lib/replay-state";
import { ReplayConsole } from "@/components/replay-console";

export const dynamic = "force-dynamic";

export default async function CourtReplayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const court = await getCourt(slug);
  if (!court) notFound();
  // the cameras' state goes into the page (the body of /api/replay/state, plain JSON: server pages must not pass
  // functions to client components): the console creates its players at hydration instead of after a first poll,
  // one round trip and the state's work earlier (readers 2026-12-10). Failing here, the console asks as before.
  const initialState = await courtState(court).catch(() => null);
  return <ReplayConsole court={court} initialState={initialState} />;
}
