"""Rebuild one plan shape from the raw file and compare it with the committed numbers.

Run: .venv/bin/python scripts/quick.py [mix_percent years]      default: 60 30

It reads data/JSTdatasetR6.xlsx, runs all six methods for that one shape with the functions in
ninety/ (the same ones `make build` uses), writes .quick/plan_<mix>_<years>.json, and exits 1 if any
row differs from site/public/data/plan_<mix>_<years>.json. It then recomputes the score table for that
shape (Brier scores and their intervals, build.brier_table with the build's seed) and exits 1 if it
differs from site/public/data/report.json. `make build` does the same for all 12 shapes.
"""
import json
import os
import sys
import time

import numpy as np
from joblib import Parallel, delayed
from threadpoolctl import threadpool_limits

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from ninety import build, data, methods as M  # noqa: E402

OUT = os.path.join(data.ROOT, ".quick")


def forecasts(tables, real, mix, H):
    """Same steps as build.build_forecasts, for one shape. {(country, start): {method: odds over the spending grid}}"""
    f = {}
    for iso, out in Parallel(n_jobs=-1)(delayed(build.simulate_country)(iso, g) for iso, g in tables.items()):
        for s, d in out.items():
            row = f.setdefault((iso, s), {})
            row["mc"] = d["mc"][(mix, H)]
            if d["bb"] is not None:
                row["bb"] = d["bb"][(mix, H)]
    last = max(int(g.index.max()) for g in tables.values())
    fin = sorted((iso, s, real[(iso, s, m)][H - 1]) for (iso, s, m) in real if m == mix and len(real[(iso, s, m)]) >= H)
    isos = np.array([x[0] for x in fin])
    starts = np.array([x[1] for x in fin])
    sus = np.array([x[2] for x in fin])
    X = np.array([build.features(tables[i], s) for i, s in zip(isos, starts)])
    win = (isos, starts, X, sus)
    jobs = []
    for iso, g in tables.items():
        for s in range(int(g.index.min()) + 1, last + 2):
            own = (isos == iso) & (starts + H <= s)
            pool = starts + H <= s
            row = {}
            if own.sum() >= M.MIN_OWN_WINDOWS:
                row["hist"] = M.share_surviving(sus[own])
            if pool.sum() >= M.MIN_POOL_WINDOWS:
                row["base"] = M.share_surviving(sus[pool])
            if row:
                f.setdefault((iso, s), {}).update(row)
        jobs += [(mix, H, iso, cutoff, win) for cutoff in range(1880, last + 2, build.CUTOFF_STEP)]
    fitted = Parallel(n_jobs=-1)(delayed(build.learned_job)(*j) for j in jobs)
    with threadpool_limits(limits=1):  # 25 rows per prediction: extra threads only wait on each other
        for _, _, iso, cutoff, model, _ in fitted:
            if model is None:
                continue
            g = tables[iso]
            for s in range(cutoff, min(cutoff + build.CUTOFF_STEP, last + 2)):
                if s - 1 not in g.index:
                    continue
                feats = build.features(g, s)
                if not np.isnan(feats).all():
                    f.setdefault((iso, s), {})["ml"] = M.predict_learned(model, feats)
    return f


def plan_rows(f, real, mix, H, last):
    """Same rows as build.main writes to the plan file."""
    rows = []
    for (iso, s) in sorted(f):
        sus = real.get((iso, s, mix))
        done = sus is not None and len(sus) >= H
        if not done and s != last + 1:
            continue
        rows.append({"c": iso, "s": s,
                     "a": [round(float(x) * 100, 3) for x in sus[:H]] if done else None,
                     "f": {m: build.pct(f[(iso, s)][m]) for m in build.METHODS if m in f[(iso, s)]}})
    build.add_corrected(rows, H)
    return rows


def main(argv):
    pct, H = (int(argv[0]), int(argv[1])) if len(argv) == 2 else (60, 30)
    mix = pct / 100
    if mix not in M.MIXES or H not in M.HORIZONS:
        raise SystemExit(f"quick: pick a mix from {[int(m * 100) for m in M.MIXES]} and a length from {list(M.HORIZONS)}")
    t0 = time.time()
    df = data.load()
    tables = build.country_tables(df)
    real = build.realised(tables)
    rows = plan_rows(forecasts(tables, real, mix, H), real, mix, H, int(df.year.max()))
    name = f"plan_{pct}_{H}.json"
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name), "w") as fh:
        json.dump({"mix": mix, "horizon": H, "rows": rows}, fh, separators=(",", ":"), sort_keys=True)
    new = json.load(open(os.path.join(OUT, name)))
    old = json.load(open(os.path.join(build.OUT, name)))
    secs = time.time() - t0
    if new != old:
        was = {(r["c"], r["s"]): r for r in old["rows"]}
        diff = [(r["c"], r["s"]) for r in new["rows"] if was.get((r["c"], r["s"])) != r]
        print(f"quick: DIFFERENT. .quick/{name} has {len(new['rows'])} rows, the committed file has {len(old['rows'])}, "
              f"{len(diff)} rebuilt rows differ. First: {diff[:5]}")
        return 1
    done = sum(1 for r in rows if r["a"])
    print(f"quick: rebuilt {name} from data/JSTdatasetR6.xlsx in {secs:.0f} s. {len(rows)} rows "
          f"({done} finished retirements in {len(tables)} countries, six methods). Equal to the committed file.")
    key = f"{pct}_{H}"
    table = build.brier_table(new["rows"], H, np.random.default_rng(build.seed_for(key, H, "boot")))
    table = json.loads(json.dumps(table))
    was = json.load(open(os.path.join(build.OUT, "report.json")))[key]
    if table != was:
        diff = [k for k in table if table[k] != was.get(k)] if table and was else ["all"]
        print(f"quick: DIFFERENT. The score table for {key} does not match report.json. Parts that differ: {diff}")
        return 1
    print(f"quick: score table for {key} recomputed from those rows ({table['n']} retirements, Brier scores and intervals "
          f"for six methods at {len(build.WG_PCT)} spending rates). Score table equal to the committed file.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
