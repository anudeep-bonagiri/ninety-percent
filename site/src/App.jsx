import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Scene from "./Scene.jsx";
import { testSet, ratedBy, ratedNear, summarize, calibration, lasted, yearsFunded, shareText, printed, closestTo } from "./stats.js";

// One cell of the score table. No interval is drawn when there are too few countries to make one.
const versus = (v, wi) => (v.lo ? `${v.verdict[wi]} (${v.lo[wi].toFixed(3)} to ${v.hi[wi].toFixed(3)})` : v.verdict[wi]);

const METHODS = [
  { id: "mc", name: "Standard random draws", how: "Each simulated year is an independent draw from one bell curve fitted to this country's past returns." },
  { id: "bb", name: "Block bootstrap", how: "Replays real past years in runs of five, so bad years stay together." },
  { id: "hist", name: "Plain history", how: "The share of this country's own finished retirements that the plan would have paid for." },
  { id: "ml", name: "Learned model", how: "Gradient boosting with isotonic recalibration. Trained only on other countries, and only on retirements that had already ended." },
];
const BAND = 5;
// Opened 2026-12-26. InvestmentNews, June 24, 2016, reporting a Corporate Insight study.
const NEED_SOURCE = "https://investmentnews.com/retirement-planning/retirement-calculators-show-dramatically-different-results/68105";
// Opened 2026-12-25. It calls traditional Monte Carlo "the most commonly used approach to forecasting in financial planning".
const METHOD_SOURCE = "https://www.kitces.com/blog/monte-carlo-models-simulation-forecast-error-brier-score-retirement-planning/";

// One line on why plain history and the standard method give different numbers for the same plan.
function gapLine(hist, mc) {
  const why = "History replays only the runs of years this country really had. The standard method draws every year on its own, so it also counts runs that never happened.";
  if (mc === undefined) return null;
  if (hist === undefined) return "Plain history has no finished retirements to count for this plan here, so it gives no number to set beside the standard method.";
  if (hist === mc) return `Plain history and the standard method both say ${mc}% here, by different routes. ${why}`;
  return `Why plain history says ${hist}% and the standard method says ${mc}%: ${why.replace("History", "history")}`;
}
// Over every mix, length and spending rate in the score file: how often a method's Brier score beat the pooled base rate.
function againstBase(report, method) {
  const t = { better: 0, worse: 0, total: 0 };
  for (const r of Object.values(report)) for (const v of r?.vs_base[method]?.verdict ?? []) {
    t.total++;
    if (v in t) t[v]++;
  }
  return t;
}
const pc = (x, d = 0) => (x * 100).toFixed(d) + "%";

