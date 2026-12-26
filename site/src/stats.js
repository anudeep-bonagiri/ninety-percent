// The counts the page runs in the browser. Plain functions so node can test them.
// A row is one retirement: {c: country, s: start year, a: sustainable rates in percent or null, f: {method: odds 0..100 per spending rate}}
// Counting rules (docs/DECISIONS.md, 2026-12-25):
// - Test set: finished retirements that every method scored. The tape, the cards and the scores use it.
// - Every start: finished retirements the standard method rated, whether or not the others could. Shown beside the tape.
// - Interval: resample whole countries, then whole eras, and show the wider. Under 3 countries: none.
// - Periods: counted within each country, and as separate calendar periods with all countries together.

const N_BOOT = 2000;

// Full yearly withdrawals of w percent that were paid.
export function yearsFunded(a, w) {
  let n = 0;
  for (const x of a) if (x >= w - 1e-9) n++;
  return n;
}

export function lasted(a, w) {
  return a[a.length - 1] >= w - 1e-9;
}

// Finished retirements that every listed method scored.
export function testSet(rows, methods) {
  const used = methods.filter((m) => rows.some((r) => r.f[m]));
  return rows.filter((r) => r.a && used.every((m) => r.f[m]));
}

// Finished retirements this method rated, whether or not the other methods could. The learned parts need years of
// finished retirements to train on, so the test set leaves out most early starts. This does not.
export function ratedBy(rows, method) {
  return rows.filter((r) => r.a && r.f[method]);
}

// Retirements this method rated within `band` points of p for this spending rate.
export function ratedNear(rows, method, wi, p, band = 5) {
  return rows.filter((r) => r.a && r.f[method] && Math.abs(r.f[method][wi] - p) <= band);
}

// Take the earliest start, skip the next `horizon` years, repeat.
export function calendarPeriods(starts, horizon) {
  let n = 0;
  let free = -Infinity;
  for (const s of [...starts].sort((x, y) => x - y)) {
    if (s >= free) {
      n++;
      free = s + horizon;
    }
  }
  return n;
}

// The same count done country by country and added up. Countries share the same years, so this overstates.
export function countryPeriods(rows, horizon) {
  const by = {};
  for (const r of rows) (by[r.c] ||= []).push(r.s);
  return Object.values(by).reduce((t, v) => t + calendarPeriods(v, horizon), 0);
}

export const era = (start, horizon) => Math.floor((start - 1870) / horizon);

// 2.5 and 97.5 percentiles of the hit rate when whole groups are drawn again with replacement.
// Fixed seed: the same plan always gives the same interval.
function boot(rows, key, w) {
  const by = {};
  for (const r of rows) {
    const g = (by[key(r)] ||= [0, 0]);
    g[0] += lasted(r.a, w) ? 1 : 0;
    g[1]++;
  }
  const gs = Object.values(by);
  let seed = 12345;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const out = [];
  for (let b = 0; b < N_BOOT; b++) {
    let h = 0;
    let t = 0;
    for (let i = 0; i < gs.length; i++) {
      const g = gs[Math.floor(rand() * gs.length)];
      h += g[0];
      t += g[1];
    }
    out.push(h / t);
  }
  out.sort((x, y) => x - y);
  return [out[Math.round(0.025 * (N_BOOT - 1))], out[Math.round(0.975 * (N_BOOT - 1))]];
}

// Hit rate of a set of retirements, with the wider of the country and era intervals.
// lo and hi are null under 3 countries: too few to say.
export function summarize(rows, w, horizon, rating) {
  const n = rows.length;
  if (n === 0) return { n: 0 };
  let hits = 0;
  let shortSum = 0;
  for (const r of rows) {
    if (lasted(r.a, w)) hits++;
    else shortSum += horizon - yearsFunded(r.a, w);
  }
  const countries = new Set(rows.map((r) => r.c)).size;
  let lo = null;
  let hi = null;
  if (countries >= 3) {
    const c = boot(rows, (r) => r.c, w);
    const e = boot(rows, (r) => era(r.s, horizon), w);
    lo = Math.min(c[0], e[0]);
    hi = Math.max(c[1], e[1]);
  }
  return {
    n,
    hits,
    rate: hits / n,
    avg: rating ? rows.reduce((t, r) => t + rating(r), 0) / n : null,
    lo,
    hi,
    countries,
    within: countryPeriods(rows, horizon),
    calendar: calendarPeriods(rows.map((r) => r.s), horizon),
    yearsShort: n > hits ? shortSum / (n - hits) : null,
  };
}

// The verdict compares the interval with the average rating of the same retirements. All in percent.
export function verdictOf(lo, hi, avg) {
  if (lo === null || hi === null) return "too few to say";
  if (hi < avg) return "too hopeful";
  if (lo > avg) return "too gloomy";
  return "cannot tell";
}

// A share in percent as text. Never 100 when any ran out, never 0 when any lasted.
export function shareText(hits, n) {
  const p = (100 * hits) / n;
  if (hits < n && Math.round(p) === 100) return (Math.floor(Math.min(p, 99.9) * 10) / 10).toFixed(1);
  if (hits > 0 && Math.round(p) === 0) return (Math.ceil(Math.max(p, 0.1) * 10) / 10).toFixed(1);
  return String(Math.round(p));
}

// The verdict from the exact numbers, and the range and average as text with just enough decimals
// that a reader who compares the printed numbers gets the same verdict.
export function printed(s) {
  const avg = s.avg.toFixed(1);
  if (s.lo === null) return { lo: null, hi: null, avg, verdict: verdictOf(null, null, s.avg) };
  const [lo, hi] = [s.lo * 100, s.hi * 100];
  const verdict = verdictOf(lo, hi, s.avg);
  const honest = (x, t) => (x === 100) === (Number(t) === 100) && (x === 0) === (Number(t) === 0);
  let out;
  for (let d = 0; d <= 3; d++) {
    out = { lo: lo.toFixed(d), hi: hi.toFixed(d), avg: s.avg.toFixed(Math.max(1, d)), verdict };
    if (verdictOf(+out.lo, +out.hi, +out.avg) === verdict && honest(lo, out.lo) && honest(hi, out.hi)) break;
  }
  return out;
}

// The spending rate where the method reads closest to the target. On a tie, the one at or under the target.
export function closestTo(odds, target = 90) {
  let best = -1;
  for (let i = 0; i < odds.length; i++) {
    if (best < 0) { best = i; continue; }
    const d = Math.abs(odds[i] - target);
    const bd = Math.abs(odds[best] - target);
    if (d < bd || (d === bd && odds[best] > target && odds[i] <= target)) best = i;
  }
  return best;
}

// Report card dots: group the retirements by what the method said.
export function calibration(rows, method, wi, w, horizon, edges = [0, 20, 40, 60, 80, 100.01]) {
  const out = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const sel = rows.filter((r) => r.a && r.f[method] && r.f[method][wi] >= edges[i] && r.f[method][wi] < edges[i + 1]);
    out.push({ from: edges[i], to: Math.min(100, edges[i + 1]), ...summarize(sel, w, horizon, (r) => r.f[method][wi]) });
  }
  return out;
}
