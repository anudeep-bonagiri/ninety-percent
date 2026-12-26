"""Every number the entry claims, counted from the raw file and the built results.

Run through `sh scripts/facts.sh`. Prints the facts as JSON. The result sentences it writes are
copied word for word into README.md and docs/SUBMISSION.md, between the two "facts" marker lines,
so the write-up cannot drift from the numbers.

Counting rules (the same ones the page uses, site/src/stats.js):
- Test set: finished retirements that all six methods scored.
- Calendar periods: all starts in all countries together, take one, skip the next H years.
- Interval: resample whole countries, then whole eras (era = (start - 1870) // H), show the wider.
- Fewer than 3 countries: "too few to say" and no interval.
"""
import json
import os
import re
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from ninety import build, core, data  # noqa: E402

MIX, H, W = 60, 30, 4.0
OPENS_AT, PLACE = 4.5, "USA"  # the plan the page opens on: spending where the standard method reads closest to 90% at 30 years
WARS = ((1914, 1918), (1939, 1945))
BANDS = (3, 5, 10)  # points around today's rating. The page uses 5
BINS = ((0, 20), (20, 40), (40, 60), (60, 80), (80, 100.01))
START, END = "<!-- facts:start -->", "<!-- facts:end -->"


def read(name):
    with open(os.path.join(build.OUT, name)) as fh:
        return json.load(fh)


def page_interval(keys, hits):
    """The page's interval (stats.js boot), step for step, so README and page show the same numbers."""
    groups = {}
    for k, h in zip(keys, hits):
        g = groups.setdefault(k, [0, 0])
        g[0] += h
        g[1] += 1
    # JavaScript lists whole-number keys in rising order and other keys in the order they were added.
    gs = [groups[k] for k in (sorted(groups) if all(isinstance(k, int) for k in groups) else groups)]
    seed, out = 12345, []
    for _ in range(2000):
        hit = total = 0
        for _ in gs:
            seed = (seed * 1664525 + 1013904223) % 2**32
            g = gs[int(seed / 2**32 * len(gs))]
            hit += g[0]
            total += g[1]
        out.append(hit / total)
    out.sort()
    return out[50], out[1949]


def gap(rows, method, wg):
    """Average distance in points between what a method said and what happened. Five bins, all spending rates."""
    said = np.array([r["f"][method] for r in rows], float).ravel()
    hit = np.array([[r["a"][-1] >= w - 1e-9 for w in wg] for r in rows], float).ravel()
    total = 0.0
    for a, b in BINS:
        m = (said >= a) & (said < b)
        if m.any():
            total += m.sum() * abs(said[m].mean() - 100 * hit[m].mean())
    return total / len(said)


def four_percent(df):
    """60/40, 4% spending: every 30 year retirement in the raw file, replayed year by year."""
    tally = {"usa": [0, 0], "others": [0, 0]}
    isos = data.usable_countries(df)
    for iso in isos:
        g = df[df.iso == iso].set_index("year")
        r = core.mix_returns(g.rs, g.rb, MIX / 100)
        r = dict(zip(g.index, r))
        for s in g.index:
            win = [r.get(y, np.nan) for y in range(s, s + H)]
            if not np.isnan(win).any():
                t = tally["usa" if iso == "USA" else "others"]
                t[0] += core.simulate_plan(win, W / 100) == H
                t[1] += 1
    return {k: {"hits": int(h), "n": int(n)} for k, (h, n) in tally.items()}, len(isos)


