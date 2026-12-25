import Image from "next/image";
import type { Picture } from "@/lib/own-club";

/** The decorative pieces of the pages, and how a club's marks are drawn.
 *  Server components only (no hooks): they render on every page without
 *  adding script. Which club it is they do not know, this file goes to the
 *  browser too: a page takes its logo from components/logo.tsx. The first
 *  club's files come from its own site; public/brand/logo-light.png is the
 *  secondary logo with the green wordmark turned cream for the dark UI. */

/** Lazy and low priority since 2026-12-10: React preloads an eager <img>, so the 42 KB PNG (640x146, shown at
 *  131x30 in the header) went out at top priority on every cold open, ahead of the scripts and the video. Now it
 *  loads after them, and a phone, where the header hides it, never fetches it. */
export function LogoPicture({ name, logo, height = 32, className }: { name: string; logo: Picture | null; height?: number; className?: string }) {
  // (its file could not be read: the name in the heading's letters)
  if (!logo) return <span className={`display ${className ?? ""}`} style={{ fontSize: height * 0.9, lineHeight: 1 }}>{name}</span>;
  return (
    <Image
      src={logo.src}
      alt={name}
      width={Math.round((height * logo.width) / logo.height)}
      height={height}
      loading="lazy"
      fetchPriority="low"
      unoptimized
      className={className}
    />
  );
}

/** The ball on its own: the first club's, which is a part of its logo, or a plain one for the other clubs. */
export function Ball({ size = 28, plain = false, className }: { size?: number; plain?: boolean; className?: string }) {
  return <Image src={plain ? "/brand/ball-plain.svg" : "/brand/ball.svg"} alt="" aria-hidden width={size} height={size} unoptimized className={className} />;
}

// (BallLoader, the ball bouncing on its shadow, is components/ball-loader.tsx: a client component, because its word
// "Loading" follows the visitor's language.)

/** A padel court from above (20 x 10 m, 1 unit = 10 cm): glass at both ends
 *  and the first four metres of the sides, mesh between, the service boxes,
 *  the net. The lines draw themselves in and a ball rallies across the net;
 *  `cams` marks each end that has a camera streaming, and `more` a court's other security cameras (its third to its
 *  ninth), along the long sides: where they really hang the site does not know. */
export function CourtArt({
  className,
  rally = true,
  cams,
}: {
  className?: string;
  rally?: boolean;
  cams?: { left: boolean; right: boolean; more?: boolean[] };
}) {
  const line = { stroke: "#f3f5ec", strokeOpacity: 0.85, strokeWidth: 0.9, fill: "none" } as const;
  const glass = { stroke: "#ceff65", strokeOpacity: 0.75, strokeWidth: 2, fill: "none", strokeLinecap: "round" } as const;
  const ball = "M 22 68 Q 100 6 176 36 Q 100 96 22 68";
  return (
    <svg viewBox="-14 -12 228 124" className={className} aria-hidden>
      <rect x="0" y="0" width="200" height="100" rx="1.5" fill="#1f4f2e" />
      <rect x="0" y="0" width="100" height="100" fill="#ffffff" fillOpacity="0.035" />
      {/* service lines, the centre line, the net */}
      <path d="M 30.5 0 V 100 M 169.5 0 V 100 M 30.5 50 H 169.5" pathLength={1} className="draw" style={{ ...line, ["--d" as string]: "150ms" }} />
      <path d="M 100 -3 V 103" style={{ stroke: "#f3f5ec", strokeOpacity: 0.7, strokeWidth: 1.3, strokeDasharray: "2 1.2" }} />
      {/* glass: the back walls and four metres down each side */}
      <path d="M 40 0 H 0 V 100 H 40 M 160 0 H 200 V 100 H 160" pathLength={1} className="draw" style={glass} />
      {/* mesh between the glass */}
      <path d="M 40 0 H 160 M 40 100 H 160" style={{ stroke: "#f3f5ec", strokeOpacity: 0.35, strokeWidth: 1, strokeDasharray: "1.5 2" }} />
      {cams && (
        <>
          <ViewCone x={-8} dir={1} on={cams.left} />
          <ViewCone x={208} dir={-1} on={cams.right} />
          {cams.more?.slice(0, SIDE_CAMS.length).map((on, i) => <SideCone key={i} at={SIDE_CAMS[i]} on={on} />)}
          <CamMark x={-8} on={cams.left} />
          <CamMark x={208} on={cams.right} />
          {cams.more?.slice(0, SIDE_CAMS.length).map((on, i) => <CamMark key={i} x={SIDE_CAMS[i][0]} y={SIDE_CAMS[i][1]} on={on} />)}
        </>
      )}
      {rally && (
        <g>
          {/* a short trail behind the ball reads as speed (the ball itself
              starts furthest along, each ghost a little later) */}
          {[0.08, 0.06, 0.04, 0.02, 0].map((lag, i) => (
            <circle key={lag} r={1.7 + i * 0.25} fill="#f3ea5d" opacity={i === 4 ? 1 : 0.08 + i * 0.07}>
              <animateMotion
                dur="3.4s"
                repeatCount="indefinite"
                path={ball}
                begin={`${(lag - 0.08).toFixed(2)}s`}
                calcMode="spline"
                keyTimes="0;0.5;1"
                keyPoints="0;0.5;1"
                keySplines="0.4 0 0.6 1;0.4 0 0.6 1"
              />
            </circle>
          ))}
        </g>
      )}
    </svg>
  );
}

