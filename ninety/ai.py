"""The AI's one job: learn how far the standard method misses, and give a 90% that comes true about 90% of the time.

For every finished retirement we know where the real outcome fell inside the standard method's own simulated
futures. That place is written as a z score: 0 means the middle, -1.28 means only 10% of its futures were worse.
If the standard method were right, those scores would have mean 0 and spread 1.

A small Bayesian regression learns the real mean and spread from other countries:

    miss = a + b * x + noise,   x = the stock market's dividend yield at the start, on a log scale

It starts from "the standard method is right" (a = 0, b = 0, spread = 1) and moves only as finished retirements
come in. Retirements of H years overlap, so each one counts for 0.25 / H of a separate case.
The learned miss turns the standard method's futures into corrected odds and a corrected 90% spending rate.

It learns from the 8 development countries only, never from the country it is rating, and only from retirements
that had ended by the start year. The test plan and the pass mark are in docs/AI_TEST.md.
"""
import hashlib

import numpy as np
from scipy.stats import norm, t as student

from . import build, core, methods as M

TEST_FROM = 1960      # the test uses starts from this year on. The model was chosen on records before it.
OVERLAP = 0.25        # weight of one finished H year retirement is OVERLAP / H
PRIOR_MEAN = 4.0      # how many separate cases it takes to move the average miss halfway off zero
PRIOR_SLOPE = 1.0
PRIOR_SPREAD = 4.0    # cases' worth of belief that the spread is 1
YIELD_MID, YIELD_UNIT = 0.045, 0.35
TARGET = 0.90


def split(countries):
    """(development, held out): a fixed shuffle by hash, first half and second half. Nobody picks a country."""
    order = sorted(countries, key=lambda i: hashlib.sha256(("ninety-percent held-out " + i).encode()).hexdigest())
    half = len(order) // 2
    return sorted(order[:half]), sorted(order[half:])


def futures(g, iso, s):
    """The standard method's simulated futures for a start in year s, as sorted sustainable spending rates.

    Same draws as the rating on the page: same past years, same seed.
    """
    ok = np.array(g.index[g.ok])
    past = ok[ok < s]
    if len(past) < M.MIN_YEARS:
        return None
    draws, _ = M.normal_paths(g.rs.loc[past].values, g.rb.loc[past].values,
                              np.random.default_rng(build.seed_for(iso, s, "mc")))
    out = {}
    for mix in M.MIXES:
        sus = core.sustainable(core.mix_returns(draws[..., 0], draws[..., 1], mix))
        for H in M.HORIZONS:
            out[(mix, H)] = np.sort(sus[:, H - 1])
    return out


def z_of(sorted_futures, rate):
    """Where a spending rate falls inside the simulated futures, as a z score."""
    n = len(sorted_futures)
    return norm.ppf((np.searchsorted(sorted_futures, rate, side="left") + 0.5) / (n + 1))


def signal(g, s):
    """What the model looks at: last year's dividend yield, log scale. Missing counts as ordinary."""
    dp = g.eq_dp.get(s - 1, np.nan)
    if not np.isfinite(dp) or dp <= 0:
        return 0.0
    return float(np.clip(np.log(dp / YIELD_MID) / YIELD_UNIT, -3, 3))


def learn(x, z, H):
    """Fit the miss on finished retirements. Returns a function: signal -> (centre, spread, degrees of freedom)."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    X = np.column_stack([np.ones(len(z)), x])
    w = OVERLAP / H
    P = np.diag([PRIOR_MEAN, PRIOR_SLOPE]) + w * X.T @ X
    beta = np.linalg.solve(P, w * X.T @ z)
    nu = PRIOR_SPREAD + w * len(z)
    var = (PRIOR_SPREAD + w * (z @ z) - beta @ P @ beta) / nu

    def miss(x_new):
        v = np.array([1.0, x_new])
        return float(v @ beta), float(np.sqrt(var * (1 + v @ np.linalg.solve(P, v)))), float(nu)
    return miss


def rate_at(sorted_futures, miss, chance):
    """The spending rate the corrected method gives this chance of lasting."""
    mid, spread, nu = miss
    return float(np.quantile(sorted_futures, norm.cdf(mid + spread * student.ppf(1 - chance, nu))))


def odds_at(sorted_futures, miss, rates):
    """The corrected chance of lasting at each spending rate."""
    mid, spread, nu = miss
    return 1 - student.cdf((z_of(sorted_futures, np.asarray(rates) - 1e-12) - mid) / spread, nu)


def finished(tables, real, fut, mix, H):
    """Every finished retirement the standard method rated: country, start, signal, outcome, z."""
    rows = []
    for (iso, s, m), sus in real.items():
        if m != mix or len(sus) < H or (iso, s) not in fut:
            continue
        rows.append((iso, s, signal(tables[iso], s), sus[H - 1], z_of(fut[(iso, s)][(mix, H)], sus[H - 1])))
    return sorted(rows, key=lambda r: (r[1], r[0]))


def miss_for(rows, teachers, iso, s, H, x):
    """The learned miss for a start in year s with signal x, and how many finished retirements taught it.

    It is taught by other countries among the teachers, and only by retirements that had ended by year s.
    """
    seen = [r for r in rows if r[0] in teachers and r[0] != iso and r[1] + H <= s]
    return learn([r[2] for r in seen], [r[4] for r in seen], H)(x), len(seen)


def all_futures(tables):
    """The standard method's futures for every country and start year that has enough past, the newest start included."""
    out = {}
    for iso, g in tables.items():
        for s in range(int(g.index[g.ok].min()) + M.MIN_YEARS, int(g.index.max()) + 2):
            f = futures(g, iso, s)
            if f:
                out[(iso, s)] = f
    return out


def page_file(tables, real, last):
    """What the page shows: each method's 90% spending rate for the newest start, in percent, for every plan and country."""
    teachers, judged = split(sorted(tables))
    fut = all_futures(tables)
    s = last + 1
    now = {}
    for mix in M.MIXES:
        for H in M.HORIZONS:
            rows = finished(tables, real, fut, mix, H)
            pool = [sus[H - 1] for (iso, t, m), sus in real.items() if m == mix and len(sus) >= H and t + H <= s]
            simple = float(np.quantile(pool, 1 - TARGET))
            cell = now[f"{int(mix * 100)}_{H}"] = {"base": round(100 * simple, 2), "base_n": len(pool), "by": {}}
            for iso, g in tables.items():
                if (iso, s) not in fut:
                    continue
                f = fut[(iso, s)][(mix, H)]
                miss, taught = miss_for(rows, teachers, iso, s, H, signal(g, s))
                cell["by"][iso] = {"std": round(100 * float(np.quantile(f, 1 - TARGET)), 2),
                                   "ai": round(100 * rate_at(f, miss, TARGET), 2), "taught": taught}
    return {"learned_from": teachers, "judged_on": judged, "from": TEST_FROM, "now": now}
