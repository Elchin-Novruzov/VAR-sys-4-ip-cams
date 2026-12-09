import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image on the VPS runs the standalone server; video bytes are
  // proxied by route handlers on the Node runtime, never through a CDN.
  output: "standalone",
  // Pin the workspace root. The padel repo has other lockfiles higher up the
  // tree (a root package-lock.json, the labeling site), and Turbopack's
  // automatic root detection can pick an ancestor and break module
  // resolution. The labeling site hit exactly that.
  turbopack: {
    root: path.join(__dirname),
  },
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
