// What is asked for before it is needed (2026-12-29), by itself, a second, no site and no browser: which pieces the live page brings
// (lib/live-opening.ts), how they reach the player (lib/live-opening-client.ts), and what the replay fetches while nobody touches it
// (lib/replay-ahead.ts). From var-replay run  node --import tsx --test scripts/checks/opening-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import type Hls from "hls.js";
import { openingPieces, openingScript } from "../../lib/live-opening";
import { openingLoaders } from "../../lib/live-opening-client";
import { ReadAhead } from "../../lib/replay-ahead";

/** Two whole pictures 2 s apart, 0.2 s a piece, `more` pieces after the second. */
const list = (more: number) => ['#EXTM3U', '#EXT-X-MAP:URI="init.mp4?s=1"', ...Array.from({ length: 10 + more }, (_, i) =>
  `#EXT-X-PART:DURATION=0.2,URI="p${i}.mp4?s=1"${i % 10 === 0 ? ",INDEPENDENT=YES" : ""}`)].join("\n");
const turn = () => new Promise((r) => setTimeout(r, 5));

test("live: the pieces from the last whole picture before the moment shown", () => {
  assert.deepEqual(openingPieces(list(8), 1.4), ["init.mp4?s=1", ...[10, 11, 12, 13, 14, 15, 16, 17].map((i) => `p${i}.mp4?s=1`)]);
  const early = openingPieces(list(3), 1.4);
  assert.equal(early[1], "p0.mp4?s=1", "the newest whole picture is too new: the one before it");
  assert.equal(early.length, 14);
  assert.deepEqual(openingPieces(list(3), 9), [], "further back than the list goes: the page opens as before");
  assert.deepEqual(openingPieces("", 1.4), []);
  assert.deepEqual(openingPieces(list(8).replace("p12.mp4?s=1\"", "p12.mp4?s=1\",GAP=YES"), 1.4), [], "a hole in it");
});

test("the page's first script: only on a line where it helps, and nothing in it can end it", async () => {
  const run = (protocol: string, connection: object | undefined, text = {}) => {
    const asked: string[] = [], window: Record<string, unknown> = {};
    const script = openingScript({ text, media: ["/a", "/b"] });
    assert.ok(!script.includes("</"));
    vm.runInNewContext(script, {
      window, navigator: { connection }, performance: { getEntriesByType: () => [{ nextHopProtocol: protocol, responseStart: 7 }] },
      fetch: (u: string) => { asked.push(u); return Promise.reject(new Error("no network")); },
    });
    return { asked, held: window.__padelOpening as { media: Record<string, Promise<unknown>>; text: object } | undefined };
  };
  const got = run("h2", undefined, { "/l": "</script>" });
  assert.deepEqual(got.asked, ["/a", "/b"]);
  assert.equal(await got.held!.media["/a"], null, "one that did not come is said so, never an error");
  assert.deepEqual(run("http/1.1", undefined).asked, []);
  assert.deepEqual(run("h2", { saveData: true }).asked, []);
  assert.deepEqual(run("h3", { effectiveType: "3g" }).asked, []);
});

test("the player takes each of them once, and asks the server itself for everything else", async () => {
  const asked: string[] = [], given: [string, unknown][] = [];
  class Base {
    stats = { loaded: 0, total: 0, loading: { start: 0, first: 0, end: 0 } };
    load(c: { url: string }) { asked.push(c.url); }
    abort() {}
    destroy() {}
  }
  const bytes = new TextEncoder().encode("#EXTM3U").buffer as ArrayBuffer;
  Object.assign(globalThis, {
    location: { href: "http://x/" },
    window: { __padelOpening: { at: performance.now(), text: { "/live": "L" }, media: { "/seg": Promise.resolve(bytes), "/list": Promise.resolve(bytes), "/bad": Promise.resolve(null) } } },
  });
  const Loader = openingLoaders({ DefaultConfig: { loader: Base } } as unknown as typeof Hls).fLoader as unknown as new (c: object) => Base & { load(c: object, o: object, cb: object): void };
  const go = (url: string, responseType = "") => new Loader({}).load({ url, responseType }, {}, { onSuccess: (r: { data: unknown; url: string }) => {
    assert.equal(r.url, "http://x" + url, "the whole address: hls.js builds its next questions on it");
    given.push([url, r.data]);
  } });
  go("/live"); go("/seg", "arraybuffer"); go("/list"); go("/bad", "arraybuffer"); go("/other");
  await turn();
  assert.deepEqual(given, [["/live", "L"], ["/seg", bytes], ["/list", "#EXTM3U"]]);
  assert.deepEqual(asked, ["/other", "/bad"]);
  go("/live"); go("/seg", "arraybuffer");
  assert.deepEqual(asked.slice(2), ["/live", "/seg"], "a second time it is the server's");
  const gone = new Loader({});
  (globalThis as unknown as { window: { __padelOpening: { media: Record<string, unknown> } } }).window.__padelOpening.media["/late"] = Promise.resolve(bytes);
  gone.load({ url: "/late", responseType: "arraybuffer" }, {}, { onSuccess: () => assert.fail("it was thrown away") });
  gone.destroy();
  await turn();
});

test("the replay: one likely piece at a time, none on a slow line, and a jump has the line", async () => {
  const asked: string[] = [], stopped: string[] = [];
  let answer: (() => void) | null = null;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
  globalThis.fetch = ((u: string, o: { signal: AbortSignal }) => new Promise((yes, no) => {
    asked.push(u);
    answer = () => yes(new Response("x"));
    o.signal.addEventListener("abort", () => { stopped.push(u); no(new Error("stopped")); });
  })) as typeof fetch;
  const r = new ReadAhead();
  r.next(["a", "b"], null); r.next(["a", "b"], 1.2);
  assert.deepEqual(asked, [], "how fast the line is, is not known yet; or it is slow");
  r.next(["a", "b"], 0.2); r.next(["a", "b"], 0.2);
  assert.deepEqual(asked, ["a"]);
  answer!(); await turn();
  r.next(["a", "b"], 0.2);
  assert.deepEqual(asked, ["a", "b"]);
  r.stop(["b", null]);
  assert.deepEqual(stopped, [], "the jump needs this very piece");
  r.stop(["c"]); await turn();
  assert.deepEqual(stopped, ["b"]);
  r.next(["a", "b"], 0.2);
  assert.deepEqual(asked, ["a", "b", "b"], "what was stopped is asked for again later");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { connection: { type: "cellular" } } });
  r.stop(); r.next(["z"], 0.2);
  assert.equal(asked.at(-1), "b", "not on a phone's own data");
});
