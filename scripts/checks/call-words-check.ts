// Offline test of the words under IN / OUT in the drawings (lib/overlay-draw.ts): the court's computer sends them in
// English. A second. From var-replay run: node --import tsx scripts/checks/call-words-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { reasonWords } from "../../lib/overlay-draw";

test("a call's reason in the visitor's language", () => {
  const two = "GLASS FIRST · fixed by the players (was IN)";
  assert.equal(reasonWords("en", two), two);
  assert.equal(reasonWords("ru", two), "сначала стекло · исправлено игроками (было IN)");
  assert.equal(reasonWords("az", two), "əvvəl şüşəyə dəydi · oyunçular düzəltdi (əvvəl IN idi)");
  assert.equal(reasonWords("ru", "FLOOR FIRST"), "сначала пол");
  assert.equal(reasonWords("az", "FLOOR FIRST"), "əvvəl yerə dəydi");
  assert.equal(reasonWords("ru", "DOUBLE BOUNCE · 2ND TRACK"), "два отскока · 2ND TRACK", "what is not in the list stays as it came");
});

test("every reason the court's computer can send for a ball at the glass has its words", async () => {
  // court_web/overlay_agent.py REASON and decide(): read from the program itself, so a new one is not forgotten here
  const { readFileSync } = await import("node:fs");
  const py = readFileSync(new URL("../../../padel_analytics/inout/court_web/overlay_agent.py", import.meta.url), "utf8");
  const reasons = [...py.slice(py.indexOf("REASON = {"), py.indexOf("}", py.indexOf("REASON = {"))).matchAll(/": "([A-Z() -]+)"/g)].map((m) => m[1]).filter((r) => r !== "GUTTER ANGLE");
  assert.ok(reasons.length >= 6, String(reasons));
  for (const r of [...reasons, "both cameras agree", "decided by this camera", "the players: not a call", "fixed by the players (was IN)", "fixed by the players (was OUT)"])
    for (const lang of ["ru", "az"] as const) assert.notEqual(reasonWords(lang, r), r, `${lang}: ${r}`);
});
