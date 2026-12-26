// Shared by demo.mjs and edges.mjs. The counting rules are in checks/lib.py and docs/DECISIONS.md (2026-12-25).
//
// What the page must offer (data-testid):
//   answer            wraps the first-screen result. data-plan="60_30" data-country="USA" (the plan on screen)
//   main-button       the one main button: moves spending to where the standard method reads closest to 90%
//                     and prints the tape. Once the tape is all out it offers the same plan for 15 years
//   spend             the spending slider, an <input type="range">, step 0.25
//   said              today's rating by the standard method, "88%"
//   happened          share of the squares where the money lasted, "74%"
//   rated-avg         average rating of the squares shown, "86.4%"
//   interval          "51% to 92%", the wider of the country and era intervals. Absent under 3 countries
//   verdict           one line: "too hopeful", "too gloomy", "cannot tell" or "too few to say"
//   every-start       the same count over every start the standard method rated, also those the other methods could not score
//   every-verdict     on the first screen, only when that count gives another verdict than the tape
//   square            one per past retirement in the test set rated within 5 points of `said`. data-ok="1" or "0"
//   periods-country   periods counted within each country
//   periods-calendar  separate calendar periods, all countries together
//   years-short       average years short of the failed ones (when any failed)
//   mix-40 mix-60 mix-80, length-10 length-15 length-20 length-30, country (<select> of ISO codes)
//   dot               one per report card dot. data-countries="5" data-interval="none" or "51-92"
//   method-source     link to an opened source for "A common method in retirement calculators"
//   ai-line           on the first screen: the AI on trial lost, and what to ask instead. Links to ai-trial
//   ai-trial          the AI's test. way-std, way-ai, way-base: each method's 90% spending rate and how often it came true
//   gap-line          one line that explains the gap between plain history and the standard method, with both numbers
import { createRequire } from 'node:module';

export const BASE = (process.env.BASE_URL || 'http://localhost:5173').replace(/\/$/, '');

export const failer = (part) => (expected, saw) => {
  console.log(`FAIL ${part}: expected ${expected}; saw ${saw}`);
  process.exit(1);
};

