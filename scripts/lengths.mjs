// The page's own sentence for one plan at each length, and how many plans ran out against how many the ratings allowed for.
// Same counting code as the page (site/src/stats.js). Run: node scripts/lengths.mjs        another spending rate: node scripts/lengths.mjs 4
import fs from "node:fs";
import { testSet, ratedNear, summarize, verdictOf, lasted } from "../site/src/stats.js";

const dir = new URL("../site/public/data/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, dir)));
const meta = read("meta.json");
const [w, mix, country] = [parseFloat(process.argv[2] ?? "4.5"), 60, "USA"];
if (!meta.wgrid.includes(w)) throw new Error(`spending must be one of ${meta.wgrid.join(", ")}`);

// Every past start year and country the standard method rated within `band` points of today's rating, in the order the page prints them. The page uses 5.
function tape(H, spend, band = 5) {
  const wi = meta.wgrid.indexOf(spend);
  const rows = read(`plan_${mix}_${H}.json`).rows;
  const said = rows.find((r) => r.c === country && r.s === meta.last_year + 1).f.mc[wi];
  const near = ratedNear(testSet(rows, meta.methods), "mc", wi, said, band).sort((a, b) => a.s - b.s || a.c.localeCompare(b.c));
  const s = summarize(near, spend, H, (r) => r.f.mc[wi]);
  const [lo, hi] = [s.lo, s.hi].map((x) => (x === null ? null : Math.round(x * 100)));
  return { said, near, s, lo, hi, wi, verdict: verdictOf(lo, hi, parseFloat(s.avg.toFixed(1))) };
}
const ranOut = (rows, H, spend, wi) => {
  const out = rows.filter((r) => !lasted(r.a, spend)).length;
  return `${out} ran out, the ratings allowed for about ${rows.reduce((t, r) => t + 1 - r.f.mc[wi] / 100, 0).toFixed(1)}`;
};

console.log(`${mix}/${100 - mix} mix, ${w}% spending, rated today for ${country} by the standard method`);
for (const H of meta.horizons) {
  const { said, near, s, lo, hi, wi, verdict } = tape(H, w);
  console.log(`${H} years: it said ${said}%, it happened ${Math.round(s.rate * 100)}%. ${s.hits} of ${s.n} lasted, rated ${s.avg.toFixed(1)}% on average, range ${lo}% to ${hi}%, ` +
    `${s.countries} countries, starts ${near[0].s} to ${near.at(-1).s}, ${s.calendar} separate stretches. ${ranOut(near, H, w, wi)}. Verdict: ${verdict}`);
}

const war = (r, H) => [[1914, 1918], [1939, 1945]].some(([a, b]) => r.s <= b && r.s + H - 1 >= a);
const { near, wi } = tape(15, w);
console.log(`15 years, plans that touch 1914-1918 or 1939-1945: ${ranOut(near.filter((r) => war(r, 15)), 15, w, wi)}`);
console.log(`15 years, plans that touch neither war: ${ranOut(near.filter((r) => !war(r, 15)), 15, w, wi)}`);

console.log("Verdict at every spending rate, same mix and country:");
for (const H of meta.horizons) {
  const t = {};
  for (const x of meta.wgrid) (t[tape(H, x).verdict] ||= []).push(x);
  console.log(`  ${H} years: ` + Object.entries(t).map(([v, xs]) => `${v} at ${xs.length} (${xs[0]}% to ${xs.at(-1)}%)`).join(", "));
}

console.log(`Does the verdict depend on the 5 point band? Same plan at ${w}% spending, band of 3, 5 and 10 points:`);
for (const H of meta.horizons) {
  console.log(`  ${H} years: ` + [3, 5, 10].map((b) => { const t = tape(H, w, b); return `${b} points ${t.verdict} (${t.s.n} marks)`; }).join(", "));
}
