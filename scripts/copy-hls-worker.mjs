// Copies hls.js's transmuxer worker (node_modules/hls.js/dist/hls.worker.js) to public/hls.worker.js, the file
// lib/hls-loader.ts hands the replay and live players (2026-12-10). package.json runs it before every build and
// dev start ("prebuild", "predev", "predev:lan": pnpm runs a script's pre script first), so the worker always
// comes from the hls.js that is installed: hls.js's page side and its worker talk in messages that are no stable
// interface, a worker of another version must never run beside the page's hls.js. The copy is generated and
// git-ignored (/public/hls.worker.js); the Docker build makes its own (`RUN pnpm build`, then public/ is copied).
//
// Never stops a build or the dev server: without the file the page's check finds nothing and the players
// transmux on the main thread, as before.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public", "hls.worker.js");

try {
  const require = createRequire(path.join(root, "package.json"));
  const pkgFile = require.resolve("hls.js/package.json");
  const { version } = JSON.parse(readFileSync(pkgFile, "utf8"));
  const src = path.join(path.dirname(pkgFile), "dist", "hls.worker.js");
  const code = readFileSync(src, "utf8")
    // the source map is not shipped (and a blob: worker could not find it): no devtools 404 for it
    .replace(/\n\/\/# sourceMappingURL=\S+\s*$/, "\n");
  // the page checks the same line before it uses the worker (lib/hls-loader.ts)
  if (!code.includes(`hls.js version ${version}`)) {
    throw new Error(`${path.relative(root, src)} does not say "hls.js version ${version}"`);
  }
  let same = false;
  try {
    same = readFileSync(out, "utf8") === code;
  } catch {
    // not there yet
  }
  if (!same) {
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, code);
  }
  console.log(`hls.js ${version} worker -> public/hls.worker.js${same ? " (unchanged)" : ""}`);
} catch (err) {
  rmSync(out, { force: true });
  console.warn(`hls.js worker not copied (${err instanceof Error ? err.message : err}): the players will transmux on the main thread`);
}
