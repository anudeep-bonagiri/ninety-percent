import test from "node:test";
import assert from "node:assert/strict";
import { yearsFunded, lasted, ratedNear, nonOverlapping, summarize, calibration } from "./stats.js";

const row = (c, s, a, mc) => ({ c, s, a, f: { mc: [mc] } });

test("years funded counts the withdrawals that were paid", () => {
  const a = [100, 50, 6, 4.5, 3.9];
  assert.equal(yearsFunded(a, 4), 4);
  assert.equal(lasted(a, 4), false);
  assert.equal(lasted(a, 3.9), true);
});

test("ratedNear keeps finished rows inside the band only", () => {
  const rows = [row("A", 1900, [5], 90), row("A", 1901, [5], 84), row("A", 1902, null, 90), row("B", 1900, [5], 95)];
  assert.deepEqual(ratedNear(rows, "mc", 0, 90).map((r) => r.s), [1900, 1900]);
});

test("non-overlapping periods are counted per country", () => {
  const rows = [1900, 1905, 1910, 1920].map((s) => row("A", s, [5], 90)).concat([row("B", 1903, [5], 90)]);
  assert.equal(nonOverlapping(rows, 10), 4); // A: 1900, 1910, 1920. B: 1903.
});

test("summary gives hit rate, an interval that contains it, and years short", () => {
  const rows = [];
  for (let i = 0; i < 10; i++) rows.push(row("A", 1900 + i, [9, 5], 90));
  for (let i = 0; i < 10; i++) rows.push(row("B", 1900 + i, [9, 3], 90));
  const s = summarize(rows, 4, 2);
  assert.equal(s.n, 20);
  assert.equal(s.rate, 0.5);
  assert.equal(s.yearsShort, 1);
  assert.ok(s.lo <= 0.5 && s.hi >= 0.5);
  assert.equal(s.lo, 0); // two countries that disagree: the interval is as wide as it can be
  assert.equal(s.hi, 1);
  assert.deepEqual(summarize(rows, 4, 2), s); // same seed, same answer
});

test("calibration puts each row in one bin", () => {
  const rows = [row("A", 1900, [5], 10), row("A", 1901, [5], 95), row("A", 1902, [5], 100)];
  const bins = calibration(rows, "mc", 0, 4, 1);
  assert.equal(bins.reduce((s, b) => s + b.n, 0), 3);
  assert.equal(bins[4].n, 2);
});
