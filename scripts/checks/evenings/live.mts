// A minute of the replay right behind the live picture with the 3D open, from twelve different starts: how long does the picture stand at most, once it has its first 3D?
// live.mts <seconds behind live>,<how late the north camera is> ..   (started by evenings-check.ts)
import { BASE, begin, court, later, Page, until } from "./page.mts";
const out: Record<string, number[]> = {};
for (const row of process.argv.slice(2)) {
  const [behind, late] = row.split(",").map(Number), longest: number[] = (out[row] = []);
  for (let s = 0; s < 12; s++) {
    const go = (s * 0.37) % 3; let k = 11 + s * 97; const random = () => (k = (k * 16807) % 2147483647) / 2147483647;
    const all = { "court3-north": [[BASE - 5000, BASE + 1e5]], "court3-south": [[BASE - 5000, BASE + 1e5]] };
    await begin({ p: { have: all, late: late ? { "court3-north": late } : {}, seed: 5 + s * 7 }, net: [30, 60], random });
    const a = new Page("a", -(behind - go) * 1000, "a"); later(go * 1000, () => a.toggle()); later(go * 1000 + 300, () => a.tap3d());
    await until(go * 1000 + 60_300);
    const rows = a.rows.slice(a.rows.findIndex((r) => r.is === "shows")); let run = 0, most = 0;
    for (const r of rows) { run = r.held ? run + 0.1 : 0; most = Math.max(most, run); }
    longest.push(rows.length > 300 ? +most.toFixed(1) : 60);
  }
}
court.end();
console.log("RESULT " + JSON.stringify(out));
