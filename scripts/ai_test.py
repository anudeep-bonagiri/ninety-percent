"""Score the AI's 90% spending rate.  The plan and the pass mark are in docs/AI_TEST.md.

.venv/bin/python scripts/ai_test.py --dev     development countries, records cut at 1959: what the model was chosen on
.venv/bin/python scripts/ai_test.py --final   held-out countries, starts from 1960: the test. Writes docs/ai_test.json
.venv/bin/python scripts/ai_test.py --check   the test again, compared with docs/ai_test.json. make quick runs this
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ninety import ai, build, core, data, methods as M

OUT = os.path.join(data.ROOT, "docs", "ai_test.json")
NAMES = {"ai": "AI", "std": "standard method", "base": "pooled base rate", "flat": "AI without the dividend yield"}
CLOSE = 5.0       # points from 90 that still count as "about 90"
MARGIN = 3.0      # points closer to 90 than the standard method
LONG_ENOUGH = 4   # separate stretches of years a length needs before it can decide anything


def loss(limit, actual):
    """Pinball loss at 10%, on log spending. A limit that was too high costs nine times one that was too low."""
    d = np.log(actual) - np.log(limit)
    return np.where(d >= 0, 0.1 * d, -0.9 * d)


def range_loss(lo, hi, actual):
    """Interval score of a 90% range: its width, plus 20 times any miss."""
    lo, hi, y = np.log(lo), np.log(hi), np.log(actual)
    return hi - lo + 20 * np.maximum(lo - y, 0) + 20 * np.maximum(y - hi, 0)


def wider(values, groups):
    """95% interval of the mean when whole groups are redrawn, for each grouping. Returns the wider ends."""
    los, his = [], []
    for g in groups:
        onehot, weight, n = build.group_draws(list(g), np.random.default_rng(7))
        lo, hi = np.percentile(weight @ (onehot @ values) / n, [2.5, 97.5])
        los.append(lo)
        his.append(hi)
    return float(min(los)), float(max(his))


def collect(tables, teachers, judged, first):
    """One row per finished retirement in the judged countries starting from `first`, with every method's 90% rate."""
    real = build.realised(tables)
    fut = ai.all_futures(tables)
    rows = []
    for mix in M.MIXES:
        for H in M.HORIZONS:
            fin = ai.finished(tables, real, fut, mix, H)
            ends = [(s + H, sus[H - 1]) for (iso, s, m), sus in real.items() if m == mix and len(sus) >= H]
            for iso, s, x, actual, z in fin:
                pool = np.array([v for end, v in ends if end <= s])
                if iso not in judged or s < first or len(pool) < M.MIN_POOL_WINDOWS:
                    continue
                f = fut[(iso, s)][(mix, H)]
                miss, taught = ai.miss_for(fin, teachers, iso, s, H, x)
                flat, _ = ai.miss_for([(a, b, 0.0, d, e) for a, b, c, d, e in fin], teachers, iso, s, H, 0.0)
                rows.append({
                    "mix": mix, "H": H, "c": iso, "s": s, "actual": actual, "taught": taught,
                    "limit": {"ai": ai.rate_at(f, miss, .9), "std": float(np.quantile(f, .1)),
                              "base": float(np.quantile(pool, .1)), "flat": ai.rate_at(f, flat, .9)},
                    "range": {"ai": (ai.rate_at(f, miss, .95), ai.rate_at(f, miss, .05)),
                              "std": tuple(float(v) for v in np.quantile(f, [.05, .95])),
                              "base": tuple(float(v) for v in np.quantile(pool, [.05, .95]))},
                    "odds": {"ai": build.pct(ai.odds_at(f, miss, M.WGRID)),
                             "std": build.pct((f[:, None] >= M.WGRID[None, :]).mean(axis=0)),
                             "base": build.pct(M.share_surviving(pool))},
                })
    return rows


