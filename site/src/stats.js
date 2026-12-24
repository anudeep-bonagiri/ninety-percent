// The checks the page runs in the browser. Plain functions so node can test them.
// A row is one retirement: {c: country, s: start year, a: sustainable rates in percent or null, f: {method: odds 0..100 per spending rate}}

export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// Full yearly withdrawals of w percent that were paid.
export function yearsFunded(a, w) {
  let n = 0;
  for (const x of a) if (x >= w - 1e-9) n++;
  return n;
}

export function lasted(a, w) {
  return a[a.length - 1] >= w - 1e-9;
}

// Finished retirements this method rated within `band` points of p for this spending rate.
export function ratedNear(rows, method, wi, p, band = 5) {
  return rows.filter((r) => r.a && r.f[method] && Math.abs(r.f[method][wi] - p) <= band);
}

// Periods that share no year, counted country by country.
export function nonOverlapping(rows, horizon) {
  const by = {};
  for (const r of rows) (by[r.c] ||= []).push(r.s);
  let n = 0;
  for (const c in by) {
    let free = -Infinity;
    for (const s of by[c].sort((x, y) => x - y)) {
      if (s >= free) {
        n++;
        free = s + horizon;
      }
    }
  }
  return n;
}

// Hit rate with an interval from resampling whole countries.
export function summarize(rows, w, horizon, seed = 1870, nBoot = 1000) {
  const n = rows.length;
  if (n === 0) return { n: 0 };
  const by = {};
  let hits = 0;
  let shortSum = 0;
  for (const r of rows) {
    const ok = lasted(r.a, w);
    const g = (by[r.c] ||= [0, 0]);
    g[0] += ok ? 1 : 0;
    g[1] += 1;
    if (ok) hits++;
    else shortSum += horizon - yearsFunded(r.a, w);
  }
  const groups = Object.values(by);
  const rand = mulberry32(seed);
  const rates = [];
  for (let b = 0; b < nBoot; b++) {
    let h = 0;
    let t = 0;
    for (let i = 0; i < groups.length; i++) {
      const g = groups[Math.floor(rand() * groups.length)];
      h += g[0];
      t += g[1];
    }
    rates.push(h / t);
  }
  rates.sort((x, y) => x - y);
  const q = (p) => rates[Math.min(nBoot - 1, Math.max(0, Math.round(p * (nBoot - 1))))];
  return {
    n,
    hits,
    rate: hits / n,
    lo: q(0.025),
    hi: q(0.975),
    countries: groups.length,
    nonOverlapping: nonOverlapping(rows, horizon),
    yearsShort: n > hits ? shortSum / (n - hits) : null,
  };
}

// Calibration dots: group every finished retirement by what the method said.
export function calibration(rows, method, wi, w, horizon, edges = [0, 20, 40, 60, 80, 100.01]) {
  const out = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const sel = rows.filter((r) => r.a && r.f[method] && r.f[method][wi] >= edges[i] && r.f[method][wi] < edges[i + 1]);
    const said = sel.length ? sel.reduce((s, r) => s + r.f[method][wi], 0) / sel.length : null;
    out.push({ from: edges[i], to: Math.min(100, edges[i + 1]), said, ...summarize(sel, w, horizon, 1870 + i) });
  }
  return out;
}
