// Waiting for a 3D: the page's own code (components/review-desk.tsx, lib/scene-shelf.ts) against the court computer's (padel_analytics/inout/court_web/quick3d.py), 23 hours of made-up
// evenings in a quarter of a minute (2 January 2027; a reader wrote it, and found thirteen ways in which somebody waited for nothing). No site, no browser, no graphics card.
// From var-replay run  node --import tsx --test scripts/checks/evenings-check.ts      PYTHON  a Python with the court website's packages, where there is no venv beside it
// One evening in full: TSX_TSCONFIG_PATH=scripts/checks/evenings/tsconfig.json node --import tsx scripts/checks/evenings/stories.mts 263 263 1
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), "evenings"), SITE = path.resolve(HERE, "../../.."), COURT = path.join(SITE, "../padel_analytics/inout/court_web/quick3d.py");
type Result = { stories: number; hours: number; a_second: number; most: number; bad: Record<string, string[]> };
const play = <T,>(file: string, ...args: string[]) => new Promise<T>((done, no) => {
  const p = spawn(process.execPath, ["--import", "tsx", path.join(HERE, file), ...args], { cwd: SITE, windowsHide: true, env: { ...process.env, TSX_TSCONFIG_PATH: path.join(HERE, "tsconfig.json") } });
  let out = "";
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("exit", () => { const row = out.split("\n").find((l) => l.startsWith("RESULT ")); return row ? done(JSON.parse(row.slice(7))) : no(new Error(out.slice(-1500))); });
});

test("1,110 random evenings: nobody waits for ever, nothing is asked at every look", { skip: !existsSync(COURT) && "the court website's code is not beside this site" }, async () => {
  const all = await Promise.all([[1, 330], [331, 660], [661, 990], [1991, 2110]].map(([a, b]) => play<Result>("stories.mts", String(a), String(b)))), bad: Record<string, string[]> = {};
  for (const r of all) for (const [k, v] of Object.entries(r.bad)) (bad[k] ??= []).push(...v);
  const of = (s: string) => Object.entries(bad).filter(([k]) => k.startsWith(s)).flatMap(([k, v]) => v.map((x) => `${k}: ${x}`)), n = all.reduce((x, r) => x + r.stories, 0);
  console.log(`${n} evenings, ${all.reduce((x, r) => x + r.hours, 0).toFixed(1)} hours; a page asks ${Math.max(...all.map((r) => r.a_second)).toFixed(2)} times a second, at most ${Math.max(...all.map((r) => r.most))} times in three\n${Object.entries(bad).map(([k, v]) => `  ${k}: ${v.length}`).join("\n")}`);
  for (const never of ["broke", "stands for ever without its 3D", "taken for one on its way", "one 3D twice on the page", "a standing picture goes on asking"]) assert.deepEqual(of(never), [], never);
  // (what is left happens on a computer two and a half times slower than ours, or while the 3D's program is loading and two people wait)
  assert.ok(of("held to the end of its patience").length <= 3, of("held to the end of its patience").join("\n"));
  assert.ok(of("a standing picture waits long").length <= 3, of("a standing picture waits long").join("\n"));
  // (more than eight times in the last minute, where a picture plays on: at double speed, or through holes. It was 38 times where it played right behind the live picture)
  const often = of("a playing picture asks often");
  assert.ok(often.length <= 20 && often.every((x) => Number(/: (\d+) in /.exec(x)?.[1]) <= 20), often.join("\n"));
  assert.ok(Math.max(...all.map((r) => r.a_second)) < 0.13 && Math.max(...all.map((r) => r.most)) <= 9);
});

// (2 January 2027: the next 3D was begun before its seconds were recorded, the program stood there, and the 3D on the screen got no more pieces: 7 s behind live the picture stood for 4 s in most minutes)
test("right behind the live picture it hardly stands", { skip: !existsSync(COURT) && "the court website's code is not beside this site" }, async () => {
  const all = Object.assign({}, ...(await Promise.all([["6,0", "7,0"], ["8,0", "10,0"], ["9,3", "12,3"]].map((a) => play<Record<string, number[]>>("live.mts", ...a))))) as Record<string, number[]>;
  console.log(Object.entries(all).map(([k, v]) => { const [behind, late] = k.split(","); return `  ${behind} s behind live${late === "0" ? "" : `, the north camera ${late} s late`}: the longest stand of a minute ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)} s, at most ${Math.max(...v)}`; }).join("\n"));
  for (const [k, v] of Object.entries(all)) assert.ok(Math.max(...v) < 2, `${k}: ${v.join(" ")}`);
});