/** What an end camera sees: a light wedge into the court while the camera streams (still: the sweeping scan line
 *  and the blinking lamp went on 2026-12-22, a control room does not perform). */
function ViewCone({ x, dir, on }: { x: number; dir: 1 | -1; on: boolean }) {
  const reach = x + dir * 122;
  return (
    <g style={{ opacity: on ? 1 : 0.35 }}>
      <path d={`M ${x} 50 L ${reach} -4 L ${reach} 104 Z`} fill="#ceff65" fillOpacity={on ? 0.07 : 0.03} />
    </g>
  );
}

/** Where the third to the ninth camera are drawn, in that order: beside the court, both sides in turn. The upper left
 *  comes late, the card's "2 of 4 cameras live" stands there. */
const SIDE_CAMS: [x: number, y: number][] = [
  [100, 106.5],
  [100, -6.5],
  [45, 106.5],
  [155, -6.5],
  [155, 106.5],
  [45, -6.5],
  [127.5, -6.5],
];

/** The same wedge from a long side. */
function SideCone({ at: [x, y], on }: { at: [x: number, y: number]; on: boolean }) {
  const far = y < 50 ? 100 : 0;
  return (
    <g style={{ opacity: on ? 1 : 0.35 }}>
      <path d={`M ${x} ${y} L ${x - 42} ${far} L ${x + 42} ${far} Z`} fill="#ceff65" fillOpacity={on ? 0.07 : 0.03} />
    </g>
  );
}

function CamMark({ x, y = 50, on }: { x: number; y?: number; on: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-4.5" y="-4.5" width="9" height="9" rx="2.5" fill="#080908" stroke={on ? "#ceff65" : "#3a4a3e"} strokeWidth="1" />
      <circle r="1.8" fill={on ? "#ceff65" : "#3a4a3e"} />
    </g>
  );
}

/** The ticker along the bottom of the brand pages. Decorative: the words are
 *  what the product does, in the club's heading face. */
export function Marquee({ items, className = "" }: { items: string[]; className?: string }) {
  const track = (hidden: boolean) => (
    <div className="marquee-track" aria-hidden={hidden || undefined}>
      {items.map((t, i) => (
        <span key={t} className="flex items-center gap-[2.25rem]">
          <span className={`display text-3xl sm:text-4xl ${i % 2 ? "outline-text" : ""}`}>{t}</span>
          <Ball size={18} />
        </span>
      ))}
    </div>
  );
  return (
    <div className={`marquee select-none ${className}`} aria-hidden>
      {track(false)}
      {track(true)}
    </div>
  );
}
