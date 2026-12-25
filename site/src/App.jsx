import React, { useEffect, useMemo, useState } from "react";
import { ratedNear, summarize, calibration, lasted, yearsFunded } from "./stats.js";

// One cell of the score table. No interval is drawn when there are too few countries to make one.
const versus = (v, wi) => (v.lo ? `${v.verdict[wi]} (${v.lo[wi].toFixed(3)} to ${v.hi[wi].toFixed(3)})` : v.verdict[wi]);

const METHODS = [
  { id: "mc", name: "Standard random draws", how: "Each simulated year is an independent draw from one bell curve fitted to this country's past returns. This is what most calculators do." },
  { id: "bb", name: "Block bootstrap", how: "Replays real past years in runs of five, so bad years stay together." },
  { id: "hist", name: "Plain history", how: "The share of this country's own finished retirements that the plan would have paid for." },
  { id: "ml", name: "Learned model", how: "Gradient boosting with isotonic recalibration. Trained only on other countries, and only on retirements that had already ended." },
];
const BAND = 5;
const pc = (x, d = 0) => (x * 100).toFixed(d) + "%";

function useJson(path) {
  const [state, setState] = useState({ path: null, data: null, error: null });
  useEffect(() => {
    let live = true;
    fetch(path)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((data) => live && setState({ path, data, error: null }))
      .catch((error) => live && setState({ path, data: null, error }));
    return () => { live = false; };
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
          <line x1={x(b.said)} x2={x(b.said)} y1={y(b.lo)} y2={y(b.hi)} className="bar" />
          <circle cx={x(b.said)} cy={y(b.rate)} r={3.5} className="dot">
            <title>{`Said ${b.said.toFixed(0)}% on average. Happened ${pc(b.rate)} (95% interval ${pc(b.lo)} to ${pc(b.hi)}). ${b.n} retirements, ${b.nonOverlapping} that share no years.`}</title>
          </circle>
        </g>
      ))}
      <text x={W / 2} y={H - 3} textAnchor="middle">what it said</text>
      <text x={8} y={H / 2} textAnchor="middle" transform={`rotate(-90 8 ${H / 2})`}>what happened</text>
    </svg>
  );
}

