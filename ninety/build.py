"""Rebuild every number on the site from the one data file.  python -m ninety.build"""
import json
import os
import zlib

import numpy as np
from joblib import Parallel, delayed

from . import core, data, methods as M

OUT = os.path.join(data.ROOT, "site", "public", "data")
METHODS = ("mc", "bb", "hist", "ml", "base")
N_BOOT = 2000
CUTOFF_STEP = 10


def seed_for(iso, year, tag):
    return zlib.crc32(f"{iso}-{year}-{tag}".encode())


def country_tables(df):
    out = {}
    for iso in data.usable_countries(df):
        g = df[df.iso == iso].set_index("year")
        out[iso] = g
    return out


def realised(tables):
    """For every country, start year and mix: the sustainable rates over the years that followed."""
    res = {}
    for iso, g in tables.items():
        last = int(g.index.max())
        for s in g.index:
            n = 0
            while n < M.MAXH and s + n <= last and bool(g.ok.get(s + n, False)):
                n += 1
            if n == 0:
                continue
            for mix in M.MIXES:
                r = core.mix_returns(g.rs.loc[s:s + n - 1].values, g.rb.loc[s:s + n - 1].values, mix)
                res[(iso, int(s), mix)] = core.sustainable(r)
    return res


def features(g, s):
    """What the learned model may look at for a plan starting in year s. All from before s."""
    dp = g.eq_dp.get(s - 1, np.nan)
    lt = g.ltrate.get(s - 1, np.nan)
    c1, c0 = g.cpi.get(s - 1, np.nan), g.cpi.get(s - 6, np.nan)
    infl = (c1 / c0) ** 0.2 - 1 if c0 and c0 > 0 else np.nan
    return np.array([dp, lt / 100.0, infl], dtype=float)


def simulate_country(iso, g):
    """Standard method and block bootstrap for every start year in one country."""
    out = {}
    last = int(g.index.max())
    okyears = np.array(g.index[g.ok])
    for s in range(int(okyears.min()) + M.MIN_YEARS, last + 2):
        past = okyears[okyears < s]
        if len(past) < M.MIN_YEARS:
            continue
        rs, rb = g.rs.loc[past].values, g.rb.loc[past].values
        mc, mc_used = M.monte_carlo(rs, rb, np.random.default_rng(seed_for(iso, s, "mc")))
        bb, bb_used = M.block_bootstrap(past, rs, rb, np.random.default_rng(seed_for(iso, s, "bb")))
        out[s] = {"mc": mc, "bb": bb, "mc_used": mc_used, "bb_used": bb_used}
    return iso, out


def learned_job(mix, H, held_out, cutoff, win):
    """Train on other countries, on plans that ended before the cutoff. Score the held-out country."""
    isos, starts, X, sus = win
    train = (isos != held_out) & (starts + H <= cutoff)
    if train.sum() < M.MIN_TRAIN_WINDOWS:
        return (mix, H, held_out, cutoff, None, 0)
    return (mix, H, held_out, cutoff, M.fit_learned(X[train], sus[train], starts[train]), int(train.sum()))


def build_forecasts(tables, real):
    """f[(mix, H)][(iso, s)] = {method: odds over WGRID}"""
    f = {(mix, H): {} for mix in M.MIXES for H in M.HORIZONS}
    used = {}
    sims = Parallel(n_jobs=-1)(delayed(simulate_country)(iso, g) for iso, g in tables.items())
    for iso, out in sims:
        for s, d in out.items():
            used[(iso, s)] = {"mc": d["mc_used"], "bb": d["bb_used"]}
            for key in f:
                row = f[key].setdefault((iso, s), {})
                row["mc"] = d["mc"][key]
                if d["bb"] is not None:
                    row["bb"] = d["bb"][key]

    last = max(int(g.index.max()) for g in tables.values())
    jobs = []
    for (mix, H) in f:
        # finished windows: full H years of realised returns
        fin = [(iso, s, real[(iso, s, mix)][H - 1]) for (iso, s, m) in real
               if m == mix and len(real[(iso, s, m)]) >= H]
        fin.sort()
        isos = np.array([x[0] for x in fin])
        starts = np.array([x[1] for x in fin])
        sus = np.array([x[2] for x in fin])
        X = np.array([features(tables[i], s) for i, s in zip(isos, starts)])
        win = (isos, starts, X, sus)
        for iso, g in tables.items():
            for s in range(int(g.index.min()) + 1, last + 2):
                # plain history: this country's own finished windows
                own = (isos == iso) & (starts + H <= s)
                pool = starts + H <= s
                row = {}
                if own.sum() >= M.MIN_OWN_WINDOWS:
                    row["hist"] = M.share_surviving(sus[own])
                    used.setdefault((iso, s), {})[f"hist_{mix}_{H}"] = int(own.sum())
                if pool.sum() >= M.MIN_POOL_WINDOWS:
                    row["base"] = M.share_surviving(sus[pool])
                if row:
                    f[(mix, H)].setdefault((iso, s), {}).update(row)
            for cutoff in range(1880, last + 2, CUTOFF_STEP):
                jobs.append((mix, H, iso, cutoff, win))
    fitted = Parallel(n_jobs=-1)(delayed(learned_job)(*j) for j in jobs)
    for mix, H, iso, cutoff, model, n_train in fitted:
        if model is None:
            continue
        g = tables[iso]
        for s in range(cutoff, min(cutoff + CUTOFF_STEP, last + 2)):
            if s - 1 not in g.index:
                continue
            feats = features(g, s)
            if np.isnan(feats).all():
                continue
            f[(mix, H)].setdefault((iso, s), {})["ml"] = M.predict_learned(model, feats)
            u = used.setdefault((iso, s), {})
            u["ml_feats"] = [None if np.isnan(x) else round(float(x), 4) for x in feats]
            u[f"ml_train_{mix}_{H}"] = n_train
    return f, used


