// Draws public/court-wait/*.webp: the court that stands on the replay page while its 3D is being made (components/review-desk.tsx, CourtParts). Four pictures of
// one size that are laid over each other: the faint court; its floor and lines; net and glass; players and ball. They are finished pictures on purpose, and of
// exactly twice and three times the 400 px they are shown at: the court's own screen left black holes in a drawing that it had to make itself.
// Run from a folder with playwright-core installed (scripts/checks/README.md):  node <here>/court-wait.mjs [folder]
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(process.cwd() + "/");
const { chromium } = require("playwright-core");
const OUT = process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "court-wait");
const W = 400, H = 220; // as they are shown, CSS px

// A court of 10 x 20 m, seen from above one corner: x across it, y along it, z up (m) -> a place in the drawing (320 x 176)
const r = (v) => Math.round(v * 100) / 100;
const P = (x, y, z = 0) => `${r(16 + 9.6 * y + 9.6 * x)} ${r(115 - 4.25 * y + 4.25 * x - 8 * z)}`;
const line = (...p) => `M${p.map((q) => P(...q)).join("L")}`;
const area = (...p) => `${line(...p)}Z`;

const FLOOR = area([0, 0], [0, 20], [10, 20], [10, 0]);
const LINES = [line([0, 3.05], [10, 3.05]), line([0, 16.95], [10, 16.95]), line([5, 2.85], [5, 17.15])].join("");
const HIGH = 3, LOW = 2.25; // the glass at the ends and in the corners, the mesh between them
const BACK = [area([0, 0], [0, 0, HIGH], [0, 4, HIGH], [0, 4]), area([0, 16], [0, 16, HIGH], [0, 20, HIGH], [0, 20]), area([0, 20], [0, 20, HIGH], [10, 20, HIGH], [10, 20])];
const MESH = area([0, 4], [0, 4, LOW], [0, 16, LOW], [0, 16]);
const FRONT = [
  area([0, 0], [0, 0, HIGH], [10, 0, HIGH], [10, 0]), area([10, 0], [10, 0, HIGH], [10, 4, HIGH], [10, 4]), area([10, 16], [10, 16, HIGH], [10, 20, HIGH], [10, 20]),
  area([10, 4], [10, 4, LOW], [10, 6, LOW], [10, 6]), area([10, 14], [10, 14, LOW], [10, 16, LOW], [10, 16]),
];
const posts = (at, from, to, high) => Array.from({ length: Math.round((to - from) / 2) + 1 }, (_, i) => line(at(from + 2 * i), [...at(from + 2 * i), high])).join("");
const BACK_POSTS = posts((v) => [0, v], 0, 4, HIGH) + posts((v) => [0, v], 6, 14, LOW) + posts((v) => [0, v], 16, 20, HIGH) + posts((v) => [v, 20], 2, 10, HIGH);
const FRONT_POSTS = posts((v) => [v, 0], 0, 10, HIGH) + posts((v) => [10, v], 2, 4, HIGH) + line([10, 6], [10, 6, LOW]) + line([10, 14], [10, 14, LOW]) + posts((v) => [10, v], 16, 20, HIGH);
const BACK_TOP = line([0, 0, HIGH], [0, 4, HIGH], [0, 4, LOW], [0, 16, LOW], [0, 16, HIGH], [0, 20, HIGH], [10, 20, HIGH]);
const FRONT_TOP = line([0, 0, HIGH], [10, 0, HIGH], [10, 4, HIGH], [10, 4, LOW], [10, 6, LOW]) + line([10, 14, LOW], [10, 16, LOW], [10, 16, HIGH], [10, 20, HIGH]);
const TAPE = `M${P(0, 10, 0.95)}Q${P(5, 10, 0.81)} ${P(10, 10, 0.95)}`;
const NET = `M${P(0, 10)}L${P(0, 10, 0.95)}Q${P(5, 10, 0.81)} ${P(10, 10, 0.95)}L${P(10, 10)}Z`;

