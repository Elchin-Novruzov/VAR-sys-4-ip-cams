// Stops a build that would go out without the repair of React in patches/next@16.2.10.patch (2026-12-24). Next.js
// 16.2.x carries a React of 17 March 2026 that can lose the wake-up of a page it is waiting for: the answer of
// router.refresh() or of a link has arrived in full, and nothing on the screen changes until the page is loaded again
// (react/react#37805; React repaired it a week later, #36134, and no 16.2.x has it). `pnpm install` puts the repair in;
// an older node_modules folder does not have it. package.json runs this before every build. A Next.js from 16.3 on
// brings a newer React: then the patch and this file can go (HANDOVER "The page that never came").
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const next = createRequire(path.join(root, "package.json")).resolve("next/package.json");
const { version } = JSON.parse(readFileSync(next, "utf8"));
if (version.startsWith("16.2.")) {
  const code = readFileSync(path.join(path.dirname(next), "dist/compiled/react-dom/cjs/react-dom-client.production.js"), "utf8");
  const ping = /function pingSuspendedRoot\([\s\S]*?\n}/.exec(code)?.[0] ?? "";
  // once for a wake-up outside of drawing, once more (the repair) for one that comes while the page is drawn
  if (ping.split("workInProgressRootPingedLanes |= pingedLanes").length !== 3) {
    console.error(`The Next.js ${version} in node_modules has not got the repair of patches/next@16.2.10.patch: run "pnpm install", then build again.`);
    process.exit(1);
  }
  console.log(`Next.js ${version} with the repaired React`);
}
