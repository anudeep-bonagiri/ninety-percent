// demo: the demo moment through the real page, by clicks a stranger would make.
// Run: BASE_URL=http://localhost:5173 node checks/demo.mjs     Same check for this Mac and the live link.
// The data-testid names the page must offer are listed in checks/lib.mjs.
import { BASE, failer, getJson, launch, tid, recount, onScreen, compare } from './lib.mjs';

const fail = failer('demo');
const meta = await getJson('meta.json', fail);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(8000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForTimeout(1500);

if ((await tid(page, 'main-button').count()) !== 1 || !(await tid(page, 'said').count()))
  fail("a first screen that says 'It said X%. It happened Y%.' with one main button [data-testid=main-button] that takes the standard method to about 90%",
    `${await tid(page, 'main-button').count()} main buttons, ${await tid(page, 'said').count()} 'said' numbers; first words: "${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 90)}"`);

await tid(page, 'main-button').click();
await page.waitForTimeout(800);
let s = await onScreen(page);
if (!(s.said >= 85 && s.said <= 95)) fail('the main button to bring the standard method to between 85% and 95%', `${s.said}%`);
if (!s.plan || !s.country) fail('[data-testid=answer] to carry data-plan and data-country', `${s.plan}, ${s.country}`);

const H = parseInt(s.plan.split('_')[1], 10);
const rows = (await getJson(`plan_${s.plan}.json`, fail)).rows;
const today = rows.find((r) => r.c === s.country && r.s === meta.last_year + 1);
let wi = meta.wgrid.indexOf(s.spend);
if (wi < 0 || today.f.mc[wi] !== s.said) fail(`the rating in the built file for ${s.country} at ${s.spend}% spending (${today.f.mc[wi]}%)`, `${s.said}%`);
let r = recount(rows, meta, wi, s.said, H);
let bad = compare(s, r);
if (bad) fail(bad[0], bad[1]);
if (r.red === 0) fail('some red squares at the 90% moment', 'none');
if (r.red && (await tid(page, 'years-short').count()) === 0) fail('the average years short of the failed ones [data-testid=years-short]', 'none');
const first = { ...s };

// One step on the slider by keyboard: everything moves together.
await tid(page, 'spend').focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(600);
s = await onScreen(page);
wi += 1;
if (s.spend !== meta.wgrid[wi] || s.said !== today.f.mc[wi]) fail(`one slider step to give ${meta.wgrid[wi]}% spending and a rating of ${today.f.mc[wi]}%`, `${s.spend}% and ${s.said}%`);
bad = compare(s, recount(rows, meta, wi, s.said, H));
if (bad) fail(`after one slider step: ${bad[0]}`, bad[1]);

const text = await page.locator('body').innerText();
if (/share no years/i.test(text) || !/counted within each country/i.test(text)) fail("the page to say 'counted within each country' and never 'share no years'", 'the old wording');
if (errors.length) fail('no page errors', errors[0]);
await browser.close();
console.log(`PASS demo: ${first.country} ${first.plan} at ${first.spend}%: it said ${first.said}%, it happened ${first.happened}% ` +
  `(${first.squares} squares, ${first.red} red, rated ${first.avg}% on average, interval ${first.interval ? first.interval.join('% to ') + '%' : 'too few to say'}, ` +
  `${first.calendar} calendar periods, ${first.within} counted within each country); one slider step moved all of it`);
