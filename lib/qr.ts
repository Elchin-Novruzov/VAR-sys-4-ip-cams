/**
 * A QR code of a short text, for the court's touch screen: players take a saved clip with their phones
 * (lib/share-link.ts). Just what a link needs: bytes, error correction M (about a seventh of the code may be hidden by
 * a finger mark or a reflection), versions 1 to 10, 213 characters at most. No library for it: every module was
 * compared with python segno's (the court website's maker) for 24 texts and all eight masks, and the codes read back
 * with OpenCV (2026-12-23); scripts/checks/club-mode-check.mjs keeps three of them.
 */
export type Qr = { size: number; path: string };

/** Per version: error correction codewords in a block, then [blocks, data codewords in each]. */
const BLOCKS: [number, ...[number, number][]][] = [
  [10, [1, 16]],
  [16, [1, 28]],
  [26, [1, 44]],
  [18, [2, 32]],
  [24, [2, 43]],
  [16, [4, 27]],
  [18, [4, 31]],
  [22, [2, 38], [2, 39]],
  [22, [3, 36], [2, 37]],
  [26, [4, 43], [1, 44]],
];
/** The centres of the small squares. */
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

// GF(256), the field of the error correction
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correction(data: number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    gen.forEach((g, j) => {
      next[j] ^= g;
      next[j + 1] ^= mul(g, EXP[i]);
    });
    gen = next;
  }
  const rest = [...data, ...new Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const k = rest[i];
    if (k) gen.forEach((g, j) => (rest[i + j] ^= mul(g, k)));
  }
  return rest.slice(data.length);
}