// The AI's trial. Three ways to get a 90%, and how often each one's own 90% came true on countries the AI never learned from.
const WAYS = [
  { id: "std", name: "Standard method", how: "random draws from this country's past" },
  { id: "ai", name: "AI correction", how: "learned how far the standard method missed in other countries" },
  { id: "base", name: "Simple count", how: "what 9 in 10 past retirements, in every country, could pay" },
];
function Scale({ value }) {
  const at = (v) => `${((Math.max(70, v) - 70) / 30) * 100}%`;
  return <span className="scale" aria-hidden="true"><i className="goal" style={{ left: at(90) }} /><i className="got" style={{ left: at(value) }} /></span>;
}
function Trial({ ai, mixKey, horizon, country, place, mlBase }) {
  const t = ai.test;
  const cell = ai.now[`${mixKey}_${horizon}`];
  const rate = { std: cell.by[country]?.std, ai: cell.by[country]?.ai, base: cell.base };
  const most = Math.max(...Object.values(t.by_length).map((o) => o.stretches));
  return (
    <section id="ai" className="trial" data-testid="ai-trial">
      <h2>The AI went on trial too. It lost to a simple count.</h2>
      <p>
        An AI model, a small Bayesian regression, learned how far the standard method had missed, then moved its 90% spending rate to fix it.
        It was tested once, on {ai.judged_on.length} countries it never learned from, for starts since {ai.from}. The pass mark was written down first.
      </p>
      <table>
        <thead><tr><th>Whose 90%</th><th>For this plan</th><th>How often it came true</th></tr></thead>
        <tbody>
          {WAYS.map((d) => (
            <tr key={d.id} data-testid={`way-${d.id}`}>
              <td><b>{d.name}</b><span className="how">{d.how}</span></td>
              <td className="big">{rate[d.id] === undefined ? "none" : `${rate[d.id].toFixed(1)}%`}</td>
              <td className="big">{`${t.lasted[d.id].toFixed(0)}%`}<Scale value={t.lasted[d.id]} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">
        For this plan: yearly spending that each one gives a 90% chance over {horizon} years, {mixKey}/{100 - mixKey} stocks and bonds, {place}. The line on each scale is 90%. The test holds {most} separate stretches of years at most, so the gaps could still be luck.
      </p>
      <p>
        <b>Why the AI failed.</b> It was too timid. It asked savers to give up more spending than 90% needed, and its average miss was the largest of the three.
        {mlBase?.total > 0 && ` An earlier model here, which predicted which plans last, beat a plain base rate in ${mlBase.better} of ${mlBase.total} cases and lost in ${mlBase.worse}.`}
      </p>
      <p className="cannot" data-testid="instead">
        <b>What to do instead.</b> When a calculator says 90%, ask what 9 in 10 past retirements, in every country, could pay. Treat it as a count, not a promise:
        before {ai.from}, in the countries the AI learned from, even that came true only {t.before.base.toFixed(0)}% of the time.
      </p>
      <details>
        <summary>The test by length, and how sure it is</summary>
        <div className="scroll"><table>
          <thead><tr><th>Length</th><th>Standard</th><th>AI</th><th>Simple count</th><th>Separate stretches</th></tr></thead>
          <tbody>{Object.entries(t.by_length).map(([H, o]) => (
            <tr key={H}><td>{H} years</td><td>{o.std.toFixed(0)}%</td><td>{o.ai.toFixed(0)}%</td><td>{o.base.toFixed(0)}%</td><td>{o.stretches}</td></tr>
          ))}</tbody>
        </table></div>
        <p className="used">
          The share that lasted at each method's own 90% spending rate, averaged over {Object.keys(t.by_length).length} lengths and 3 mixes. Average miss, where spending too much costs nine times spending too little: standard {t.loss.std}, AI {t.loss.ai}, simple count {t.loss.base}.
          Every 95% range on the difference between the AI and the other two includes zero.
          The AI looks at one thing, the dividend yield at the start. It learned from {ai.learned_from.length} countries, never the one it rates. The plan, the pass mark and the full result are in <a href="https://github.com/anudeep-bonagiri/ninety-percent/blob/master/docs/AI_TEST.md" target="_blank" rel="noopener noreferrer">docs/AI_TEST.md</a>.
        </p>
      </details>
    </section>
  );
}

// A file that has not answered after this long counts as not loaded, so the page never waits forever.
const GIVE_UP_MS = 20000;

function useJson(path) {
  const [state, setState] = useState({ path: null, data: null, error: null });
  useEffect(() => {
    let live = true;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), GIVE_UP_MS);
    fetch(path, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((data) => live && setState({ path, data, error: null }))
      .catch((error) => live && setState({ path, data: null, error }))
      .finally(() => clearTimeout(timer));
    return () => { live = false; clearTimeout(timer); stop.abort(); };
  }, [path]);
  return state.path === path ? state : { data: null, error: null };
}

function usedLine(id, now, mixKey, horizon) {
  if (!now) return "";
  if (id === "mc" && now.mc) {
    const u = now.mc;
    return `Used ${u.years} past years. Yearly log return after inflation: stocks ${pc(u.stock_mean, 1)} average, ${pc(u.stock_sd, 1)} spread. Bonds ${pc(u.bond_mean, 1)} average, ${pc(u.bond_sd, 1)} spread. Correlation ${u.corr.toFixed(2)}.`;
  }
  if (id === "bb" && now.bb) return `Used ${now.bb.years} past years and ${now.bb.blocks_available} possible five year runs.`;
  if (id === "hist" && now[`hist_${mixKey}_${horizon}`]) return `Used ${now[`hist_${mixKey}_${horizon}`]} finished ${horizon} year retirements from this country. They overlap heavily.`;
  if (id === "ml" && now.ml_feats) {
    const [dp, lt, inf] = now.ml_feats;
    const show = (x) => (x === null ? "missing" : pc(x, 1));
    return `Inputs: dividend yield ${show(dp)}, bond yield ${show(lt)}, five year inflation ${show(inf)}. Trained on ${now[`ml_train_${mixKey}_${horizon}`] ?? "?"} finished retirements in other countries.`;
  }
  return "";
}

function Dots({ bins }) {
  const W = 220, H = 120, pad = 18;
  const x = (v) => pad + (v / 100) * (W - 2 * pad);
  const y = (v) => H - pad - v * (H - 2 * pad);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="dots" role="img" aria-label="Report card: what the method said against what happened">
      <rect x={pad} y={pad} width={W - 2 * pad} height={H - 2 * pad} className="frame" />
      <line x1={x(0)} y1={y(0)} x2={x(100)} y2={y(1)} className="diag" />
      {bins.filter((b) => b.n > 0).map((b) => (
        <g key={b.from}>
          {b.lo !== null && <line x1={x(b.avg)} x2={x(b.avg)} y1={y(b.lo)} y2={y(b.hi)} className="bar" />}
          <circle cx={x(b.avg)} cy={y(b.rate)} r={3.5} className="dot" data-testid="dot" data-countries={b.countries}
            data-interval={b.lo === null ? "none" : `${Math.round(b.lo * 100)}-${Math.round(b.hi * 100)}`}>
            <title>{`Said ${b.avg.toFixed(0)}% on average. Happened ${pc(b.rate)}${b.lo === null ? `, too few countries (${b.countries}) for an interval` : ` (could be ${pc(b.lo)} to ${pc(b.hi)})`}. ${b.n} retirements, ${b.calendar} separate calendar periods, ${b.within} counted within each country.`}</title>
          </circle>
        </g>
      ))}
      <text x={W / 2} y={H - 3} textAnchor="middle">what it said</text>
      <text x={8} y={H / 2} textAnchor="middle" transform={`rotate(-90 8 ${H / 2})`}>what happened</text>
    </svg>
  );
}

// One full sentence under the numbers. The comparison is always with the average rating of the marks.
// "Cannot tell" names today's rating only when the range holds that too, so the line is never looser than the count.
function verdictLine(verdict, shown, said, sum, horizon) {
  const few = `${sum.n > 1 ? `But those ${sum.n} overlap: only` : "But that is only"} ${sum.calendar} separate ${horizon} year stretch${sum.calendar === 1 ? "" : "es"}.`;
  // Under 3 separate stretches the verdict stands on the count rule, but the line says how little is behind it.
  if (sum.calendar < 3 && verdict !== "cannot tell") {
    const lead = verdict === "too hopeful" ? "Too hopeful" : "Too gloomy";
    return `${lead} on ${sum.n === 1 ? "this one" : `these ${sum.n}`}, but ${sum.n === 1 ? "it is" : "they are"} only ${sum.calendar} separate ${horizon} year stretch${sum.calendar === 1 ? "" : "es"}.`;
  }
  if (verdict === "too hopeful") return `Too hopeful: even the top of the range is under their average rating, ${shown.avg}%.`;
  if (verdict === "too gloomy") return `Too gloomy: even the bottom of the range is over their average rating, ${shown.avg}%.`;
  if (sum.lo * 100 <= said && said <= sum.hi * 100) return `${few} Cannot tell if ${said}% was wrong.`;
  return `Cannot tell: the range includes their average rating, ${shown.avg}%.`;
}

// The page opens on the plan the write-up leads with, because 15 years is short enough for history to give a verdict.
// ?years=30 opens on the longer plan, where it cannot.
// WAR is counted by scripts/facts.py and is true for the opening plan only.
const WAR = 73;
const OPEN = { mix: 60, years: 15, spend: 4.5, country: "USA" };
const LONG = new URLSearchParams(typeof location === "undefined" ? "" : location.search).get("years") === "30";

export default function App() {
  const meta = useJson("/data/meta.json");
  const report = useJson("/data/report.json");
  const trial = useJson("/data/ai.json");
  // With no spending chosen, it sits where the standard method reads closest to 90%.
  const [chosen, setChosen] = useState(LONG ? null : OPEN.spend);
  const [mix, setMix] = useState(0.6);
  const [horizon, setHorizon] = useState(LONG ? 30 : OPEN.years);
  const [country, setCountry] = useState("USA");
  const scene = useRef(null);
  const [done, setDone] = useState(false);
  const mixKey = Math.round(mix * 100);
  const plan = useJson(`/data/plan_${mixKey}_${horizon}.json`);

  const m = meta.data;
  const rows = plan.data?.rows;

  // The tape, the cards and the scores use one test set: finished retirements that all methods scored.
  const set = useMemo(() => (m && rows ? testSet(rows, m.methods) : null), [m, rows]);
  const today = useMemo(() => (m && rows ? rows.find((r) => r.c === country && r.s === m.last_year + 1) : null), [m, rows, country]);
  const w = chosen ?? (m ? (today?.f.mc ? m.wgrid[closestTo(today.f.mc, 90)] : 4) : 4);
  const wi = m ? m.wgrid.indexOf(w) : -1;

  // The tape: what the standard method said today, and every past retirement it rated near that.
  const std = useMemo(() => {
    if (!set || wi < 0) return null;
    const p = today?.f.mc?.[wi];
    const near = p === undefined ? [] : ratedNear(set, "mc", wi, p, BAND).sort((a, b) => a.s - b.s || a.c.localeCompare(b.c));
    return { p, near, sum: summarize(near, w, horizon, (r) => r.f.mc[wi]) };
  }, [set, today, wi, w, horizon]);
  // The same count over every start the standard method rated, also the ones the other methods could not score.
  const every = useMemo(() => {
    const p = today?.f.mc?.[wi];
    if (!rows || p === undefined) return null;
    const near = ratedNear(ratedBy(rows, "mc"), "mc", wi, p, BAND).sort((a, b) => a.s - b.s || a.c.localeCompare(b.c));
    const s = summarize(near, w, horizon, (r) => r.f.mc[wi]);
    return s.n ? { ...s, ...printed(s), happened: shareText(s.hits, s.n) } : null;
  }, [rows, today, wi, w, horizon]);
  const marks = useMemo(() => (std && m ? std.near.map((r) => {
    const ok = lasted(r.a, w);
    const short = horizon - yearsFunded(r.a, w);
    return { id: r.c + r.s, ok, title: `${m.countries[r.c].name}, started ${r.s}. Rated ${r.f.mc[wi]}%. ${ok ? "The money lasted." : `Ran out ${short} year${short === 1 ? "" : "s"} early.`}` };
  }) : []), [std, m, w, wi, horizon]);

  // The four report cards are heavier to count, so they follow the slider a moment later.
  const lateW = useDeferredValue(w);
  const lateWi = m ? m.wgrid.indexOf(lateW) : -1;
  const view = useMemo(() => {
    if (!set || lateWi < 0) return null;
    const cards = METHODS.map((d) => {
      const p = today?.f[d.id]?.[lateWi];
      // Same order as the tape, so the standard card's range is the same redraw as the one over the tape.
      const near = p === undefined ? [] : ratedNear(set, d.id, lateWi, p, BAND).sort((a, b) => a.s - b.s || a.c.localeCompare(b.c));
      return { ...d, p, bins: calibration(set, d.id, lateWi, lateW, horizon), near, sum: summarize(near, lateW, horizon, (r) => r.f[d.id][lateWi]) };
    });
    return { cards, base: today?.f.base?.[lateWi] };
  }, [set, today, lateWi, lateW, horizon]);

  if (meta.error || plan.error) {
    return <main><div className="plainmsg"><h1>Ninety Percent</h1><p className="warn">The results files are missing. Run <code>make build</code> in the repo, then reload.</p></div></main>;
  }
  if (!m || (!trial.data && !trial.error)) return <main><div className="plainmsg"><h1>Ninety Percent</h1><p>Loading the results…</p></div></main>;

  const nCountries = Object.keys(m.countries).length;
  const rep = report.data?.[`${mixKey}_${horizon}`];
  const now = m.countries[country].now;
  const sum = std?.sum;
  // The verdict comes from the exact numbers. The printed ones carry enough decimals to give the same verdict.
  const shown = sum?.n ? { ...printed(sum), happened: shareText(sum.hits, sum.n) } : null;
  const verdict = shown ? shown.verdict : null;
  // When the fuller count reads differently from the tape, the first screen says so.
  const differs = every && every.lo !== null && every.verdict !== verdict;
  // The main button always goes to the spending level where the standard method reads closest to 90%.
  const w90 = today?.f.mc ? m.wgrid[closestTo(today.f.mc, 90)] : null;
  const said = std?.p;
  const opening = mixKey === OPEN.mix && horizon === OPEN.years && w === OPEN.spend && country === OPEN.country;
  const pullTape = () => {
    if (w90 !== null && !opening) setChosen(w90);
    scene.current?.pull();
  };
  // Once the tape is out, the main button offers the next thing to try: the same plan and spending, for 15 years.
  const NEXT = 15;
  const NEXT_LABEL = "Same plan, 15 years";
  const offerNext = done && w === w90 && horizon !== NEXT && m.horizons.includes(NEXT);
  const samePlanShorter = () => { setChosen(w); setHorizon(NEXT); };
  // From the opening plan the next thing to try is the same plan for 30 years, where history runs too short to tell.
  const offerLong = done && opening && m.horizons.includes(30);
  const samePlanLonger = () => { setChosen(w); setHorizon(30); };
  // Some plans never read 90% at any spending rate on the slider. Say so instead of leaving a 98% unexplained.
  const never90 = w90 !== null && w === w90 && said !== undefined && Math.abs(said - 90) > BAND;
  const mlBase = report.data ? againstBase(report.data, "ml") : null;
  const place = m.countries[country].name;
  const starts = std?.near.length ? [std.near[0].s, std.near[std.near.length - 1].s] : null;
  const lands = sum?.n ? `${sum.countries} ${sum.countries === 1 ? "country" : "countries"}` : "";

  return (
    <main>
      <section className="hero" data-testid="answer" data-plan={`${mixKey}_${horizon}`} data-country={country}>
        <div className="top">
          <p className="kicker"><b>Ninety Percent</b> <span className="narrow">tests retirement odds.</span><span className="wide">checks the standard random-draw method behind many retirement calculators against history.</span></p>
          <h1 aria-live="polite">
            {!std ? "Loading this plan…" : said === undefined ? "No forecast for this plan in this country." : shown
              ? <>{`It said ${said}%. `}<span className="then">It happened <span data-testid="happened">{`${shown.happened}%.`}</span></span></>
              : `It said ${said}%. Nothing to check it against.`}
          </h1>
          {std && said !== undefined && (
            <p className="verdict" data-testid="verdict">
              {never90 && <span data-testid="never-90">{`This plan never reads 90% between ${m.wgrid[0]}% and ${m.wgrid[m.wgrid.length - 1]}% spending. Closest is ${said}%. `}</span>}
              {!shown ? `No past retirement was rated within ${BAND} points of ${said}%.`
                : verdict === "too few to say" ? `Too few to say: these come from ${sum.countries} ${sum.countries === 1 ? "country" : "countries"}.` : verdictLine(verdict, shown, said, sum, horizon)}
              {differs && <span data-testid="every-verdict">{` Counting all ${every.n} starts it rated near ${said}%, ${every.happened}% lasted: ${every.verdict}.`}</span>}
            </p>
          )}
          {std && said !== undefined && (
            <p className="plan" data-testid="plan-line">
              <span className="narrow">{`${mixKey}/${100 - mixKey} stocks/bonds, ${horizon} years, ${place}.`}</span>
              <span className="wide">
                {`The plan: ${mixKey}/${100 - mixKey} stocks and bonds for ${horizon} years, rated for a ${m.last_year + 1} start in ${place}. `}
                {starts && `The ${sum.n} past retirement${sum.n === 1 ? "" : "s"} on the tape started ${starts[0]} to ${starts[1]} in ${lands}. `}
                Each mark is this plan replayed on real returns. Blue ran out.{" "}
                Data: Jordà-Schularick-Taylor Macrohistory Database.
              </span>
              {opening && shown && <span data-testid="opening-note">{` ${WAR} of the ${sum.n - sum.hits} that ran out went through a world war. Over 30 years this data cannot tell.`}</span>}
            </p>
          )}
          {trial.data && (
            <a className="ailine" href="#ai" data-testid="ai-line">
              <span className="narrow">The AI on trial lost. Ask what past retirements could pay.</span>
              <span className="wide">{`An AI is on trial here too. It tried to fix this method's 90% and lost to a simple count. So ask what 9 in 10 past retirements, in every country, could pay: ${trial.data.now[`${mixKey}_${horizon}`].base.toFixed(1)}% a year for this plan.`}</span>
            </a>
          )}
        </div>
        <Scene ref={scene} marks={marks} said={std && said !== undefined ? said : null} verdict={verdict} happened={shown ? shown.happened : null} onDone={setDone} />
        <div className="desk">
          <label className="slider">
            <span>Spend <b>{`${w.toFixed(2)}%`}</b> a year</span>
            <input data-testid="spend" type="range" min={m.wgrid[0]} max={m.wgrid[m.wgrid.length - 1]} step={0.25} value={w} onChange={(e) => setChosen(parseFloat(e.target.value))}
              aria-describedby="spend-note" />
            <span className="ends" aria-hidden="true"><i>{`${m.wgrid[0]}%`}</i><i>{`${m.wgrid[m.wgrid.length - 1]}%`}</i></span>
            <span id="spend-note" className="sr">Moving this changes the rating in the machine's window and the marks on the tape.</span>
          </label>
          <button className="main" data-testid="main-button" onClick={offerLong ? samePlanLonger : offerNext ? samePlanShorter : pullTape} disabled={!today?.f.mc}>
            {offerLong ? "Same plan, 30 years" : w90 !== null && w !== w90 && !opening ? "Back to about 90%" : offerNext ? NEXT_LABEL : done ? "Print it again" : marks.length ? `Print all ${marks.length}` : "Print the tape"}
          </button>
          <a className="planlink" href="#plan">Change the plan</a>
        </div>
      </section>

      {trial.data && <Trial ai={trial.data} mixKey={mixKey} horizon={horizon} country={country} place={place} mlBase={mlBase} />}
      {trial.error && <p className="warn">The AI's test results could not load. Reload to try again.</p>}

      {std && said !== undefined && shown && (
        <section>
          <h2>The count on the tape</h2>
          <p className="count">
            {`Of the ${sum.n} past retirement${sum.n === 1 ? "" : "s"} on the tape, each rated within ${BAND} points of ${said}%, the money lasted in ${sum.hits}. `}
            {shown.lo !== null && shown.lo !== shown.hi && <>With so few separate stretches, the true share could be <span data-testid="interval">{`${shown.lo}% to ${shown.hi}%.`}</span>{" "}</>}
            {shown.lo !== null && shown.lo === shown.hi && <>Every country and every era gave the same result, so redrawing them cannot move the range: <span data-testid="interval">{`${shown.lo}% to ${shown.hi}%.`}</span> That is a limit of the method, not certainty.{" "}</>}
            {sum.hi === 1 && sum.lo !== 1 && <span data-testid="why-100">The top is a real 100%, not a cap: a redraw can pick only eras where every one lasted. </span>}
            {"They were rated "}<span data-testid="rated-avg">{`${shown.avg}%`}</span>{" on average. They cover "}
            <span data-testid="periods-calendar">{`${sum.calendar} separate calendar period${sum.calendar === 1 ? "" : "s"},`}</span>{" "}
            <span data-testid="periods-country">{`${sum.within} counted within each country.`}</span>
          </p>
          {every && (
            <p className="count" data-testid="every-start">
              {every.n === sum.n ? `That is every past start the standard method rated within ${BAND} points of ${said}%.` : <>
                The tape keeps only the starts all six methods could score, which leaves out most early ones.{" "}
                {`Counting every start the standard method rated within ${BAND} points of ${said}%, the money lasted in ${every.hits} of ${every.n}, ${every.happened}%`}
                {every.lo === null ? `, from ${every.countries} ${every.countries === 1 ? "country" : "countries"}: too few to say.` : ` (could be ${every.lo}% to ${every.hi}%, ${every.countries} countries, average rating ${every.avg}%). Verdict on that count: ${every.verdict}.`}
              </>}
            </p>
          )}
        </section>
      )}
      {every && said !== undefined && !shown && (
        <p className="count" data-testid="every-start">
          {`Counting every start the standard method rated within ${BAND} points of ${said}%, the money lasted in ${every.hits} of ${every.n}, ${every.happened}%`}
          {every.lo === null ? `, from ${every.countries} ${every.countries === 1 ? "country" : "countries"}: too few to say.` : ` (could be ${every.lo}% to ${every.hi}%, ${every.countries} countries, average rating ${every.avg}%). Verdict on that count: ${every.verdict}.`}
        </p>
      )}

      <section className="explain">
        <h2>What the tape shows</h2>
        <p>
          The standard method draws each simulated year at random from one bell curve fitted to a country's past returns.
          {" "}It is a common method in retirement calculators: one study calls it "the most commonly used approach to forecasting in financial planning" (<a data-testid="method-source" href={METHOD_SOURCE} target="_blank" rel="noopener noreferrer">Kitces.com, Tharp and Fitzpatrick</a>).
          {" "}No commercial calculator was tested.
        </p>
        <p data-testid="need">
          Why check it: in a 2016 Corporate Insight study, more than ten public calculators gave one saver monthly incomes from $3,772 to $6,013 (<a href={NEED_SOURCE} target="_blank" rel="noopener noreferrer">InvestmentNews</a>).
        </p>
        <p className="cannot">
          A {horizon} year retirement takes {horizon} years to check, so {m.last_year - 1870} years of records hold only a few separate ones. Countries share the same years, wars and crashes.
          This page teaches what the percentage means. It is not advice and it cannot say whether any plan will work.
        </p>
        <details>
          <summary>How to read each mark and the range</summary>
          <p>
            {said !== undefined && <>For a start in {m.last_year + 1}, the first year after the records end, the standard method gives this example plan {said}%, using only {m.countries[country].name}'s records up to {m.last_year}. </>}
            Each mark is the same plan replayed on the real returns that followed one start year in one country. No person is behind a mark. The tape holds the start years and countries that the same method, using only data from before that start year, rated within {BAND} points of that, and that all six methods could score. A dark mark means the money lasted. A blue mark means it ran out. The legend counts the marks printed so far, and the stamp at the end is the share that lasted.
            {sum?.n > 0 && sum.yearsShort !== null && <> <span data-testid="years-short">The ones that ran out did so {sum.yearsShort.toFixed(1)} years early on average.</span></>}
            {" "}Tap a mark to read its country and start year.
          </p>
          <p>
            The share that lasted is counted over every mark. "Could be" is a 95% range. It is made by drawing whole countries again, then whole eras of {horizon} years, and keeping the wider of the two, because years inside one country and one era move together.
            The verdict compares that range with the average rating of the marks, not with the plan's own rating. With fewer than 3 countries the page says "too few to say" and gives no range.
          </p>
        </details>
      </section>

      <section className="controls" id="plan">
        <div className="pick">
          <span>Stocks / bonds</span>
          {m.mixes.map((x) => (
            <button key={x} data-testid={`mix-${Math.round(x * 100)}`} className={x === mix ? "on" : ""} aria-pressed={x === mix} onClick={() => setMix(x)}>{Math.round(x * 100)}/{Math.round((1 - x) * 100)}</button>
          ))}
        </div>
        <div className="pick">
          <span>Length</span>
          {m.horizons.map((h) => (
            <button key={h} data-testid={`length-${h}`} className={h === horizon ? "on" : ""} aria-pressed={h === horizon} onClick={() => setHorizon(h)}>{h} years</button>
          ))}
        </div>
        <label className="pick">
          <span>Example country</span>
          <select data-testid="country" value={country} onChange={(e) => setCountry(e.target.value)}>
            {Object.entries(m.countries).map(([iso, c]) => <option key={iso} value={iso}>{c.name}</option>)}
          </select>
        </label>
      </section>

      {!view ? <p>Loading this plan…</p> : (
        <>
          <section>
            <h2>The same plan, four ways</h2>
            <p className="note">
              Each number is for the example plan starting in {m.last_year + 1}, at {lateW.toFixed(2)}% spending. Each method is checked on the same past retirements as the tape.
              {view.base !== undefined && <> For reference, {view.base}% of all finished {horizon} year retirements on record, in every country, paid for this plan.</>}
            </p>
            {gapLine(view.cards[2].p, view.cards[0].p) && (
              <details><summary>Why plain history and the standard method differ</summary><p className="note" data-testid="gap-line">{gapLine(view.cards[2].p, view.cards[0].p)}</p></details>
            )}
            <div className="cards">
              {view.cards.map((c) => (
                <article key={c.id} className="card">
                  <h3>{c.name}</h3>
                  <div className="odds">{c.p === undefined ? "no forecast" : c.p + "%"}</div>
                  <p className="how">{c.how}</p>
                  {c.id === "ml" && mlBase?.total > 0 && (
                    <p className="how" data-testid="ml-score">
                      Scored against the base rate over {mlBase.total} cases ({m.mixes.length} mixes, {m.horizons.length} lengths, {m.wgrid.length} spending rates), it was better in {mlBase.better} and worse in {mlBase.worse}. Read it as a tested idea that did not work, not as a better forecast.
                    </p>
                  )}
                  {c.p !== undefined && (
                    <p className="past">
                      {c.sum.n === 0 ? `It never rated a past retirement within ${BAND} points of ${c.p}%.`
                        : `Past retirements it rated within ${BAND} points of ${c.p}%: the money lasted in ${c.sum.hits} of ${c.sum.n}, ${shareText(c.sum.hits, c.sum.n)}%. ${c.sum.lo === null ? "Too few countries to give a range." : c.sum.lo === c.sum.hi ? `Every redraw of countries and eras gave ${pc(c.sum.lo)}. That is a limit of the method, not certainty.` : `Could be ${pc(c.sum.lo)} to ${pc(c.sum.hi)}.`}`}
                    </p>
                  )}
                  <Dots bins={c.bins} />
                  <details>
                    <summary>What it used</summary>
                    <p className="used">{usedLine(c.id, now, mix, horizon)}</p>
                    <p className="used">Report card for this plan across every spending level it was rated at. Dots on the line would be perfect. Bars are 95% ranges. A dot from fewer than 3 countries has no bar.</p>
                  </details>
                </article>
              ))}
            </div>
          </section>

          <section>
            <h2>Scores for this plan, against a plain base rate</h2>
            {report.error ? <p className="warn" data-testid="scores-state">The scores file could not load, so no scores are shown. Reload to try again.</p>
              : !report.data ? <p data-testid="scores-state">Loading the scores…</p>
              : !rep ? <p data-testid="scores-state">No start years were scored by every method for this plan.</p> : (
              <>
                <div className="scroll"><table>
                  <thead><tr><th>Method</th><th>Brier score (lower is better)</th><th>Against the base rate</th><th>Against standard</th></tr></thead>
                  <tbody>
                    {[...METHODS, { id: "fix", name: "Standard method, corrected" }, { id: "base", name: "Base rate (reference)" }].filter((d) => rep.brier[d.id]).map((d) => (
                      <tr key={d.id}>
                        <td>{d.name}</td>
                        <td>{rep.brier[d.id][wi].toFixed(3)}</td>
                        <td>{d.id === "base" ? "" : versus(rep.vs_base[d.id], wi)}</td>
                        <td>{d.id === "mc" ? "" : versus(rep.vs_mc[d.id], wi)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
                <details>
                  <summary>How the scores are counted</summary>
                  <p className="used">
                  Test set: {rep.n} retirements starting {rep.first_start} to {rep.last_start} in {rep.countries} countries that every method could score. They cover {rep.calendar_periods} separate calendar periods ({rep.non_overlapping} when counted within each country, but countries share the same years). The plan was paid for in {pc(rep.happened[wi])} of them.
                  The base rate is the share of all earlier finished retirements that paid for the plan. The corrected method passes the standard rating through a map from what it said to what happened, fitted only on other countries and on retirements that had already ended. Brackets are 95% intervals on the score difference, resampling whole countries and then whole eras, with the wider one shown. "Cannot tell" means the interval includes zero.
                  </p>
                </details>
              </>
            )}
          </section>
        </>
      )}

      <section className="limits">
        <h2>Where this can fail</h2>
        <ul>
          <li>These {nCountries} countries are survivors. Markets that closed for good are not in the file, so real history was worse than this.</li>
          <li>The file lists {m.countries_in_file} countries. {m.no_returns.join(" and ")} have no stock or bond returns in it, so {nCountries} are used. Records end in {m.last_year}.</li>
          <li>Some years are missing, mostly around wars: {Object.values(m.countries).filter((c) => c.gaps.length).map((c) => `${c.name} ${c.gaps[0]}${c.gaps.length > 1 ? " to " + c.gaps[c.gaps.length - 1] : ""}`).join(", ")}. A retirement that crosses a missing year is left out, which hides some of the worst periods.</li>
          <li>Each plan holds its own country's stocks and bonds in its own currency. No taxes, fees, pensions or changes in spending.</li>
          <li>German bonds lost almost everything in 1923. The build caps that loss at 99.99%, and the size of the cap moves Germany's later ratings.</li>
          <li>With {nCountries} countries the intervals themselves are rough. Treat "cannot tell" as the normal answer.</li>
          <li>No commercial calculator was tested. Real ones use their own return forecasts, so their numbers can differ from this method's.</li>
          <li>Before relying on any calculator: check which return assumptions it uses, and ask how its percentages have held up in the past.</li>
        </ul>
        <p className="used">
          Data: Jordà-Schularick-Taylor Macrohistory Database, Release 6, <a href="https://www.macrohistory.net/database/" target="_blank" rel="noopener noreferrer">macrohistory.net/database</a>, CC BY-NC-SA 4.0. Jordà, Schularick and Taylor (2017). Jordà, Knoll, Kuvshinov, Schularick and Taylor (2019), "The Rate of Return on Everything, 1870-2015". The results files on this site are derived from it and carry the same license.
        </p>
      </section>
    </main>
  );
}