export default function App() {
  const meta = useJson("/data/meta.json");
  const report = useJson("/data/report.json");
  const [w, setW] = useState(4);
  const [mix, setMix] = useState(0.6);
  const [horizon, setHorizon] = useState(30);
  const [country, setCountry] = useState("USA");
  const [method, setMethod] = useState("mc");
  const mixKey = Math.round(mix * 100);
  const plan = useJson(`/data/plan_${mixKey}_${horizon}.json`);

  const m = meta.data;
  const rows = plan.data?.rows;
  const wi = m ? m.wgrid.indexOf(w) : -1;

  const view = useMemo(() => {
    if (!m || !rows || wi < 0) return null;
    const today = rows.find((r) => r.c === country && r.s === m.last_year + 1);
    const cards = METHODS.map((d) => {
      const p = today?.f[d.id]?.[wi];
      const bins = calibration(rows, d.id, wi, w, horizon);
      const near = p === undefined ? [] : ratedNear(rows, d.id, wi, p, BAND);
      return { ...d, p, bins, near, sum: summarize(near, w, horizon) };
    });
    return { today, cards, base: today?.f.base?.[wi] };
  }, [m, rows, wi, w, horizon, country]);

  if (meta.error || plan.error) {
    return <main><h1>Ninety Percent</h1><p className="warn">The results files are missing. Run <code>make build</code> in the repo, then reload.</p></main>;
  }
  if (!m) return <main><h1>Ninety Percent</h1><p>Loading the results…</p></main>;

  const nCountries = Object.keys(m.countries).length;
  const sel = view?.cards.find((c) => c.id === method);
  const rep = report.data?.[`${mixKey}_${horizon}`];
  const now = m.countries[country].now;
  const squares = sel ? [...sel.near].sort((a, b) => a.c.localeCompare(b.c) || a.s - b.s) : [];

  return (
    <main>
      <header>
        <h1>Ninety Percent</h1>
        <p className="lede">A retirement calculator says a plan has a 90% chance. How often did 90% come true?</p>
        <p className="cannot">
          Start with what nobody can know. A {horizon} year retirement takes {horizon} years to check, so even {m.last_year - 1870} years of records hold only a handful of periods that share no years.
          Every number below comes with an interval, and most intervals are wide. This page teaches what the percentage means. It is not advice and it cannot say whether any plan will work.
        </p>
      </header>

      <section className="controls">
        <div className="pick">
          <span>Stocks / bonds</span>
          {m.mixes.map((x) => (
            <button key={x} className={x === mix ? "on" : ""} onClick={() => setMix(x)}>{Math.round(x * 100)}/{Math.round((1 - x) * 100)}</button>
          ))}
        </div>
        <div className="pick">
          <span>Length</span>
          {m.horizons.map((h) => (
            <button key={h} className={h === horizon ? "on" : ""} onClick={() => setHorizon(h)}>{h} years</button>
          ))}
        </div>
        <label className="pick">
          <span>Example country</span>
          <select value={country} onChange={(e) => setCountry(e.target.value)}>
            {Object.entries(m.countries).map(([iso, c]) => <option key={iso} value={iso}>{c.name}</option>)}
          </select>
        </label>
      </section>
      <div className="sticky">
        <label className="slider">
          <span>Spending each year: <b>{w.toFixed(2)}%</b> of the starting pot, raised with prices</span>
          <input type="range" min={m.wgrid[0]} max={m.wgrid[m.wgrid.length - 1]} step={0.25} value={w} onChange={(e) => setW(parseFloat(e.target.value))} />
        </label>
      </div>

      {!view ? <p>Loading this plan…</p> : (
        <>
          <p className="note">
            The odds below are for an example plan starting in {m.last_year + 1}, using only {m.countries[country].name}'s records up to {m.last_year}. Pick a method to check it.
            {view.base !== undefined && <> For reference, {view.base}% of all finished {horizon} year retirements on record, in every country, paid for this plan.</>}
          </p>
          <section className="cards">
            {view.cards.map((c) => (
              <button key={c.id} className={"card" + (c.id === method ? " on" : "")} onClick={() => setMethod(c.id)} aria-pressed={c.id === method}>
                <h2>{c.name}</h2>
                <div className="odds">{c.p === undefined ? "no forecast" : c.p + "%"}</div>
                <p className="how">{c.how}</p>
                <p className="used">{usedLine(c.id, now, mix, horizon)}</p>
                <Dots bins={c.bins} />
                <p className="used">Report card for this plan, every country, past forecasts only. Dots on the line would be perfect. Bars are 95% intervals.</p>
              </button>
            ))}
          </section>

          <section className="grid">
            <h2>Every past retirement that {sel.name.toLowerCase()} rated like this one</h2>
            {sel.p === undefined ? <p>This method has no forecast for this plan in this country.</p> : sel.sum.n === 0 ? (
              <p className="verdict">In the past, this method never rated this plan between {Math.max(0, sel.p - BAND)}% and {Math.min(100, sel.p + BAND)}%. There is nothing to check today's {sel.p}% against.</p>
            ) : (
              <>
                <p>
                  Each square is one real retirement with this same plan that this method, using only earlier data, rated between {Math.max(0, sel.p - BAND)}% and {Math.min(100, sel.p + BAND)}%.
                  <span className="key ok" /> the money lasted <span className="key bad" /> it ran out
                </p>
                <div className="squares">
                  {squares.map((r) => {
                    const ok = lasted(r.a, w);
                    const short = horizon - yearsFunded(r.a, w);
                    return <span key={r.c + r.s} className={ok ? "sq ok" : "sq bad"} title={`${m.countries[r.c].name}, started ${r.s}. Rated ${r.f[method][wi]}%. ${ok ? "The money lasted." : `Ran out ${short} year${short === 1 ? "" : "s"} early.`}`} />;
                  })}
                </div>
                <p className="verdict">
                  It said about {sel.p}%. The money lasted in {sel.sum.hits} of {sel.sum.n}: <b>{pc(sel.sum.rate)}</b>, with a 95% interval of {pc(sel.sum.lo)} to {pc(sel.sum.hi)}.
                  Only <b>{sel.sum.nonOverlapping}</b> of these periods share no years, across {sel.sum.countries} {sel.sum.countries === 1 ? "country" : "countries"}.
                  {sel.sum.yearsShort !== null && <> The ones that failed ran out {sel.sum.yearsShort.toFixed(1)} years early on average.</>}
                </p>
                <p className="used">
                  {sel.sum.lo * 100 <= sel.p && sel.p <= sel.sum.hi * 100
                    ? `The interval contains ${sel.p}%. The records cannot tell this rating apart from a correct one.`
                    : `The interval does not contain ${sel.p}%. For plans rated like this one, the method was ${sel.sum.rate * 100 < sel.p ? "too hopeful" : "too gloomy"} in the past.`}
                  {" "}The interval resamples whole countries, because years inside one country move together.
                </p>
              </>
            )}
          </section>

          <section>
            <h2>Scores for this plan, against a plain base rate</h2>
            {!rep ? <p>No start years were scored by every method for this plan.</p> : (
              <>
                <table>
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
                </table>
                <p className="used">
                  Test set: {rep.n} retirements starting {rep.first_start} to {rep.last_start} in {rep.countries} countries that every method could score. They cover {rep.calendar_periods} separate calendar periods ({rep.non_overlapping} when counted within each country, but countries share the same years). The plan was paid for in {pc(rep.happened[wi])} of them.
                  The base rate is the share of all earlier finished retirements that paid for the plan. The corrected method passes the standard rating through a map from what it said to what happened, fitted only on other countries and on retirements that had already ended. Brackets are 95% intervals on the score difference, resampling whole countries and then whole eras, with the wider one shown. "Cannot tell" means the interval includes zero.
                </p>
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
          <li>With {nCountries} countries the intervals themselves are rough. Treat "cannot tell" as the normal answer.</li>
          <li>Before relying on any calculator: check which return assumptions it uses, and ask how its percentages have held up in the past.</li>
        </ul>
        <p className="used">
          Data: Jordà-Schularick-Taylor Macrohistory Database, Release 6, <a href="https://www.macrohistory.net/database/">macrohistory.net/database</a>, CC BY-NC-SA 4.0. Jordà, Schularick and Taylor (2017). Jordà, Knoll, Kuvshinov, Schularick and Taylor (2019), "The Rate of Return on Everything, 1870-2015". The results files on this site are derived from it and carry the same license.
        </p>
      </section>
    </main>
  );
}