/** The data with its error correction, in the order it is drawn. */
function codewords(bytes: Uint8Array, version: number): number[] {
  const [ec, ...groups] = BLOCKS[version - 1];
  const room = groups.reduce((n, [blocks, size]) => n + blocks * size, 0);
  const bits: number[] = [];
  const put = (value: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  put(4, 4); // bytes
  put(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const all: number[] = [];
  for (let i = 0; i < bits.length; i += 8) all.push(bits.slice(i, i + 8).reduce((v, b) => (v << 1) | b, 0));
  for (let pad = 0xec; all.length < room; pad ^= 0xec ^ 0x11) all.push(pad);

  const data: number[][] = [];
  let at = 0;
  for (const [blocks, size] of groups) for (let i = 0; i < blocks; i++) data.push(all.slice(at, (at += size)));
  const check = data.map((d) => correction(d, ec));
  const out: number[] = [];
  for (let i = 0; i < Math.max(...data.map((d) => d.length)); i++) for (const d of data) if (i < d.length) out.push(d[i]);
  for (let i = 0; i < ec; i++) for (const c of check) out.push(c[i]);
  return out;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** `value` followed by its check bits (BCH), as the version and the format are written. */
function withCheck(value: number, poly: number, bits: number): number {
  let rest = value << bits;
  for (let i = 31 - Math.clz32(rest); rest && i >= bits; i = 31 - Math.clz32(rest)) rest ^= poly << (i - bits);
  return (value << bits) | rest;
}

type Grid = Int8Array[]; // -1 = free, 0 = light, 1 = dark

/** Everything but the data: the corner squares, the lines between them, the small squares, the version. */
function frame(version: number): Grid {
  const n = version * 4 + 17;
  const g: Grid = Array.from({ length: n }, () => new Int8Array(n).fill(-1));
  const put = (x: number, y: number, dark: boolean | number) => {
    if (x >= 0 && y >= 0 && x < n && y < n) g[y][x] = dark ? 1 : 0;
  };
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const r = Math.max(Math.abs(dx), Math.abs(dy));
        put(cx + dx, cy + dy, r !== 2 && r !== 4);
      }
    }
  }
  const at = ALIGN[version - 1];
  for (const cy of at) {
    for (const cx of at) {
      if (g[cy][cx] !== -1) continue; // (a corner square is there)
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  for (let i = 8; i < n - 8; i++) {
    if (g[6][i] === -1) put(i, 6, i % 2 === 0);
    if (g[i][6] === -1) put(6, i, i % 2 === 0);
  }
  if (version >= 7) {
    const v = withCheck(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      put(a, b, (v >> i) & 1);
      put(b, a, (v >> i) & 1);
    }
  }
  format(g, 0); // (its place is kept free of data; written again with the mask chosen)
  return g;
}

/** The mask's number, twice, beside the corner squares. */
function format(g: Grid, mask: number) {
  const n = g.length;
  const f = withCheck(mask, 0x537, 10) ^ 0x5412; // (level M is 00: the mask alone)
  const bit = (i: number) => (f >> i) & 1;
  for (let i = 0; i < 15; i++) {
    // down column 8, past the dotted line
    g[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = bit(i);
    // along row 8, from the right
    g[8][i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i] = bit(i);
  }
  g[n - 8][8] = 1;
}

/** How hard a pattern is to read (the standard's four rules): the lowest is taken. */
function penalty(g: Grid): number {
  const n = g.length;
  let score = 0;
  let dark = 0;
  const line = (at: (i: number) => number) => {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && at(i) === at(i - 1)) run++;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    // dark-light-dark-dark-dark-light-dark with four light ones on a side: looks like a corner square
    for (let i = 0; i + 7 <= n; i++) {
      if (![1, 0, 1, 1, 1, 0, 1].every((v, k) => at(i + k) === v)) continue;
      const light = (from: number, to: number) => {
        for (let k = from; k < to; k++) if (k >= 0 && k < n && at(k)) return false;
        return true;
      };
      if (light(i - 4, i) || light(i + 7, i + 11)) score += 40;
    }
  };
  for (let i = 0; i < n; i++) {
    line((k) => g[i][k]);
    line((k) => g[k][i]);
    for (let j = 0; j < n; j++) {
      dark += g[i][j];
      if (i && j && g[i][j] === g[i - 1][j] && g[i][j] === g[i][j - 1] && g[i][j] === g[i - 1][j - 1]) score += 3;
    }
  }
  return score + 10 * Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5);
}

/** The code's squares, `[row][column]`, 1 = dark; null when the text is too long. `mask` only for the check. */
export function qrModules(text: string, mask?: number): Grid | null {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  for (; version <= BLOCKS.length; version++) {
    const [, ...groups] = BLOCKS[version - 1];
    const room = groups.reduce((n, [blocks, size]) => n + blocks * size, 0) * 8 - 4 - (version < 10 ? 8 : 16);
    if (bytes.length * 8 <= room) break;
  }
  if (version > BLOCKS.length) return null;

  const words = codewords(bytes, version);
  const free = frame(version);
  const n = free.length;
  const draw = (m: number): Grid => {
    const g = free.map((row) => row.slice());
    let i = 0;
    // two columns at a time from the right, up and down in turn, over the dotted column
    for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
      if (right === 6) right--;
      for (let k = 0; k < n; k++) {
        const y = up ? n - 1 - k : k;
        for (const x of [right, right - 1]) {
          if (free[y][x] !== -1) continue;
          const bit = i < words.length * 8 ? (words[i >> 3] >> (7 - (i & 7))) & 1 : 0;
          i++;
          g[y][x] = bit ^ (MASKS[m](x, y) ? 1 : 0);
        }
      }
    }
    format(g, m);
    return g;
  };
  if (mask !== undefined) return draw(mask);
  let best: { g: Grid; score: number } | null = null;
  for (let m = 0; m < 8; m++) {
    const g = draw(m);
    const score = penalty(g);
    if (!best || score < best.score) best = { g, score };
  }
  return best!.g;
}

/** The code as one SVG path in a square of `size` units, the quiet margin around it included. */
export function qrCode(text: string): Qr | null {
  const g = qrModules(text);
  if (!g) return null;
  const MARGIN = 4;
  let path = "";
  g.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      if (!row[x]) {
        x++;
        continue;
      }
      let to = x;
      while (to < row.length && row[to]) to++;
      path += `M${x + MARGIN} ${y + MARGIN}h${to - x}v1h-${to - x}z`;
      x = to;
    }
  });
  return { size: g.length + 2 * MARGIN, path };
}
