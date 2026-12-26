"""Four ways to turn past returns into odds, plus a base-rate reference.

Every forecast for a start year s sees only data from years before s.
Each method returns, for a grid of spending rates, the chance the plan lasts H years.
"""
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.isotonic import IsotonicRegression

from . import core

HORIZONS = (10, 15, 20, 30)
MIXES = (0.4, 0.6, 0.8)
WGRID = np.round(np.arange(2.0, 8.0001, 0.25), 2) / 100.0  # yearly spending, share of the start pot
N_PATHS = 2000
BLOCK = 5
MIN_YEARS = 20        # past years a country needs before the two simulations run
MIN_OWN_WINDOWS = 5   # finished windows a country needs for plain history
MIN_POOL_WINDOWS = 30 # finished windows, all countries, for the base rate
MIN_TRAIN_WINDOWS = 150
MAXH = max(HORIZONS)


def curves_from_paths(rs_paths, rb_paths):
    """Simulated stock and bond paths (N, 30) to odds[mix][H] over WGRID."""
    out = {}
    for mix in MIXES:
        sus = core.sustainable(core.mix_returns(rs_paths, rb_paths, mix))
        for H in HORIZONS:
            out[(mix, H)] = (sus[:, H - 1][:, None] >= WGRID[None, :]).mean(axis=0)
    return out


def normal_paths(rs, rb, rng):
    """Simulated stock and bond returns (N_PATHS, MAXH, 2). Yearly log returns are independent draws from one two-asset normal."""
    logs = np.log1p(np.column_stack([rs, rb]))
    mean, cov = logs.mean(axis=0), np.cov(logs, rowvar=False)
    return np.expm1(rng.multivariate_normal(mean, cov, size=(N_PATHS, MAXH))), (mean, cov)


def monte_carlo(rs, rb, rng):
    """The standard method: the share of simulated futures in which the plan lasts."""
    draws, (mean, cov) = normal_paths(rs, rb, rng)
    sd = np.sqrt(np.diag(cov))
    used = {"years": int(len(rs)), "stock_mean": float(mean[0]), "bond_mean": float(mean[1]),
            "stock_sd": float(sd[0]), "bond_sd": float(sd[1]),
            "corr": float(cov[0, 1] / (sd[0] * sd[1]))}
    return curves_from_paths(draws[..., 0], draws[..., 1]), used


def block_starts(years):
    """Positions where BLOCK years in a row are all present."""
    years = np.asarray(years)
    return np.array([i for i in range(len(years) - BLOCK + 1)
                     if years[i + BLOCK - 1] - years[i] == BLOCK - 1], dtype=int)


def block_bootstrap(years, rs, rb, rng):
    """Resample real past years in runs of BLOCK, so bad years stay together."""
    starts = block_starts(years)
    if len(starts) < MIN_OWN_WINDOWS:
        return None, None
    n_blocks = MAXH // BLOCK
    pick = rng.choice(starts, size=(N_PATHS, n_blocks))
    idx = (pick[:, :, None] + np.arange(BLOCK)[None, None, :]).reshape(N_PATHS, MAXH)
    used = {"years": int(len(years)), "block": BLOCK, "blocks_available": int(len(starts))}
    return curves_from_paths(np.asarray(rs)[idx], np.asarray(rb)[idx]), used


def share_surviving(sus_h):
    """sus_h: sustainable rates of finished windows. Share that paid each spending rate."""
    return (np.asarray(sus_h)[:, None] >= WGRID[None, :] - 1e-12).mean(axis=0)


def fit_learned(X_windows, sus_h, starts):
    """Gradient boosting, then isotonic recalibration on the newest quarter of the training windows.

    X_windows: (n, 3) dividend yield, bond yield, trailing inflation at each start.
    The spending rate is added as a feature and each window is repeated for every rate on the grid.
    """
    order = np.argsort(starts, kind="stable")
    cut = int(len(order) * 0.75)
    fit_i, cal_i = order[:cut], order[cut:]

    def expand(i):
        X = np.column_stack([np.tile(WGRID, len(i)), np.repeat(X_windows[i], len(WGRID), axis=0)])
        y = (np.repeat(sus_h[i], len(WGRID)) >= np.tile(WGRID, len(i)) - 1e-12).astype(int)
        return X, y

    Xf, yf = expand(fit_i)
    Xc, yc = expand(cal_i)
    if yf.min() == yf.max():
        const = float(yf[0])
        return lambda X: np.full(len(X), const)
    gb = HistGradientBoostingClassifier(max_iter=80, max_depth=3, learning_rate=0.1,
                                        monotonic_cst=[-1, 0, 0, 0], early_stopping=False,
                                        random_state=0)
    gb.fit(Xf, yf)
    iso = IsotonicRegression(y_min=0.0, y_max=1.0, out_of_bounds="clip")
    iso.fit(gb.predict_proba(Xc)[:, 1], yc)
    return lambda X: iso.predict(gb.predict_proba(X)[:, 1])


def predict_learned(model, feats):
    """feats: (3,) for one start. Odds over WGRID."""
    X = np.column_stack([WGRID, np.tile(feats, (len(WGRID), 1))])
    return model(X)
