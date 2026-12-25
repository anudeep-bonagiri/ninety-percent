"""The retirement arithmetic. Everything else builds on these few functions.

A plan: start with 1.0, take out a fixed real amount w at the start of each year,
keep the rest in a stock and bond mix rebalanced once a year, for H years.

For one path of yearly portfolio returns, sustainable[k-1] is the largest w that
pays k full withdrawals. So a plan with spending w lasts H years exactly when
w <= sustainable[H-1]. One array answers every spending rate and every horizon.
"""
import numpy as np


def sustainable(returns):
    """returns: array (..., H) of yearly real portfolio returns. Gives array (..., H)."""
    r = np.asarray(returns, dtype=float)
    growth = np.clip(1.0 + r, 1e-6, None)
    cum = np.cumprod(growth, axis=-1)
    ones = np.ones(r.shape[:-1] + (1,))
    before = np.concatenate([ones, cum[..., :-1]], axis=-1)  # wealth factor before each withdrawal
    return 1.0 / np.cumsum(1.0 / before, axis=-1)


def years_funded(sus, w):
    """How many full yearly withdrawals of size w were paid."""
    return int(np.sum(np.asarray(sus) >= w - 1e-12))


def survived(sus, w, horizon):
    return bool(sus[horizon - 1] >= w - 1e-12)


def simulate_plan(returns, w):
    """Slow year by year version. Used by the tests to check sustainable()."""
    bal, paid = 1.0, 0
    for r in returns:
        if bal < w - 1e-12:
            break
        bal = (bal - w) * (1.0 + r)
        paid += 1
    return paid


def mix_returns(rs, rb, stock_share):
    return stock_share * np.asarray(rs) + (1.0 - stock_share) * np.asarray(rb)


def non_overlapping(starts, horizon):
    """Greedy count of periods that share no year: take the earliest start, skip the next horizon years, repeat.

    Give it one country's starts for the count within a country, or every start for separate calendar periods.
    """
    count, next_free = 0, None
    for s in sorted(starts):
        if next_free is None or s >= next_free:
            count += 1
            next_free = s + horizon
    return count
