"""Shared recounts for the checks. They read the built files and the raw xlsx and count again, a second way.

The counting rules every part must follow (also in docs/DECISIONS.md, 2026-12-25):
- Test set: finished retirements that every method in meta.json scored. Cards, grid, table and facts all use it.
- Calendar periods: sort all starts in all countries together, take one, skip the next H years, repeat.
- Era of a start year s for a length of H years: (s - 1870) // H.
- Interval: resample whole countries, then whole eras, 2.5 to 97.5 percent each. Show the wider one.
- Fewer than 3 countries: "too few to say" and no interval.
"""
import json
import os
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "site", "public", "data")


def failer(part):
    def fail(expected, saw):
        print(f"FAIL {part}: expected {expected}; saw {saw}")
        sys.exit(1)
    return fail


def load(name):
    with open(os.path.join(D, name)) as fh:
        return json.load(fh)


def common(rows, methods):
    return [r for r in rows if r["a"] and all(m in r["f"] for m in methods)]


def calendar_periods(starts, H):
    n, free = 0, None
    for s in sorted(starts):
        if free is None or s >= free:
            n, free = n + 1, s + H
    return n


def country_periods(rows, H):
    by = {}
    for r in rows:
        by.setdefault(r["c"], []).append(r["s"])
    return sum(calendar_periods(v, H) for v in by.values())


def boot(keys, vals, seed=7, n=2000):
    """2.5 and 97.5 percentiles of sum(vals) / count when whole groups are resampled."""
    ks = sorted(set(keys))
    idx = {k: i for i, k in enumerate(ks)}
    s, c = np.zeros(len(ks)), np.zeros(len(ks))
    for k, v in zip(keys, vals):
        s[idx[k]] += v
        c[idx[k]] += 1
    d = np.random.default_rng(seed).integers(0, len(ks), size=(n, len(ks)))
    st = s[d].sum(axis=1) / c[d].sum(axis=1)
    return float(np.percentile(st, 2.5)), float(np.percentile(st, 97.5))


def both(rows, vals, H):
    """(country interval, era interval, wider interval)."""
    c = boot([r["c"] for r in rows], vals)
    e = boot([(r["s"] - 1870) // H for r in rows], vals)
    return c, e, (min(c[0], e[0]), max(c[1], e[1]))


def lasted(r, w):
    return r["a"][-1] >= w - 1e-9


def gap(rows, method, wg):
    """Average distance, in points, between what a method said and what happened. Five bins, all spending rates."""
    said = np.array([r["f"][method] for r in rows], float).ravel()
    hit = np.array([[lasted(r, w) for w in wg] for r in rows], float).ravel()
    total = 0.0
    for a, b in ((0, 20), (20, 40), (40, 60), (60, 80), (80, 100.01)):
        m = (said >= a) & (said < b)
        if m.any():
            total += m.sum() * abs(said[m].mean() - 100 * hit[m].mean())
    return total / len(said)
