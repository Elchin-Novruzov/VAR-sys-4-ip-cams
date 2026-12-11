import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image on the VPS runs the standalone server; video bytes are
  // proxied by route handlers on the Node runtime, never through a CDN.
  output: "standalone",
  // Output tracing must never copy media into the build: it copied this folder's own clips/ (18 MB of saved and
  // drawn clips, reached through lib/clips.ts's paths) into .next/standalone, and on the court PC recordings/ is a
  // junction to 4.4 h of test footage on D:. "*" matches every route and the server's own trace. These globs work
  // where the VPS builds (Linux; its Docker context has neither folder). Next 16.2 on Windows joins them with the
  // project path into backslash globs that its picomatch reads as escapes, so they never match there (checked
  // 2026-12-11 with Next's own picomatch): the court PC's simulation copy (padel_analytics court_web/rehearse.py)
  // leaves both folders out itself.
  outputFileTracingExcludes: { "*": ["clips/**", "recordings/**"] },
  // Pin the workspace root. The padel repo has other lockfiles higher up the
  // tree (a root package-lock.json, the labeling site), and Turbopack's
  // automatic root detection can pick an ancestor and break module
  // resolution. The labeling site hit exactly that.
  turbopack: {
    root: path.join(__dirname),
  },
  // `pnpm dev:lan` opened from another address than localhost (a phone, a tablet, the court PC's simulation with
  // its local VAR site on the development server, `rehearse.py --var-dev` since 2026-12-11): Next 16's dev server
  // refuses its dev-only pieces to other hosts, and the page then never starts (no players, no requests).
  // DEV_ORIGINS=192.168.1.68,... lets those hosts in. Development only: a production build ignores it.
  allowedDevOrigins: (process.env.DEV_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  // One website with the court PC's pages since 2026-12-09 (this address's /court, padel_analytics
  // inout/court_web): the two share one origin, so every VAR page gets a baseline -- never framed by another
  // site, no plugins, no <base>, forms only to this site. Scripts are not restricted here (Next's own inline
  // scripts would need nonces); the court pages send their own strict policy.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
