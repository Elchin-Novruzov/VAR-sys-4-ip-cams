import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // hls.js's own minified transmuxer worker, copied in by scripts/copy-hls-worker.mjs (generated, git-ignored)
    "public/hls.worker.js",
    // the stand-ins of scripts/checks/evenings-check.ts (for React, for a page and for the court's computer)
    "scripts/checks/evenings/**",
  ]),
]);

export default eslintConfig;