const WHITE = "#f4f4f1", BLUE = "#86bcff", RED = "#ff5a64"; // (the two teams, as on every page)
const svg = (body, defs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 176" fill="none" stroke-linejoin="round"><defs>${defs}</defs>${body}</svg>`;

const far = svg(`<g stroke="${WHITE}">
  <path d="${FLOOR}" fill="${WHITE}" fill-opacity=".035" stroke-width=".8" stroke-opacity=".34"/>
  <path d="${LINES}" stroke-width=".8" stroke-opacity=".32"/>
  <path d="${BACK_TOP}${FRONT_TOP}" stroke-width=".7" stroke-opacity=".22"/>
  <path d="${BACK_POSTS}${FRONT_POSTS}" stroke-width=".6" stroke-opacity=".12"/>
  <path d="${TAPE}" stroke-width=".7" stroke-opacity=".26"/></g>`);

// (lit in its middle, as a court is by its lamps)
const floor = svg(`<path fill="#08264b" d="${area([0, 0], [10, 0], [10, 20], [10, 20, -0.5], [10, 0, -0.5], [0, 0, -0.5])}"/>
  <path fill="url(#turf)" d="${FLOOR}"/>
  <path d="${LINES}" stroke="${WHITE}" stroke-width="1.15"/>
  <path d="${FLOOR}" stroke="${WHITE}" stroke-opacity=".5" stroke-width=".7"/>`,
`<radialGradient id="turf" gradientUnits="userSpaceOnUse" cx="160" cy="88" r="150" gradientTransform="translate(160 88) scale(1 .44) translate(-160 -88)"><stop stop-color="#0f5fae"/><stop offset="1" stop-color="#0a4484"/></radialGradient>`);

const glass = svg(`<path d="${MESH}" fill="${WHITE}" fill-opacity=".035"/>
  <path d="${BACK.join("")}" fill="#cfe4ff" fill-opacity=".09"/>
  <path d="${BACK_POSTS}" stroke="${WHITE}" stroke-opacity=".3" stroke-width=".7"/>
  <path d="${BACK_TOP}" stroke="${WHITE}" stroke-opacity=".72" stroke-width=".8"/>
  <path d="${NET}" fill="#050b14" fill-opacity=".36"/>
  <path d="${TAPE}" stroke="${WHITE}" stroke-width="1.4" stroke-linecap="round"/>
  <path d="${line([0, 10], [0, 10, 1.1])}${line([10, 10], [10, 10, 1.1])}" stroke="${WHITE}" stroke-width="1.5" stroke-linecap="round"/>
  <path d="${FRONT.join("")}" fill="#cfe4ff" fill-opacity=".075"/>
  <path d="${FRONT_POSTS}" stroke="${WHITE}" stroke-opacity=".34" stroke-width=".7"/>
  <path d="${FRONT_TOP}" stroke="${WHITE}" stroke-opacity=".8" stroke-width=".8"/>`);

// Somebody who waits for the ball: 100 high, his feet at 0 0, turned to the right
const SKIN = "#c9a58b", DARK = "#10151c";
const figure = (shirt) => `<g stroke-linecap="round">
  <path d="M-4 -47L-7 -26 -14 -4" stroke="${SKIN}" stroke-width="6"/><path d="M5 -47L13 -27 10 -4" stroke="${SKIN}" stroke-width="6"/>
  <path d="M-14 -2.5H-8M10 -2.5H17" stroke="${WHITE}" stroke-width="5"/>
  <path d="M-7 -50H8L16 -31 6 -29 1 -39 -4 -29 -13 -32Z" fill="${DARK}" stroke="${DARK}" stroke-width="3"/>
  <path d="M1 -73L-3 -60 12 -58" stroke="${SKIN}" stroke-width="4.6"/>
  <path d="M-6 -76Q4 -82 13 -76L10 -49H-8Z" fill="${shirt}" stroke="${shirt}" stroke-width="4"/>
  <path d="M-6 -76Q-3 -62 -8 -49L-2 -49Q0 -64 -1 -78Z" fill="#000" fill-opacity=".16"/>
  <path d="M10 -73L17 -61 25 -65" stroke="${SKIN}" stroke-width="4.6"/>
  <path d="M25 -65L29 -72" stroke="${DARK}" stroke-width="3"/>
  <ellipse cx="33.5" cy="-81" rx="6.4" ry="8.6" transform="rotate(24 33.5 -81)" fill="${DARK}" stroke="${WHITE}" stroke-width="1.3"/>
  <path d="M6 -84L7 -80" stroke="${SKIN}" stroke-width="5"/>
  <circle cx="8" cy="-91" r="6.4" fill="${SKIN}"/><path d="M1.4 -89A6.8 6.8 0 0 1 13.6 -94.6Q8 -94 5 -88Z" fill="#241c18"/></g>`;
const at = (x, y, z = 0) => P(x, y, z).split(" ").map(Number);
const man = ([x, y, shirt, turn]) => { const [u, v] = at(x, y); return `<g transform="translate(${u} ${v}) scale(${0.165 * turn} .165)">${figure(shirt)}</g>`; };
const shade = (x, y, k = 1) => { const [u, v] = at(x, y); return `<ellipse cx="${u + 0.8}" cy="${v - 0.2}" rx="${4.6 * k}" ry="${2 * k}" fill="url(#shade)"/>`; };
// (both teams look at the net; whoever stands further away is drawn first)
const MEN = [[2.7, 17.2, RED, -1], [7.5, 15.9, RED, -1], [2.9, 6.4, BLUE, 1], [6.9, 5.2, BLUE, 1]].sort((a, b) => a[0] - a[1] - (b[0] - b[1]));
const BALL = [5.2, 12.1, 1.7];
const play = svg(`${MEN.map(([x, y]) => shade(x, y)).join("")}${shade(BALL[0], BALL[1], 0.4)}${MEN.map(man).join("")}
  <circle cx="${at(...BALL)[0]}" cy="${at(...BALL)[1]}" r="1.7" fill="#dff23c"/>`,
`<radialGradient id="shade"><stop stop-color="#02060c" stop-opacity=".62"/><stop offset=".55" stop-color="#02060c" stop-opacity=".34"/><stop offset="1" stop-color="#02060c" stop-opacity="0"/></radialGradient>`);

const browser = await chromium.launch({ channel: "chrome", args: ["--disable-gpu"] });
try {
  const page = await browser.newPage();
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, drawing] of Object.entries({ far, floor, glass, play })) for (const n of [2, 3]) {
    const url = await page.evaluate(async ([text, w, h]) => {
      const picture = new Image(w, h), canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
      picture.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text.replace("<svg ", `<svg width="${w}" height="${h}" `));
      await picture.decode();
      canvas.getContext("2d").drawImage(picture, 0, 0, w, h);
      return canvas.toDataURL("image/webp", 0.8);
    }, [drawing, n * W, n * H]);
    const file = path.join(OUT, `${name}-${n}x.webp`);
    fs.writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
    console.log(file, n * W, "x", n * H, fs.statSync(file).size, "bytes");
  }
} finally {
  await browser.close();
}
