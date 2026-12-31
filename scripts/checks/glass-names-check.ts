// Offline test of the line cameras' names (lib/glass.ts, camLabel): a camera goes by the glass it stands at, in the
// visitor's language. A second. From var-replay run: node --import tsx scripts/checks/glass-names-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { sideLabel } from "../../components/points-strip";
import { glassNames } from "../../lib/glass";
import { camLabel, makeT } from "../../lib/i18n/translate";
import type { CourtMarks } from "../../lib/types";

const game = (more: Partial<CourtMarks>): CourtMarks => ({ run: "multi_1", sides: { "1": "North", "2": "South" }, marks: [], ...more });
const named = (games: CourtMarks[]) => Object.fromEntries(glassNames(games));

test("one camera at each glass", () => {
  const glass = { "court3-det-cam1": 1, "court3-det-local": 2 } as const;
  assert.deepEqual(named([game({ left: 1, glass })]), { "court3-det-cam1": "Left glass", "court3-det-local": "Right glass" });
  assert.deepEqual(named([game({ left: 2, glass })]), { "court3-det-cam1": "Right glass", "court3-det-local": "Left glass" });
});

test("two cameras at one glass are told apart", () => {
  assert.deepEqual(named([game({ left: 1, glass: { "court3-det-pi3cam1": 2, "court3-det-local": 2, "court3-det-cam1": 1 } })]), {
    "court3-det-cam1": "Left glass", "court3-det-local": "Right glass 1", "court3-det-pi3cam1": "Right glass 2",
  });
});

test("where nobody has said which side is left: the end's own name, or its number", () => {
  const glass = { "court1-det-a": 1, "court1-det-b": 2 } as const;
  assert.deepEqual(named([game({ glass })]), { "court1-det-a": "Glass · North end", "court1-det-b": "Glass · South end" });
  assert.deepEqual(named([game({ glass, sides: { "1": "n", "2": "Bar" } })]), { "court1-det-a": "Glass · North end", "court1-det-b": "Glass · Bar" });
  assert.deepEqual(named([game({ glass, sides: {} })]), { "court1-det-a": "Glass · 1", "court1-det-b": "Glass · 2" });
});

test("the newest game says where a camera stands now; an older court computer says nothing", () => {
  const before = game({ left: 1, glass: { "court3-det-cam1": 1, "court3-det-cam2": 1 } });
  assert.deepEqual(named([before, game({ left: 1, glass: { "court3-det-cam1": 2 } })]), { "court3-det-cam1": "Right glass", "court3-det-cam2": "Left glass 2" });
  assert.deepEqual(named([game({})]), {});
});

test("the words in the three languages", () => {
  const say = (label: string) => [camLabel("en", label), camLabel("ru", label), camLabel("az", label)];
  assert.deepEqual(say("Left glass"), ["Left glass", "Левое стекло", "Sol şüşə"]);
  assert.deepEqual(say("Right glass 2"), ["Right glass 2", "Правое стекло 2", "Sağ şüşə 2"]);
  assert.deepEqual(say("Glass · North end"), ["Glass · North end", "Стекло · Северная сторона", "Şüşə · Şimal tərəfi"]);
  assert.deepEqual(say("Glass · Bar 2"), ["Glass · Bar 2", "Стекло · Bar 2", "Şüşə · Bar 2"]);
  assert.deepEqual(say("Glass · 1"), ["Glass · 1", "Стекло · 1", "Şüşə · 1"]);
  // the names that were there stay as they were
  assert.deepEqual(say("Detector · cam1"), ["Detector · cam1", "Детектор · cam1", "Detektor · cam1"]);
  assert.deepEqual(say("North end"), ["North end", "Северная сторона", "Şimal tərəfi"]);
  assert.deepEqual(say("Glasgow"), ["Glasgow", "Glasgow", "Glasgow"]);
});

test("a call says the glass as its camera does", () => {
  const g = game({ left: 1 });
  assert.equal(sideLabel(g, 1, makeT("az")), camLabel("az", "Left glass"));
  assert.equal(sideLabel(g, 2, makeT("ru")), camLabel("ru", "Right glass"));
  assert.equal(sideLabel(g, null, makeT("en")), "");
  assert.equal(sideLabel(game({}), 1, makeT("az")), "Şimal");
  assert.equal(sideLabel(game({ sides: {} }), 2, makeT("en")), "side 2");
});
