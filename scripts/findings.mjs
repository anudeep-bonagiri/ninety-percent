// Prints the headline checks from the built results. Run: node scripts/findings.mjs
import fs from "node:fs";
import { testSet, ratedNear, summarize } from "../site/src/stats.js";
const dir = new URL("../site/public/data/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, dir)));
const meta = read("meta.json");
const report = read("report.json");
const tally = {};
for (const [key, r] of Object.entries(report)) {
  if (!r) continue;
  const H = key.split("_")[1];
  for (const ref of ["vs_base", "vs_mc"]) for (const [m, v] of Object.entries(r[ref])) for (const x of v.verdict) {
    const k = `${ref} ${m} ${H}y`;
    (tally[k] ||= { better: 0, worse: 0, "cannot tell": 0 })[x]++;
  }
}
console.log("Brier verdicts over 3 mixes x 25 spending rates (better / worse / cannot tell):");
for (const k of Object.keys(tally).sort()) console.log(" ", k.padEnd(22), tally[k].better, "/", tally[k].worse, "/", tally[k]["cannot tell"]);
console.log("Test set retirements, any country, that a method rated 85% to 95% (same plan):");
for (const H of meta.horizons) for (const mix of [60]) {
  const rows = testSet(read(`plan_${mix}_${H}.json`).rows, meta.methods);
  for (const w of [3, 4, 5]) {
    const wi = meta.wgrid.indexOf(w);
    for (const m of ["mc", "bb", "hist", "ml"]) {
      const s = summarize(ratedNear(rows, m, wi, 90), w, H);
      if (s.n) console.log(`  ${mix}/40 ${H}y ${w}% ${m.padEnd(4)} said 85-95: lasted ${(s.rate * 100).toFixed(0)}% ${s.lo === null ? 'too few to say' : `[${(s.lo * 100).toFixed(0)}, ${(s.hi * 100).toFixed(0)}]`} n=${s.n} calendar periods=${s.calendar} countries=${s.countries}`);
    }
  }
}
