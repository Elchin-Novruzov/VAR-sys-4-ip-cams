import type { MetadataRoute } from "next";
import { ownClub } from "@/lib/own-club";

// the club is known when the site starts, not when it is built
export const dynamic = "force-dynamic";

/** Web app manifest, so Android and desktop Chrome can install the site as a
 *  standalone app on the courtside tablet. Served publicly (see proxy.ts). */
export default function manifest(): MetadataRoute.Manifest {
  const { name, first, badge } = ownClub();
  return {
    name: `${name} · VAR Replay`,
    short_name: first ? "PCB VAR" : "VAR Replay",
    description: `${name} court replay: rewind, slow motion, zoom, save the moment.`,
    start_url: "/courts",
    display: "standalone",
    orientation: "any",
    background_color: "#080908",
    theme_color: "#080908",
    icons: first
      ? [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          // the ball sits inside the 80 % safe zone, so the same file masks well
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ]
      : badge
        ? [{ src: badge.src, sizes: `${badge.width}x${badge.height}`, type: "image/png" }]
        : [{ src: "/brand/ball-plain.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
