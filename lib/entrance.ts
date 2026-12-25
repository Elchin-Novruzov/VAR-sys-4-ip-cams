import { clubMode } from "./club-mode";

/**
 * Club mode: by which door a visitor came in (2026-12-23). The front on the court's port (padel_analytics
 * inout/court_web/front.mjs) has two: the club's own network, and our server's link, for everybody who is somewhere
 * else. It writes `X-Padel-Entrance: outside` on every request of the link, and takes that header away from whatever a
 * visitor sends, at both.
 *
 * Every picture such a visitor sees goes out through the club's own internet line (about 20 Mbit/s of upload, 5 a
 * camera), so outside the club people watch saved clips and one or two cameras at a time; all of them only in the club
 * (lib/chosen-cameras.ts: the server decides which; components/camera-choice.tsx; the clip pages).
 *
 * On our own server nobody asks this: the header there is a visitor's own and means nothing.
 */
export function fromOutside(h: Headers): boolean {
  return clubMode() && h.get("x-padel-entrance") === "outside";
}
