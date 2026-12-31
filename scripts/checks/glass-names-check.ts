// Offline test of the line cameras' names (lib/glass.ts, camLabel): a camera goes by the glass it stands at, in the
// visitor's language. A second. From var-replay run: node --import tsx scripts/checks/glass-names-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { sideLabel } from "../../components/points-strip";
import { glassNames, showsNothing, smallName, spotsOf } from "../../lib/glass";
import { camLabel, makeT } from "../../lib/i18n/translate";
import type { CameraConfig, CourtMarks } from "../../lib/types";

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

/** Where each picture lies, as one word each: "1" the court camera of the first half, "1<" / "1>" a small one in its upper left / right corner. */
const places = (cams: CameraConfig[], games: CourtMarks[]) => {
  const spots = spotsOf(cams, games);
  return spots && cams.map((c) => { const s = spots.get(c.path); return s ? `${s.half}${s.small ? (s.small === "left" ? "<" : ">") : s.two ? "+" : ""}` : "-"; }).join(" ");
};
const cam = (path: string, label = path, group: "var" | "detector" = "detector"): CameraConfig => ({ path, label, fps: 60, group });
const NORTH = cam("court3-north", "North end", "var"), SOUTH = cam("court3-south", "South end", "var");
const CAM1 = cam("court3-det-cam1"), LOCAL = cam("court3-det-local"), PI = cam("court3-det-pi3cam1"), PI2 = cam("court3-det-pi3cam2");

test("two security cameras: each line camera lies on the picture of its own end", () => {
  const glass = { "court3-det-cam1": 1, "court3-det-local": 2 } as const;
  assert.equal(places([NORTH, SOUTH, CAM1, LOCAL], [game({ left: 1, glass })]), "1 2 1> 2>");
  assert.equal(places([SOUTH, NORTH, CAM1, LOCAL], [game({ left: 1, glass })]), "1 2 2> 1>", "the court cameras the other way round");
  assert.equal(places([NORTH, SOUTH, CAM1, LOCAL], [game({ glass, sides: { "1": "s", "2": "n" } })]), "1 2 2> 1>", "side 1 is the south end");
  assert.equal(places([NORTH, SOUTH, CAM1, LOCAL], [game({ glass, sides: { "1": "South", "2": "Bar" } })]), "1 2 2> 1>", "one name is enough");
  assert.equal(places([NORTH, SOUTH, LOCAL], [game({ glass })]), "1 2 2>", "one line camera");
  assert.equal(places([NORTH, SOUTH, CAM1], [game({ glass }), game({ glass: { "court3-det-cam1": 2 } })]), "1 2 2>", "it was moved: the newest game is right");
});

test("two line cameras at one end take its two corners, and the court camera's name makes room", () => {
  const glass = { "court3-det-cam1": 1, "court3-det-local": 2, "court3-det-pi3cam1": 2, "court3-det-pi3cam2": 1 } as const;
  assert.equal(places([NORTH, SOUTH, CAM1, LOCAL, PI, PI2], [game({ glass })]), "1+ 2+ 1< 2< 2> 1>");
  assert.equal(places([NORTH, SOUTH, LOCAL, PI], [game({ glass })]), "1 2+ 2< 2>");
});

test("before the first call, and where the ends have no such names: one each", () => {
  assert.equal(places([NORTH, SOUTH, CAM1, LOCAL], []), "1 2 1> 2>");
  assert.equal(places([NORTH, SOUTH, CAM1, LOCAL], [game({ glass: { "court3-det-cam1": 2 } })]), "1 2 2> 1>", "one is known, the other one takes the empty half");
  assert.equal(places([NORTH, SOUTH, CAM1, LOCAL, PI], [game({ glass: { "court3-det-cam1": 2 } })]), "1+ 2 2> 1< 1>");
  const named = [cam("a", "Bar", "var"), cam("b", "Door", "var"), CAM1, LOCAL];
  assert.equal(places(named, [game({ glass: { "court3-det-cam1": 2, "court3-det-local": 1 } })]), "1 2 2> 1>");
  assert.equal(places([cam("a", "Camera", "var"), cam("b", "Camera", "var"), CAM1, LOCAL], [game({ glass: { "court3-det-cam1": 1, "court3-det-local": 2 }, sides: { "1": "Camera", "2": "Camera" } })]), "1 2 1> 2>");
});

test("every other number of cameras shares the room evenly, as before", () => {
  const glass = { "court3-det-cam1": 1, "court3-det-local": 2 } as const;
  const g = [game({ glass })];
  assert.equal(places([NORTH, SOUTH], g), null);
  assert.equal(places([NORTH, CAM1, LOCAL], g), null);
  assert.equal(places([CAM1, LOCAL], g), null);
  assert.equal(places([CAM1], g), null);
  assert.equal(places([NORTH, SOUTH, cam("court3-side", "Side", "var"), CAM1], g), null);
  assert.equal(places([NORTH, SOUTH, CAM1, LOCAL, PI], [game({ glass: { "court3-det-cam1": 1, "court3-det-local": 1, "court3-det-pi3cam1": 1 } })]), null, "three at one glass");
  // (a security camera's group may be missing)
  assert.equal(places([{ path: "n", label: "North end", fps: 25 }, { path: "s", label: "South end", fps: 25 }, CAM1], g), "1 2 1>");
});

test("the name on a small one: short, and never the same one twice at one end", () => {
  const one = { half: 1, small: "right" } as const, [first, second] = [{ half: 1, small: "left", two: true }, { half: 1, small: "right", two: true }] as const;
  assert.deepEqual(["Left glass", "Glass · North end", "Detector · cam1"].map((x) => smallName(x, one)), ["Left glass", "Glass", "Glass"]);
  for (const x of ["Left glass 1", "Glass · North end 1", "Detector · cam1"]) assert.equal(smallName(x, first), "Glass 1", x);
  for (const x of ["Left glass 2", "Glass · North end 2", "Detector · Pi 5 cam 2"]) assert.equal(smallName(x, second), "Glass 2", x);
  assert.deepEqual(["en", "ru", "az"].map((l) => camLabel(l as "en", smallName("Right glass 2", second))), ["Glass 2", "Стекло 2", "Şüşə 2"]);
});

test("a security camera without a picture gives its large place back, but not for a short hole", () => {
  const min = 60_000, at = 1000 * min, gap = { kind: "gap", msg: "rc.tile.gap" };
  assert.equal(showsNothing({ kind: "gap", msg: "rc.tile.stopped" }, [[0, at - 40 * min]], at), true, "it stopped 40 minutes ago");
  assert.equal(showsNothing(gap, [[0, at - 40 * min], [at + 30 * min, at + 60 * min]], at), true, "it was off for long, and records again later");
  assert.equal(showsNothing(gap, [[0, at - 20_000], [at + 20_000, at + 60 * min]], at), false, "a hole of 40 seconds");
  assert.equal(showsNothing({ kind: "gap", msg: "rc.tile.stopped" }, [[0, at - 15_000]], at), false, "live, and the last pictures have not been written down yet");
  assert.equal(showsNothing(gap, undefined, at), true, "nothing recorded at all");
  assert.equal(showsNothing({ kind: "error", msg: "lg.noPicture" }, [[0, at]], at), true, "this browser cannot show it");
  assert.equal(showsNothing({ kind: "error", msg: "rc.tile.reconnect" }, [[0, at]], at), false);
  for (const kind of ["ok", "loading", "none"]) assert.equal(showsNothing({ kind }, [[0, at]], at), false, kind);
  assert.equal(showsNothing(undefined, undefined, null), false);
  assert.equal(showsNothing(gap, [], null), false);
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