export async function getJson(name, fail) {
  try {
    const res = await fetch(`${BASE}/data/${name}`, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) fail(`${BASE}/data/${name} to load`, `HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    fail(`the page served at ${BASE} with /data/${name}`, String(e.cause?.code || e.message));
  }
}

export function launch() {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
  return chromium.launch({ channel: 'chrome' });
}

export const tid = (page, id) => page.locator(`[data-testid="${id}"]`);
export async function num(loc) {
  const m = (await loc.first().innerText()).match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : NaN;
}

export const lasted = (r, w) => r.a[r.a.length - 1] >= w - 1e-9;
export const common = (rows, methods) => rows.filter((r) => r.a && methods.every((m) => r.f[m]));

export function calendarPeriods(starts, H) {
  let n = 0, free = -Infinity;
  for (const s of [...starts].sort((a, b) => a - b)) if (s >= free) { n++; free = s + H; }
  return n;
}
export function countryPeriods(rows, H) {
  const by = {};
  for (const r of rows) (by[r.c] ||= []).push(r.s);
  return Object.values(by).reduce((t, v) => t + calendarPeriods(v, H), 0);
}

function boot(rows, key, w, n = 2000) {
  const by = {};
  for (const r of rows) { const g = (by[key(r)] ||= [0, 0]); g[0] += lasted(r, w) ? 1 : 0; g[1]++; }
  const gs = Object.values(by);
  let seed = 12345;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const out = [];
  for (let b = 0; b < n; b++) {
    let h = 0, t = 0;
    for (let i = 0; i < gs.length; i++) { const g = gs[Math.floor(rand() * gs.length)]; h += g[0]; t += g[1]; }
    out.push((100 * h) / t);
  }
  out.sort((a, b) => a - b);
  return [out[Math.round(0.025 * (n - 1))], out[Math.round(0.975 * (n - 1))]];
}

// Everything the answer block should show, counted from the plan file.
export function recount(rows, meta, wi, said, H) {
  const w = meta.wgrid[wi];
  const near = common(rows, meta.methods.filter((m) => rows.some((r) => r.f[m]))).filter((r) => Math.abs(r.f.mc[wi] - said) <= 5);
  const hits = near.filter((r) => lasted(r, w)).length;
  const c = near.length ? boot(near, (r) => r.c, w) : [NaN, NaN];
  const e = near.length ? boot(near, (r) => Math.floor((r.s - 1870) / H), w) : [NaN, NaN];
  return {
    n: near.length, red: near.length - hits, rate: near.length ? (100 * hits) / near.length : NaN,
    avg: near.reduce((t, r) => t + r.f.mc[wi], 0) / near.length,
    countries: new Set(near.map((r) => r.c)).size,
    calendar: calendarPeriods(near.map((r) => r.s), H), within: countryPeriods(near, H),
    country: c, lo: Math.min(c[0], e[0]), hi: Math.max(c[1], e[1]),
  };
}

// What the answer block shows right now.
export async function onScreen(page) {
  const has = async (id) => (await tid(page, id).count()) > 0;
  const iv = (await has('interval')) ? ((await tid(page, 'interval').first().innerText()).match(/-?\d+(\.\d+)?/g) || []).map(Number) : null;
  return {
    plan: await tid(page, 'answer').first().getAttribute('data-plan'),
    country: await tid(page, 'answer').first().getAttribute('data-country'),
    spend: parseFloat(await tid(page, 'spend').first().inputValue()),
    said: await num(tid(page, 'said')),
    happened: (await has('happened')) ? await num(tid(page, 'happened')) : NaN,
    avg: (await has('rated-avg')) ? await num(tid(page, 'rated-avg')) : NaN,
    squares: await tid(page, 'square').count(),
    red: await page.locator('[data-testid="square"][data-ok="0"]').count(),
    interval: iv,
    verdict: (await has('verdict')) ? (await tid(page, 'verdict').first().innerText()).replace(/\s+/g, ' ') : '',
    calendar: (await has('periods-calendar')) ? await num(tid(page, 'periods-calendar')) : NaN,
    within: (await has('periods-country')) ? await num(tid(page, 'periods-country')) : NaN,
  };
}

// Compare the screen with the recount. Returns null when they agree, or [expected, saw].
export function compare(s, r) {
  const few = r.countries < 3;
  if (s.squares !== r.n || s.red !== r.red) return [`${r.n} squares, ${r.red} of them red (test-set retirements rated within 5 points of ${s.said}%)`, `${s.squares} squares, ${s.red} red`];
  if (r.n === 0) return null;
  if (Math.abs(s.happened - r.rate) > 0.6) return [`happened ${r.rate.toFixed(0)}%`, `${s.happened}%`];
  if (Math.abs(s.avg - r.avg) > 0.6) return [`'these were rated ${r.avg.toFixed(1)}% on average'`, `${s.avg}`];
  if (s.calendar !== r.calendar || s.within !== r.within) return [`${r.calendar} separate calendar periods and ${r.within} counted within each country`, `${s.calendar} and ${s.within}`];
  if (few) return s.interval || !/too few to say/i.test(s.verdict) ? [`'too few to say' and no interval for ${r.countries} countries`, `interval ${s.interval}, verdict '${s.verdict}'`] : null;
  if (!s.interval || s.interval.length < 2) return ['an interval under the grid', 'none'];
  const [lo, hi] = s.interval;
  if (Math.abs(lo - r.lo) > 4 || Math.abs(hi - r.hi) > 4 || lo > r.country[0] + 2 || hi < r.country[1] - 2)
    return [`the wider of the country and era intervals, about ${r.lo.toFixed(0)}% to ${r.hi.toFixed(0)}%`, `${lo}% to ${hi}%`];
  const want = hi < s.avg ? 'too hopeful' : lo > s.avg ? 'too gloomy' : 'cannot tell';
  if (!s.verdict.toLowerCase().includes(want)) return [`a verdict of '${want}' from comparing ${lo}% to ${hi}% with the average rating ${s.avg}%`, `'${s.verdict}'`];
  return null;
}