def brier_table(rows, H, rng):
    """Brier score per method and spending rate on the starts every method scored.

    rows: list of (iso, s, sus_H, {method: odds}). Intervals resample whole countries.
    """
    full = [r for r in rows if r[2] is not None and all(m in r[3] for m in METHODS)]
    if not full:
        return None
    isos = sorted({r[0] for r in full})
    y = np.array([(r[2] >= M.WGRID - 1e-12) for r in full], dtype=float)          # (n, W)
    cid = np.array([isos.index(r[0]) for r in full])
    onehot = np.zeros((len(isos), len(full)))
    onehot[cid, np.arange(len(full))] = 1.0
    counts = onehot.sum(axis=1)
    sq = {m: onehot @ (np.array([r[3][m] for r in full]) - y) ** 2 for m in METHODS}  # (C, W) sums
    draw = rng.integers(0, len(isos), size=(N_BOOT, len(isos)))
    weight = np.zeros((N_BOOT, len(isos)))
    np.add.at(weight, (np.arange(N_BOOT)[:, None], draw), 1.0)
    n_boot = weight @ counts
    out = {"n": len(full), "countries": len(isos),
           "non_overlapping": int(sum(core.non_overlapping([r[1] for r in full if r[0] == i], H) for i in isos)),
           "first_start": int(min(r[1] for r in full)), "last_start": int(max(r[1] for r in full)),
           "happened": np.round(y.mean(axis=0), 4).tolist(), "brier": {}, "vs_base": {}, "vs_mc": {}}
    boot = {m: (weight @ sq[m]) / n_boot[:, None] for m in METHODS}
    for m in METHODS:
        out["brier"][m] = np.round(sq[m].sum(axis=0) / len(full), 4).tolist()
        for ref, name in (("base", "vs_base"), ("mc", "vs_mc")):
            if m == ref:
                continue
            diff = boot[m] - boot[ref]
            lo, hi = np.percentile(diff, [2.5, 97.5], axis=0)
            verdict = np.where(hi < 0, "better", np.where(lo > 0, "worse", "cannot tell"))
            out[name][m] = {"lo": np.round(lo, 4).tolist(), "hi": np.round(hi, 4).tolist(),
                            "verdict": verdict.tolist()}
    return out


def pct(a):
    return [int(round(float(x) * 100)) for x in a]


def write(name, obj):
    with open(os.path.join(OUT, name), "w") as fh:
        json.dump(obj, fh, separators=(",", ":"), sort_keys=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    df = data.load()
    tables = country_tables(df)
    real = realised(tables)
    f, used = build_forecasts(tables, real)
    last = int(df.year.max())
    rng = np.random.default_rng(1870)
    report = {}
    for (mix, H), by_start in sorted(f.items()):
        rows, table_rows = [], []
        for (iso, s) in sorted(by_start):
            fc = by_start[(iso, s)]
            sus = real.get((iso, s, mix))
            done = sus is not None and len(sus) >= H
            if not done and s != last + 1:
                continue  # still running, nothing to check yet. Only the newest forecast is kept.
            rows.append({"c": iso, "s": s,
                         "a": [round(float(x) * 100, 3) for x in sus[:H]] if done else None,
                         "f": {m: pct(fc[m]) for m in METHODS if m in fc}})
            table_rows.append((iso, s, sus[H - 1] if done else None, fc))
        key = f"{int(mix * 100)}_{H}"
        write(f"plan_{key}.json", {"mix": mix, "horizon": H, "rows": rows})
        report[key] = brier_table(table_rows, H, rng)
    write("report.json", report)

    names = df.drop_duplicates("iso").set_index("iso").country.to_dict()
    countries = {}
    for iso, g in tables.items():
        s = last + 1
        countries[iso] = {"name": names[iso], "years": int(g.ok.sum()),
                          "first": int(g.index[g.ok].min()), "last": int(g.index[g.ok].max()),
                          "gaps": [int(y) for y in range(int(g.index[g.ok].min()), last + 1) if not g.ok.get(y, False)],
                          "now": used.get((iso, s), {})}
    no_returns = sorted(set(df.iso) - set(tables))
    write("meta.json", {
        "wgrid": [round(float(w) * 100, 2) for w in M.WGRID], "mixes": list(M.MIXES),
        "horizons": list(M.HORIZONS), "methods": list(METHODS), "last_year": last,
        "countries": countries, "no_returns": [names[i] for i in no_returns],
        "countries_in_file": int(df.iso.nunique()), "paths": M.N_PATHS, "block": M.BLOCK,
        "n_boot": N_BOOT, "data_sha256": data.SHA256, "source": data.URL})
    k = report["60_20"]
    i4 = list(M.WGRID).index(0.04)
    print(f"countries with usable returns: {len(tables)} of {df.iso.nunique()}, data through {last}")
    for key in sorted(report, key=lambda x: (int(x.split('_')[0]), int(x.split('_')[1]))):
        r = report[key]
        if r is None:
            print(key, "no starts scored by every method"); continue
        line = "  ".join(f"{m}={r['brier'][m][i4]:.3f}" for m in METHODS)
        v = "  ".join(f"{m}:{r['vs_base'][m]['verdict'][i4]}" for m in METHODS if m != "base")
        print(f"mix_horizon {key}: 4% plan, n={r['n']} starts, {r['non_overlapping']} non-overlapping, "
              f"{r['countries']} countries, {r['first_start']}-{r['last_start']}. Brier {line}. vs base rate: {v}")


if __name__ == "__main__":
    main()
