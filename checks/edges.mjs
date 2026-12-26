// edges: what a visitor tries next. Phone 390 px wide, twice in a row, thin data, slow data, no data, wording.
// Run: BASE_URL=http://localhost:5173 node checks/edges.mjs     The data-testid names are listed in checks/lib.mjs.
import { BASE, failer, getJson, launch, tid, common, recount, onScreen, compare } from './lib.mjs';

const fail = failer('edges');
const meta = await getJson('meta.json', fail);
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.setDefaultTimeout(8000);
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForTimeout(1500);

// 1. First phone screen: the answer, 60 words at most, one main button, nothing wider than the screen.
const screen = await page.evaluate(() => {
  const vh = innerHeight;
  const inView = (el) => { const b = el.getBoundingClientRect(); return b.height > 0 && b.top < vh && b.bottom > 0; };
  let t = '';
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const s = n.textContent.trim();
    const cs = getComputedStyle(n.parentElement);
    if (!s || cs.visibility === 'hidden' || cs.display === 'none') continue;
    const rg = document.createRange();
    rg.selectNodeContents(n);
    const b = rg.getBoundingClientRect();
    if (b.height > 0 && b.top < vh && b.bottom > 0) t += ' ' + s;
  }
  const q = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].filter(inView).length;
  return { words: t.trim().split(/\s+/).filter(Boolean).length, said: q('said'), happened: q('happened'), main: q('main-button'), wide: document.documentElement.scrollWidth };
});
if (screen.words > 60 || !screen.said || !screen.happened || screen.main !== 1 || screen.wide > 392)
  fail('a first phone screen with 60 words or fewer, the said and happened numbers, one main button, and no sideways scroll',
    `${screen.words} words, ${screen.said} said, ${screen.happened} happened, ${screen.main} main buttons, page ${screen.wide} px wide`);

// 2. Twice in a row gives the same answer.
await tid(page, 'main-button').click();
await page.waitForTimeout(600);
const a = await onScreen(page);
await tid(page, 'main-button').click();
await page.waitForTimeout(600);
const b = await onScreen(page);
if (JSON.stringify(a) !== JSON.stringify(b)) fail('the main button pressed twice to show the same numbers', `${JSON.stringify(a)} then ${JSON.stringify(b)}`);

// 3. Report card dots: no interval under 3 countries.
const dots = await tid(page, 'dot').evaluateAll((els) => els.map((e) => [Number(e.dataset.countries), e.dataset.interval]));
const wrong = dots.filter(([c, iv]) => !(c >= 1) || (c < 3 && iv !== 'none'));
if (!dots.length || wrong.length) fail('report card dots that carry data-countries, with data-interval="none" under 3 countries', `${dots.length} dots, ${wrong.length} wrong`);

// 4. Thin data and no data: find such plans in the built files and go there by the controls.
const want = { few: null, none: null };
for (const mix of meta.mixes) for (const H of meta.horizons) {
  if (want.few && want.none) break;
  const key = `${Math.round(mix * 100)}_${H}`;
  const rows = (await getJson(`plan_${key}.json`, fail)).rows;
  for (const t of rows.filter((r) => r.s === meta.last_year + 1 && r.f.mc)) for (let wi = 0; wi < meta.wgrid.length; wi++) {
    const r = recount(rows, meta, wi, t.f.mc[wi], H);
    const spot = { mix: Math.round(mix * 100), H, country: t.c, wi, rows };
    if (!want.few && r.n > 0 && r.countries < 3) want.few = spot;
    if (!want.none && r.n === 0) want.none = spot;
  }
}
const tried = [];
for (const [name, spot] of Object.entries(want)) {
  if (!spot) continue;
  await tid(page, `mix-${spot.mix}`).click();
  await tid(page, `length-${spot.H}`).click();
  await tid(page, 'country').selectOption(spot.country);
  await tid(page, 'spend').focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < spot.wi; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  const s = await onScreen(page);
  const bad = compare(s, recount(spot.rows, meta, spot.wi, s.said, spot.H));
  const where = `${spot.country} ${spot.mix}_${spot.H} at ${meta.wgrid[spot.wi]}%`;
  if (bad) fail(`${where}: ${bad[0]}`, bad[1]);
  const text = await page.locator('body').innerText();
  if (/NaN|undefined|Infinity/.test(text) || !s.verdict) fail(`${where}: one plain line and no NaN when ${name === 'few' ? 'under 3 countries match' : 'nothing matches'}`, `verdict '${s.verdict}'`);
  tried.push(`${name}: ${where}`);
}