def score(rows):
    out = {}
    for H in M.HORIZONS:
        R = [r for r in rows if r["H"] == H]
        keys = sorted({(r["c"], r["s"]) for r in R})
        by = {(r["mix"], r["c"], r["s"]): r for r in R}
        # every start and country counts once: its three mixes are averaged first
        avg = lambda f: np.array([np.mean([f(by[(m, c, s)]) for m in M.MIXES if (m, c, s) in by]) for c, s in keys])
        groups = ([c for c, s in keys], [(s - 1870) // H for c, s in keys])
        o = {"retirements": len(keys), "countries": len(set(groups[0])), "first": min(s for c, s in keys),
             "last": max(s for c, s in keys), "separate_stretches": core.non_overlapping([s for c, s in keys], H)}
        L = {k: avg(lambda r: float(loss(r["limit"][k], r["actual"]))) for k in NAMES}
        for k in NAMES:
            hit = avg(lambda r: 100.0 * (r["actual"] >= r["limit"][k] - 1e-12))
            o[k] = {"lasted": float(hit.mean()), "lasted_95": wider(hit, groups), "loss": float(L[k].mean()),
                    "typical_limit": 100 * float(np.median([r["limit"][k] for r in R]))}
            if k in ("ai", "std", "base"):
                inside = avg(lambda r: 100.0 * (r["range"][k][0] <= r["actual"] <= r["range"][k][1]))
                o[k]["range_held"] = float(inside.mean())
                o[k]["range_held_95"] = wider(inside, groups)
                o[k]["range_loss"] = float(avg(lambda r: float(range_loss(*r["range"][k], r["actual"]))).mean())
            if k != "ai":
                o[k]["ai_loss_minus_this"] = float((L["ai"] - L[k]).mean())
                o[k]["ai_loss_minus_this_95"] = wider(L["ai"] - L[k], groups)
        out[H] = o
    return out


def brier_cases(rows):
    """The page's 300 cases (3 mixes, 4 lengths, 25 spending rates) on these retirements, by the page's own rule."""
    tally = {}
    for name, a, b in (("ai_vs_base", "ai", "base"), ("ai_vs_std", "ai", "std"), ("std_vs_base", "std", "base")):
        t = {"better": 0, "worse": 0, "cannot tell": 0}
        for mix in M.MIXES:
            for H in M.HORIZONS:
                R = [r for r in rows if r["H"] == H and r["mix"] == mix]
                y = np.array([r["actual"] >= M.WGRID - 1e-12 for r in R], float)
                sq = lambda k: (np.array([r["odds"][k] for r in R]) / 100 - y) ** 2
                d = sq(a) - sq(b)
                ends = [build.interval(d, build.group_draws(list(g), np.random.default_rng(7)))
                        for g in ([r["c"] for r in R], [(r["s"] - 1870) // H for r in R])]
                lo, hi = np.min([e[0] for e in ends], axis=0), np.max([e[1] for e in ends], axis=0)
                t["better"] += int((hi < 0).sum())
                t["worse"] += int((lo > 0).sum())
                t["cannot tell"] += int(((lo <= 0) & (hi >= 0)).sum())
        tally[name] = t
    return tally


def verdict(by_len):
    """The pass mark from docs/AI_TEST.md, written before the test was run."""
    mean = lambda k, f: float(np.mean([by_len[H][k][f] for H in M.HORIZONS]))
    ai_hit, std_hit = mean("ai", "lasted"), mean("std", "lasted")
    decide = [H for H in M.HORIZONS if by_len[H]["separate_stretches"] >= LONG_ENOUGH]
    closer = lambda a, b: abs(b - 90) - abs(a - 90)
    marks = {
        "1 about 90%": abs(ai_hit - 90) <= CLOSE,
        "2 closer than the standard method": closer(ai_hit, std_hit) >= MARGIN
            and all(closer(by_len[H]["ai"]["lasted"], by_len[H]["std"]["lasted"]) > 0 for H in decide),
        "3 not just timid": all(mean("ai", "loss") < mean(k, "loss") for k in ("std", "base"))
            and all(by_len[H]["ai"]["loss"] < by_len[H][k]["loss"] for H in decide for k in ("std", "base")),
    }
    sure = {H: by_len[H]["std"]["ai_loss_minus_this_95"][1] < 0 for H in decide}
    return {"ai_lasted": ai_hit, "std_lasted": std_hit, "base_lasted": mean("base", "lasted"),
            "flat_lasted": mean("flat", "lasted"), "ai_loss": mean("ai", "loss"), "std_loss": mean("std", "loss"),
            "base_loss": mean("base", "loss"), "flat_loss": mean("flat", "loss"),
            "ai_range_held": mean("ai", "range_held"), "std_range_held": mean("std", "range_held"),
            "ai_range_loss": mean("ai", "range_loss"), "std_range_loss": mean("std", "range_loss"),
            "lengths_that_decide": decide, "marks": marks, "passed": all(marks.values()), "sure": sure}


def show(by_len, v, cases):
    for H, o in by_len.items():
        print(f"{H} years: {o['retirements']} retirements, {o['countries']} countries, starts {o['first']} to {o['last']}, "
              f"{o['separate_stretches']} separate stretches")
        for k, name in NAMES.items():
            p = o[k]
            print(f"   {name:30s} its 90% lasted {p['lasted']:5.1f}% ({p['lasted_95'][0]:.0f} to {p['lasted_95'][1]:.0f})  loss {p['loss']:.4f}"
                  f"  typical 90% rate {p['typical_limit']:.2f}%"
                  + (f"  AI minus this {p['ai_loss_minus_this']:+.4f} ({p['ai_loss_minus_this_95'][0]:+.4f} to {p['ai_loss_minus_this_95'][1]:+.4f})" if k != "ai" else "")
                  + (f"  90% range held {p['range_held']:.0f}%, score {p['range_loss']:.2f}" if "range_held" in p else ""))
    for k, x in v.items():
        print(f"{k}: {x}")
    print("300 cases:", cases)


def development(df, dev, first=0):
    """The countries the model was chosen on, with every record from 1960 on removed first."""
    df = df[df.iso.isin(dev) & (df.year < ai.TEST_FROM)]
    return collect({iso: g.set_index("year") for iso, g in df.groupby("iso")}, dev, dev, first)


def final(df, dev, held):
    rows = collect(build.country_tables(df), dev, held, ai.TEST_FROM)
    by_len = score(rows)
    return by_len, verdict(by_len), brier_cases(rows)


def main():
    df = data.load()
    dev, held = ai.split(data.usable_countries(df))
    if "--dev" in sys.argv:
        rows = development(df, dev, 1925 if "--late" in sys.argv else 0)
        by_len = score(rows)
        return show(by_len, verdict(by_len), brier_cases(rows))
    if "--final" not in sys.argv and "--check" not in sys.argv:
        raise SystemExit(__doc__)
    by_len, v, cases = final(df, dev, held)
    before = verdict(score(development(df, dev)))
    out = json.loads(json.dumps({
        "learned_from": dev, "judged_on": held, "starts_from": ai.TEST_FROM, "by_length": by_len, "summary": v, "cases_300": cases,
        "before_1960": {k: before[k] for k in ("std_lasted", "ai_lasted", "base_lasted")}}))
    if "--final" in sys.argv:
        print("learned from:", ", ".join(dev), " judged on:", ", ".join(held))
        show(by_len, v, cases)
        with open(OUT, "w") as fh:
            json.dump(out, fh, indent=1)
        print("wrote", os.path.relpath(OUT, data.ROOT))
        return
    with open(OUT) as fh:
        kept = json.load(fh)
    if not same(out, kept):
        raise SystemExit("ai test: the scores differ from docs/ai_test.json")
    print(f"ai test: scored again on {len(held)} countries the AI never learned from. Its 90% lasted {v['ai_lasted']:.0f}%, the standard "
          f"method's {v['std_lasted']:.0f}%, the pooled base rate's {v['base_lasted']:.0f}%. Passed its mark: {'yes' if v['passed'] else 'no'}. "
          "Equal to the committed file.")


def same(a, b):
    """Equal up to the last digits, which can differ between processors."""
    if isinstance(a, dict):
        return isinstance(b, dict) and a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
    if isinstance(a, list):
        return isinstance(b, list) and len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    if isinstance(a, float) and isinstance(b, float):
        return abs(a - b) < 1e-6
    return a == b


if __name__ == "__main__":
    main()
