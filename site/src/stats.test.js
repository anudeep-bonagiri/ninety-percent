import test from "node:test";
import assert from "node:assert/strict";
import { yearsFunded, lasted, testSet, ratedBy, ratedNear, calendarPeriods, countryPeriods, summarize, verdictOf, shareText, printed, closestTo, calibration } from "./stats.js";

const row = (c, s, a, mc) => ({ c, s, a, f: { mc: [mc] } });

test("years funded counts the withdrawals that were paid", () => {
  const a = [100, 50, 6, 4.5, 3.9];
  assert.equal(yearsFunded(a, 4), 4);
  assert.equal(lasted(a, 4), false);
  assert.equal(lasted(a, 3.9), true);
});

test("the test set keeps finished rows that every method scored", () => {
  const rows = [
    { c: "A", s: 1900, a: [5], f: { mc: [90], ml: [80] } },
    { c: "A", s: 1901, a: [5], f: { mc: [90] } },
    { c: "A", s: 1902, a: null, f: { mc: [90], ml: [80] } },
  ];
  assert.deepEqual(testSet(rows, ["mc", "ml", "never"]).map((r) => r.s), [1900]);
});

test("ratedBy keeps finished rows this method rated, also when another method could not", () => {
  const rows = [
    { c: "A", s: 1900, a: [5], f: { mc: [90] } },
    { c: "A", s: 1901, a: [5], f: { mc: [90], ml: [80] } },
    { c: "A", s: 1902, a: [5], f: { ml: [80] } },
    { c: "A", s: 1903, a: null, f: { mc: [90] } },
  ];
  assert.deepEqual(ratedBy(rows, "mc").map((r) => r.s), [1900, 1901]);
  assert.deepEqual(testSet(rows, ["mc", "ml"]).map((r) => r.s), [1901]);
});

test("a share never reads 100 when one ran out, or 0 when one lasted", () => {
  assert.equal(shareText(299, 300), "99.6");
  assert.equal(shareText(9999, 10000), "99.9");
  assert.equal(shareText(300, 300), "100");
  assert.equal(shareText(1, 300), "0.4");
  assert.equal(shareText(0, 300), "0");
  assert.equal(shareText(77, 104), "74");
});

test("the printed numbers always give the same verdict as the exact ones", () => {
  // A top of 96.48 over an average of 96.35 is "cannot tell". Whole percents would read 96 under 96.4.
  const near = printed({ lo: 0.8, hi: 0.9648, avg: 96.35 });
  assert.equal(near.verdict, "cannot tell");
  assert.ok(Number(near.hi) >= Number(near.avg));
  assert.deepEqual(printed({ lo: 0.529, hi: 1, avg: 86.47 }), { lo: "53", hi: "100", avg: "86.5", verdict: "cannot tell" });
  assert.equal(printed({ lo: 0.95, hi: 0.998, avg: 90 }).hi, "99.8"); // not a certain 100
  assert.equal(printed({ lo: null, hi: null, avg: 90 }).verdict, "too few to say");
  for (let i = 0; i < 2000; i++) {
    const lo = (i * 37 % 1000) / 1000, hi = Math.min(1, lo + (i % 90) / 1000), avg = 100 * lo + ((i * 7) % 100) / 10;
    const p = printed({ lo, hi, avg });
    assert.equal(p.verdict, verdictOf(lo * 100, hi * 100, avg));
  }
});

test("ratedNear keeps finished rows inside the band only", () => {
  const rows = [row("A", 1900, [5], 90), row("A", 1901, [5], 84), row("A", 1902, null, 90), row("B", 1900, [5], 95)];
  assert.deepEqual(ratedNear(rows, "mc", 0, 90).map((r) => r.s), [1900, 1900]);
});

test("periods: within each country, and all countries on one calendar", () => {
  const rows = [1900, 1905, 1910, 1920].map((s) => row("A", s, [5], 90)).concat([row("B", 1903, [5], 90)]);
  assert.equal(countryPeriods(rows, 10), 4); // A: 1900, 1910, 1920. B: 1903.
  assert.equal(calendarPeriods(rows.map((r) => r.s), 10), 3); // 1900, 1910, 1920
});

test("two countries are too few for an interval", () => {
  const rows = [];
  for (let i = 0; i < 10; i++) rows.push(row("A", 1900 + i, [9, 5], 90));
  for (let i = 0; i < 10; i++) rows.push(row("B", 1900 + i, [9, 3], 80));
  const s = summarize(rows, 4, 2, (r) => r.f.mc[0]);
  assert.equal(s.n, 20);
  assert.equal(s.rate, 0.5);
  assert.equal(s.avg, 85);
  assert.equal(s.yearsShort, 1);
  assert.equal(s.lo, null);
  assert.equal(s.hi, null);
  assert.equal(verdictOf(s.lo, s.hi, 85), "too few to say");
});

test("the interval is the wider of countries and eras, and the same every time", () => {
  const rows = [];
  // Three countries that agree with each other. Two eras that do not: every early start failed.
  for (const c of ["A", "B", "C"]) for (let i = 0; i < 4; i++) rows.push(row(c, 1870 + i, [9, i < 2 ? 3 : 5], 90));
  const s = summarize(rows, 4, 2);
  assert.equal(s.rate, 0.5);
  assert.equal(s.lo, 0); // resampling countries alone would give 0.5 to 0.5
  assert.equal(s.hi, 1);
  assert.deepEqual(summarize(rows, 4, 2), s);
});

test("the verdict compares the interval with the average rating", () => {
  assert.equal(verdictOf(51, 85, 86.4), "too hopeful");
  assert.equal(verdictOf(51, 92, 86.4), "cannot tell");
  assert.equal(verdictOf(90, 99, 86.4), "too gloomy");
});

test("closestTo finds the spending rate nearest 90, and takes the lower rating on a tie", () => {
  assert.equal(closestTo([100, 94, 92, 88, 84]), 3);
  assert.equal(closestTo([100, 94, 91, 84]), 2);
  assert.equal(closestTo([40, 30]), 0);
});

test("calibration puts each row in one bin", () => {
  const rows = [row("A", 1900, [5], 10), row("A", 1901, [5], 95), row("A", 1902, [5], 100)];
  const bins = calibration(rows, "mc", 0, 4, 1);
  assert.equal(bins.reduce((s, b) => s + b.n, 0), 3);
  assert.equal(bins[4].n, 2);
  assert.equal(bins[4].avg, 97.5);
});