// 5. The fuller count. Where it reads differently from the tape, the first screen says so. No "100%" when one ran out.
async function goTo(mix, H, country, spend) {
  await tid(page, `mix-${mix}`).click();
  await tid(page, `length-${H}`).click();
  await tid(page, 'country').selectOption(country);
  await tid(page, 'spend').focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < meta.wgrid.indexOf(spend); i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  return onScreen(page);
}
const rows20 = (await getJson('plan_60_20.json', fail)).rows;
const twenty = await goTo(60, 20, 'USA', 4.5);
const wi20 = meta.wgrid.indexOf(4.5);
const all20 = rows20.filter((r) => r.a && r.f.mc && Math.abs(r.f.mc[wi20] - twenty.said) <= 5);
const ok20 = all20.filter((r) => r.a[r.a.length - 1] >= 4.5 - 1e-9).length;
const everyLine = (await tid(page, 'every-start').count()) ? await tid(page, 'every-start').innerText() : '';
if (!everyLine.includes(`${ok20} of ${all20.length}`)) fail(`the count over every start, ${ok20} of ${all20.length}, on the 20 year plan`, `'${everyLine}'`);
if (!(await tid(page, 'every-verdict').count())) fail('the first screen to say that the fuller count reads differently on the 20 year plan', 'nothing');
const japan = await goTo(60, 20, 'JPN', 2.5);
if (japan.red > 0 && japan.happened >= 100) fail('a share under 100% when a plan on the tape ran out', `${japan.red} ran out, happened ${japan.happened}%`);

// 6. The AI's trial: on the first screen in one line, and its numbers are the ones in the built file and the test file.
const ai = await getJson('ai.json', fail);
if (!(await tid(page, 'ai-line').count()) || !/lost/i.test(await tid(page, 'ai-line').innerText())) fail('one line on the first screen that says the AI lost', 'nothing');
const opened = await tid(page, 'answer').getAttribute('data-plan'), place = await tid(page, 'answer').getAttribute('data-country');
for (const id of ['std', 'ai', 'base']) {
  const got = ((await tid(page, `way-${id}`).innerText()).match(/\d+(\.\d+)?%/g) || []);
  const now = ai.now[opened], rate = id === 'base' ? now.base : now.by[place][id];
  if (!got.includes(`${rate.toFixed(1)}%`) || !got.includes(`${ai.test.lasted[id].toFixed(0)}%`)) fail(`the ${id} row to read ${rate.toFixed(1)}% and ${ai.test.lasted[id].toFixed(0)}%`, got.join(' '));
}
if (ai.test.passed || !/3 of 300 cases/.test(await tid(page, 'ai-trial').innerText())) fail('a failed trial with the 3 of 300 cases beside it', 'something else');

// 7. Wording.
const text = await page.locator('body').innerText();
const banned = text.match(/most calculators do|share no years|\u2014|\bsafe\b|you should/i);
if (banned) fail("no 'most calculators do', 'share no years', 'safe', 'you should' or em dash on the page", `'${banned[0]}'`);
const src = tid(page, 'method-source');
if (!/common method in retirement calculators/i.test(text) || !(await src.count()) || !/^https:\/\//.test(await src.first().getAttribute('href')))
  fail("'A common method in retirement calculators' with a source link [data-testid=method-source]", 'missing');
const gapLine = (await tid(page, 'gap-line').count()) ? await tid(page, 'gap-line').first().textContent() : ''; // folded, so read without opening
if ((gapLine.match(/\d+%/g) || []).length < 2) fail('one line [data-testid=gap-line] that explains the gap between plain history and the standard method, with both numbers', `'${gapLine}'`);

// 8. Slow data shows a loading line, then the answer. Missing data shows one plain line.
const slow = await ctx.newPage();
await slow.route('**/data/plan_*', async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
await slow.goto(BASE, { waitUntil: 'load' });
await slow.waitForTimeout(600);
if (!/loading/i.test(await slow.locator('body').innerText())) fail("a 'Loading' line while the results are slow", 'none');
await tid(slow, 'said').first().waitFor({ timeout: 6000 }).catch(() => fail('the answer once slow results arrive', 'nothing'));
const down = await ctx.newPage();
await down.route('**/data/plan_*', (route) => route.abort());
await down.goto(BASE, { waitUntil: 'load' });
await down.waitForTimeout(1200);
const downText = await down.locator('body').innerText();
if (!/missing|could not load|not connected/i.test(downText) || /NaN|undefined/.test(downText) || (await tid(down, 'happened').count()))
  fail('one plain line and no numbers when the results files cannot load', `"${downText.replace(/\s+/g, ' ').slice(0, 80)}"`);

await browser.close();
console.log(`PASS edges: phone first screen ${screen.words} words with the answer and one main button; same answer twice; ${dots.length} dots, none with an interval under 3 countries; ${tried.join('; ') || 'no thin plan in the data'}; 20 years counts ${ok20} of ${all20.length} over every start; Japan 60_20 at 2.5% reads ${japan.happened}% with ${japan.red} out; wording clean; slow and missing data handled`);