def near_today(meta, length, band=5):
    """What the page says for the plan it opens on, at one length: today's rating, and every test set
    retirement the standard method rated within `band` points of it. The page uses 5."""
    wi = meta["wgrid"].index(OPENS_AT)
    rows = read(f"plan_{MIX}_{length}.json")["rows"]
    said = next(r["f"]["mc"][wi] for r in rows if r["c"] == PLACE and r["s"] == meta["last_year"] + 1)
    sel = [r for r in rows if r["a"] and all(m in r["f"] for m in meta["methods"]) and abs(r["f"]["mc"][wi] - said) <= band]
    sel.sort(key=lambda r: (r["s"], r["c"]))
    hits = [int(r["a"][-1] >= OPENS_AT - 1e-9) for r in sel]
    c = page_interval([r["c"] for r in sel], hits)
    e = page_interval([(r["s"] - 1870) // length for r in sel], hits)
    lo, hi = min(c[0], e[0]), max(c[1], e[1])
    allowed = [1 - r["f"]["mc"][wi] / 100 for r in sel]
    war = [any(r["s"] <= b and r["s"] + length - 1 >= a for a, b in WARS) for r in sel]
    out = {"length": length, "spend": OPENS_AT, "said": said, "n": len(sel), "hits": sum(hits), "ran_out": len(sel) - sum(hits),
           "allowed": round(sum(allowed), 1), "said_avg": round(100 - 100 * sum(allowed) / len(sel), 1),
           "happened": round(100 * sum(hits) / len(sel)), "lo": round(100 * lo), "hi": round(100 * hi),
           "countries": len({r["c"] for r in sel}), "first_start": sel[0]["s"], "last_start": sel[-1]["s"],
           "calendar_periods": core.non_overlapping([r["s"] for r in sel], length),
           "ran_out_in_war": sum(1 - h for h, x in zip(hits, war) if x), "n_no_war": war.count(False),
           "ran_out_no_war": sum(1 - h for h, x in zip(hits, war) if not x),
           "allowed_no_war": round(sum(a for a, x in zip(allowed, war) if not x), 1),
           "ran_out_countries": len({r["c"] for r, h in zip(sel, hits) if not h}),
           "ran_out_usa": sum(1 - h for r, h in zip(sel, hits) if r["c"] == "USA"), "n_usa": sum(r["c"] == "USA" for r in sel)}
    out["verdict"] = "too hopeful" if out["hi"] < out["said_avg"] else "too gloomy" if out["lo"] > out["said_avg"] else "cannot tell"
    calm = [(r, h) for r, h, x in zip(sel, hits, war) if not x]
    c = page_interval([r["c"] for r, _ in calm], [h for _, h in calm])
    e = page_interval([(r["s"] - 1870) // length for r, _ in calm], [h for _, h in calm])
    out["lo_no_war"], out["hi_no_war"] = round(100 * min(c[0], e[0])), round(100 * max(c[1], e[1]))
    return out


def ended_by(df, year):
    """Every finished H year retirement in the raw file that had ended by `year`, and how many ran through a world war."""
    n = war = 0
    for iso in data.usable_countries(df):
        g = df[df.iso == iso].set_index("year")
        for s in g.index:
            if s + H <= year and all(bool(g.ok.get(y, False)) for y in range(s, s + H)):
                n += 1
                war += any(s <= b and s + H - 1 >= a for a, b in WARS)
    return {"year": year, "n": n, "through_war": int(war)}


def tally_against_base(report, method):
    """Over every mix, length and spending rate: how often the method's Brier score beat the base rate."""
    t = {"better": 0, "worse": 0, "cannot tell": 0, "too few to say": 0}
    for r in report.values():
        if r:
            for v in r["vs_base"][method]["verdict"]:
                t[v] += 1
    return t


def facts():
    df = data.load()
    meta, report = read("meta.json"), read("report.json")
    wg = meta["wgrid"]
    wi = wg.index(W)
    rows = read(f"plan_{MIX}_{H}.json")["rows"]
    test = [r for r in rows if r["a"] and all(m in r["f"] for m in meta["methods"])]
    fp, used = four_percent(df)
    out = {"data": {"countries_in_file": int(df.iso.nunique()), "countries_used": used,
                    "first_year": int(df.year.min()), "last_year": int(df.year.max())}}
    out["test"] = {"plan": f"{MIX}_{H}", "n": len(test), "countries": len({r["c"] for r in test}),
                   "first_start": min(r["s"] for r in test), "last_start": max(r["s"] for r in test),
                   "calendar_periods": core.non_overlapping([r["s"] for r in test], H),
                   "periods_within_country": sum(core.non_overlapping([r["s"] for r in test if r["c"] == c], H)
                                                 for c in {r["c"] for r in test})}

    sel = [r for r in test if abs(r["f"]["mc"][wi] - 90) <= 5]
    hits = [int(r["a"][-1] >= W - 1e-9) for r in sel]
    h = {"spend": W, "n": len(sel), "hits": sum(hits), "countries": len({r["c"] for r in sel}),
         "calendar_periods": core.non_overlapping([r["s"] for r in sel], H),
         "periods_within_country": sum(core.non_overlapping([r["s"] for r in sel if r["c"] == c], H)
                                       for c in {r["c"] for r in sel}),
         "said_avg": None, "happened": None, "lo": None, "hi": None, "verdict": "too few to say"}
    if sel:
        h["said_avg"] = round(float(np.mean([r["f"]["mc"][wi] for r in sel])), 1)
        h["happened"] = round(100 * sum(hits) / len(sel), 1)
        h["first_start"], h["last_start"] = min(r["s"] for r in sel), max(r["s"] for r in sel)
    if h["countries"] >= 3:
        c = page_interval([r["c"] for r in sel], hits)
        e = page_interval([(r["s"] - 1870) // H for r in sel], hits)
        h["lo"], h["hi"] = round(100 * min(c[0], e[0]), 1), round(100 * max(c[1], e[1]), 1)
        h["verdict"] = ("too hopeful" if h["hi"] < h["said_avg"] else
                        "too gloomy" if h["lo"] > h["said_avg"] else "cannot tell")
    out["headline"] = h

    b = report[f"{MIX}_{H}"]
    out["brier"] = {m: b["brier"][m][wi] for m in meta["methods"]}
    out["brier_against_base"] = {m: b["vs_base"][m]["verdict"][wi] for m in meta["methods"] if m != "base"}
    out["impact"] = {"before": round(gap(test, "mc", wg), 1), "after": round(gap(test, "fix", wg), 1)}
    out["four_percent"] = fp
    out["standard_against_base"] = tally_against_base(report, "mc")
    out["learned_against_base"] = tally_against_base(report, "ml")
    out["corrected_against_base"] = tally_against_base(report, "fix")
    out["by_length"] = {str(x): near_today(meta, x) for x in meta["horizons"]}
    out["by_band"] = {str(b): {str(x): near_today(meta, x, b)["verdict"] for x in meta["horizons"]} for b in BANDS}
    now = meta["countries"][PLACE]["now"]
    out["learned_today"] = {"trained_on": now[f"ml_train_{MIX / 100}_{H}"], "other_countries": used - 1,
                            "start": meta["last_year"] + 1, "ended_by": ended_by(df, 1960)}
    out["sentences"] = sentences(out)
    h["sentence"] = out["sentences"][1]
    return out


def sentences(f):
    d, t, h, b, i, fp = f["data"], f["test"], f["headline"], f["brier"], f["impact"], f["four_percent"]
    vb = f["brier_against_base"]
    mix = f"{MIX}/{100 - MIX} mix, {H} years"
    s = [f"Test set for the {mix}: {t['n']} finished retirements starting {t['first_start']} to {t['last_start']} "
         f"in {t['countries']} countries, each scored by all six methods. That is {t['calendar_periods']} separate "
         f"calendar periods. It is {t['periods_within_country']} periods when counted within each country, but "
         f"countries share the same years."]
    if h["verdict"] == "too few to say":
        s.append(f"At {W:g}% spending the standard method rated {h['n']} of those retirements between 85% and 95%, "
                 f"in {h['countries']} countries. That is too few to say anything.")
    else:
        meaning = {"cannot tell": "the interval holds the average rating, so the data cannot say the method was wrong",
                   "too hopeful": "the whole interval sits below the average rating",
                   "too gloomy": "the whole interval sits above the average rating"}[h["verdict"]]
        s.append(f"At {W:g}% spending the standard method rated {h['n']} of those retirements between 85% and 95%, "
                 f"{h['said_avg']:.1f}% on average. The money lasted in {h['hits']} of them, {h['happened']:.1f}% "
                 f"(interval {h['lo']:.1f}% to {h['hi']:.1f}%, the wider of the country and era intervals; "
                 f"{h['countries']} countries, {h['calendar_periods']} separate calendar periods). "
                 f"Verdict: {h['verdict']}, {meaning}.")
    s.append(f"Brier score for the same plan (0 is perfect, lower is better): standard method {b['mc']:.3f}, "
             f"corrected standard method {b['fix']:.3f}, block bootstrap {b['bb']:.3f}, plain history {b['hist']:.3f}, "
             f"learned model {b['ml']:.3f}, pooled base rate {b['base']:.3f}. Against the base rate, on the wider "
             f"interval: standard method {vb['mc']}, corrected {vb['fix']}, block bootstrap {vb['bb']}, "
             f"plain history {vb['hist']}, learned model {vb['ml']}.")
    change = ("The correction made it worse." if i["after"] > i["before"] + 0.05 else
              "The correction made it closer." if i["after"] < i["before"] - 0.05 else "The correction changed nothing.")
    s.append(f"Before and after: across all {len(read('meta.json')['wgrid'])} spending rates on the test set, the "
             f"standard method's ratings sat {i['before']:.1f} points from what happened on average. After the "
             f"correction learned from earlier retirements in other countries, they sat {i['after']:.1f} points away. "
             f"{change}")
    u, o = fp["usa"], fp["others"]
    s.append(f"The 4% plan with a {MIX}/{100 - MIX} mix, every {H} year retirement in the raw file: it lasted in {u['hits']} of {u['n']} "
             f"United States retirements ({100 * u['hits'] / u['n']:.0f}%) and in {o['hits']} of {o['n']} "
             f"({100 * o['hits'] / o['n']:.0f}%) in the other {d['countries_used'] - 1} countries.")
    for key, name in (("standard_against_base", "standard method"), ("learned_against_base", "learned model"),
                      ("corrected_against_base", "corrected standard method")):
        k = f[key]
        total = sum(k.values())
        few = f", too few to say in {k['too few to say']}" if k["too few to say"] else ""
        s.append(f"Over all {total} cases (3 mixes, 4 lengths, 25 spending rates), the {name} beat the pooled base "
                 f"rate in {k['better']}, was worse in {k['worse']}, and the data cannot tell in {k['cannot tell']}{few}.")
    s += [f"The plan the page opens on ({MIX}/{100 - MIX} mix, {k['spend']:g}% spending, rated today for the United States), at {k['length']} years: "
          f"the standard method said {k['said']}%. It rated {k['n']} test set retirements within 5 points of that, {k['said_avg']:.1f}% on average, "
          f"and the money lasted in {k['hits']}, {k['happened']}% (range {k['lo']}% to {k['hi']}%, {k['countries']} countries, "
          f"{k['calendar_periods']} separate calendar periods). Verdict: {k['verdict']}." for k in f["by_length"].values()]
    k = f["by_length"]["15"]
    s.append(f"Of those {k['n']} retirements at 15 years, {k['ran_out']} ran out. The ratings allowed for about {k['allowed']:.0f}. "
             f"{k['ran_out_in_war']} of the {k['ran_out']} ran through a world war. Among the {k['n_no_war']} that did not, {k['ran_out_no_war']} ran out "
             f"where the ratings allowed for about {k['allowed_no_war']:.0f}, and the range for the share that lasted, {k['lo_no_war']}% to {k['hi_no_war']}%, "
             f"{'holds' if k['hi_no_war'] >= 100 - 100 * k['allowed_no_war'] / k['n_no_war'] else 'sits below'} their average rating. All {k['ran_out']} came from {k['ran_out_countries']} of the {k['countries']} countries. "
             f"In the United States {k['ran_out_usa']} of {k['n_usa']} ran out.")
    k = f["by_length"]["10"]
    s.append(f"Of those {k['n']} retirements at 10 years, {k['ran_out']} ran out. The ratings allowed for about {k['allowed']:.0f}. "
             f"{k['ran_out_in_war']} of the {k['ran_out']} ran through a world war. In the United States {k['ran_out_usa']} of {k['n_usa']} ran out.")
    bb = f["by_band"]
    s.append(f"The verdicts above use marks rated within 5 points of today's rating. With the band at 3, 5 and 10 points: "
             + "; ".join(f"{x} years {', '.join(bb[b][x] for b in bb)}" for x in f["by_length"]) + ".")
    lt = f["learned_today"]
    e = lt["ended_by"]
    s.append(f"For the United States forecast for {lt['start']} on the {MIX}/{100 - MIX}, {H} year plan, the learned model trained on {lt['trained_on']} finished "
             f"retirements from the other {lt['other_countries']} countries. Of the {e['n']} {H} year retirements in the raw file that had ended by "
             f"{e['year']}, {e['through_war']} ran through a world war.")
    return s


def write_into(path, lines):
    """Replace what sits between the two marker lines. Says so if the file or the markers are missing."""
    if not os.path.exists(path):
        print(f"facts: {os.path.relpath(path, ROOT)} is missing, sentences not written there", file=sys.stderr)
        return
    text = open(path).read()
    if START not in text or END not in text:
        print(f"facts: no marker lines in {os.path.relpath(path, ROOT)}, sentences not written there", file=sys.stderr)
        return
    block = START + "\n" + "\n".join(f"- {x}" for x in lines) + "\n" + END
    new = re.sub(re.escape(START) + ".*?" + re.escape(END), lambda _: block, text, flags=re.S)
    if new != text:
        with open(path, "w") as fh:
            fh.write(new)


if __name__ == "__main__":
    f = facts()
    for doc in ("README.md", os.path.join("docs", "SUBMISSION.md")):
        write_into(os.path.join(ROOT, doc), f["sentences"])
    print(json.dumps(f))
