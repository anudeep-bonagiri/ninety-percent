"""numbers: every number the entry claims, written by one command and counted again here.
Run: .venv/bin/python checks/claims.py

`sh scripts/facts.sh` must write docs/facts.json with:
  data          {countries_in_file, countries_used, first_year, last_year}
  test          {plan: "60_30", n, first_start, last_start, calendar_periods, periods_within_country}
  headline      60/40, 30 years, 4% spending, test-set retirements the standard method rated 85 to 95:
                {spend, n, hits, said_avg, happened, lo, hi, countries, calendar_periods, verdict, sentence}
                percentages 0 to 100. verdict: "too hopeful" | "too gloomy" | "cannot tell" | "too few to say"
  brier         {mc, fix, base} for 60/40, 30 years, 4%
  impact        {before, after}: average points between "said" and "happened" for the standard method raw (before)
                and corrected (after), on the test set, all 25 spending rates, five bins. This is the before and after.
  four_percent  {usa: {hits, n}, others: {hits, n}}: 60/40, 4%, every 30 year retirement in the raw file
  sentences     the result sentences, each found word for word in README.md and docs/SUBMISSION.md
"""
import json
import os
import re
import subprocess

import numpy as np
import pandas as pd

import lib

fail = lib.failer("numbers")
H, W = 30, 4.0


def raw():
    df = pd.read_excel(os.path.join(lib.ROOT, "data", "JSTdatasetR6.xlsx"), sheet_name=0).sort_values(["iso", "year"])
    infl = df.groupby("iso")["cpi"].pct_change()
    df["r"] = 0.6 * ((1 + df.eq_tr) / (1 + infl) - 1) + 0.4 * ((1 + df.bond_tr) / (1 + infl) - 1)
    return df


def paid(returns, w):
    bal, n = 1.0, 0
    for r in returns:
        if bal < w - 1e-12:
            break
        bal, n = (bal - w) * (1 + r), n + 1
    return n


def near(a, b, tol, what):
    if a is None or b is None or abs(a - b) > tol:
        fail(f"{what} near {b:.2f} (my recount)", a)


def main():
    try:
        run = subprocess.run(["sh", "scripts/facts.sh"], cwd=lib.ROOT, capture_output=True, text=True, timeout=60)
    except subprocess.TimeoutExpired:
        fail("sh scripts/facts.sh to finish in 60 seconds", "still running")
    if run.returncode:
        fail("sh scripts/facts.sh to exit 0", f"exit {run.returncode}: {run.stderr.strip()[-200:]}")
    facts = json.load(open(os.path.join(lib.ROOT, "docs", "facts.json")))
    need = ["data", "test", "headline", "brier", "impact", "four_percent", "sentences"]
    if any(k not in facts for k in need):
        fail(f"docs/facts.json to hold {', '.join(need)}", f"only {', '.join(sorted(facts))}")

    df = raw()
    by = {iso: g.set_index("year").r for iso, g in df.groupby("iso")}
    used = [iso for iso, r in by.items() if r.notna().sum() >= 40]
    d = facts["data"]
    if (d["countries_in_file"], d["countries_used"], d["last_year"]) != (df.iso.nunique(), len(used), int(df.year.max())):
        fail(f"data: {df.iso.nunique()} countries in the file, {len(used)} used, through {int(df.year.max())}", d)

    tally = {"usa": [0, 0], "others": [0, 0]}
    for iso in used:
        r = by[iso]
        for s in r.index:
            win = r.reindex(range(s, s + H))
            if win.notna().all():
                t = tally["usa" if iso == "USA" else "others"]
                t[0] += paid(win.values, W / 100) == H
                t[1] += 1
    for k, (hits, n) in tally.items():
        if (facts["four_percent"][k]["hits"], facts["four_percent"][k]["n"]) != (hits, n):
            fail(f"four_percent.{k} = {hits} of {n} from the raw file", facts["four_percent"][k])

    meta, report = lib.load("meta.json"), lib.load("report.json")
    wg = meta["wgrid"]
    wi = wg.index(W)
    rows = lib.load("plan_60_30.json")["rows"]
    if "fix" not in meta["methods"]:
        fail("the corrected method 'fix' among the methods (core part)", meta["methods"])
    test = lib.common(rows, meta["methods"])
    t = facts["test"]
    want = (len(test), min(r["s"] for r in test), max(r["s"] for r in test),
            lib.calendar_periods([r["s"] for r in test], H), lib.country_periods(test, H))
    if (t["n"], t["first_start"], t["last_start"], t["calendar_periods"], t["periods_within_country"]) != want:
        fail(f"test set n, first, last, calendar periods, periods within country = {want}", t)

    sel = [r for r in test if abs(r["f"]["mc"][wi] - 90) <= 5]
    hits = [float(paid(by[r["c"]].reindex(range(r["s"], r["s"] + H)).values, W / 100) == H) for r in sel]
    h = facts["headline"]
    if (h["spend"], h["n"], h["hits"]) != (W, len(sel), int(sum(hits))):
        fail(f"headline at {W}% spending: {int(sum(hits))} of {len(sel)} lasted, replayed from the raw file", {k: h.get(k) for k in ("spend", "n", "hits")})
    avg = float(np.mean([r["f"]["mc"][wi] for r in sel]))
    near(h["said_avg"], avg, 0.3, "headline said_avg")
    near(h["happened"], 100 * sum(hits) / len(sel), 0.3, "headline happened")
    countries = len({r["c"] for r in sel})
    if h["calendar_periods"] != lib.calendar_periods([r["s"] for r in sel], H) or h["countries"] != countries:
        fail(f"headline: {countries} countries, {lib.calendar_periods([r['s'] for r in sel], H)} calendar periods", h)
    if countries < 3:
        verdict = "too few to say"
        if h["lo"] is not None or h["hi"] is not None:
            fail("no interval with fewer than 3 countries", (h["lo"], h["hi"]))
    else:
        _, _, wide = lib.both(sel, hits, H)
        near(h["lo"], 100 * wide[0], 4, "headline lo, the wider of the country and era intervals,")
        near(h["hi"], 100 * wide[1], 4, "headline hi, the wider of the country and era intervals,")
        verdict = "too hopeful" if h["hi"] < h["said_avg"] else "too gloomy" if h["lo"] > h["said_avg"] else "cannot tell"
    if h["verdict"] != verdict or verdict not in h["sentence"]:
        fail(f"headline verdict '{verdict}', and that phrase inside the headline sentence", f"{h['verdict']}: {h['sentence']}")

    # The plan the page opens on, both counts at every length, each retirement replayed from the raw file.
    wo = wg.index(4.5)
    for length in meta["horizons"]:
        every = lib.load(f"plan_60_{length}.json")["rows"]
        said = next(r["f"]["mc"][wo] for r in every if r["c"] == "USA" and r["s"] == meta["last_year"] + 1)
        for name, pool in (("tape", lib.common(every, meta["methods"])), ("every_start", [r for r in every if r["a"] and "mc" in r["f"]])):
            got = [r for r in pool if abs(r["f"]["mc"][wo] - said) <= 5]
            ok = [float(paid(by[r["c"]].reindex(range(r["s"], r["s"] + length)).values, 0.045) == length) for r in got]
            k = facts[name][str(length)]
            if (k["n"], k["hits"], k["countries"]) != (len(got), int(sum(ok)), len({r["c"] for r in got})):
                fail(f"{name} at {length} years: {int(sum(ok))} of {len(got)} lasted, replayed from the raw file", k)
            _, _, wide = lib.both(got, ok, length)
            near(k["lo"], 100 * wide[0], 4, f"{name} at {length} years, lo")
            near(k["hi"], 100 * wide[1], 4, f"{name} at {length} years, hi")

    for m in ("mc", "fix", "base"):
        near(facts["brier"][m], report["60_30"]["brier"][m][wi], 0.0006, f"brier.{m}")
    before, after = lib.gap(test, "mc", wg), lib.gap(test, "fix", wg)
    near(facts["impact"]["before"], before, 0.3, "impact.before")
    near(facts["impact"]["after"], after, 0.3, "impact.after")

    readme = open(os.path.join(lib.ROOT, "README.md")).read()
    sub_path = os.path.join(lib.ROOT, "docs", "SUBMISSION.md")
    sub = open(sub_path).read() if os.path.exists(sub_path) else ""
    if not facts["sentences"] or h["sentence"] not in facts["sentences"]:
        fail("sentences to list the result sentences, the headline among them", facts["sentences"])
    for s in facts["sentences"]:
        if "\u2014" in s or s not in readme or s not in sub:
            fail("each result sentence word for word in README.md and docs/SUBMISSION.md, with no em dash", f"missing or wrong: {s}")
    if "share no years" in readme or "counted within each country" not in readme:
        fail("README to say periods are 'counted within each country' and never 'share no years'", "the old wording")
    for head in ("Problem", "Intended users", "Data sources", "AI methods", "Key design choices", "Evaluation results",
                 "Limitations and risks", "Attribution"):
        m = re.search(rf"^##\s+{head}\s*\n(.*?)(?=^##\s|\Z)", sub, re.S | re.M)
        if not m or len(m.group(1).split()) < 30:
            fail(f"docs/SUBMISSION.md section '## {head}' with at least 30 words", "missing" if not m else f"{len(m.group(1).split())} words")
    print(f"PASS numbers: near 90% at {W}%: said {avg:.1f}% on average, lasted {100 * sum(hits) / len(sel):.0f}% "
          f"({int(sum(hits))} of {len(sel)}, {h['calendar_periods']} calendar periods), verdict {verdict}; "
          f"gap raw {before:.1f} points, corrected {after:.1f}; 4% plan USA {tally['usa'][0]}/{tally['usa'][1]}, others {tally['others'][0]}/{tally['others'][1]}")


if __name__ == "__main__":
    main()
