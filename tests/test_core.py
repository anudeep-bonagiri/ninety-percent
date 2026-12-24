import json
import os

import numpy as np
import pytest

from ninety import build, core, data, methods as M


def test_sustainable_matches_year_by_year():
    rng = np.random.default_rng(0)
    for _ in range(200):
        r = rng.normal(0.04, 0.18, size=30)
        sus = core.sustainable(r)
        for w in (0.02, 0.04, 0.07):
            assert core.years_funded(sus, w) == core.simulate_plan(r, w)
            assert core.survived(sus, w, 30) == (core.simulate_plan(r, w) == 30)


def test_known_case():
    # No growth: a pot of 1 pays 0.25 four times and no more.
    sus = core.sustainable(np.zeros(5))
    assert core.years_funded(sus, 0.25) == 4
    assert not core.survived(sus, 0.25, 5)
    assert core.survived(sus, 0.2, 5)


def test_non_overlapping():
    assert core.non_overlapping([1900, 1901, 1929, 1930, 1960], 30) == 3
    assert core.non_overlapping([], 30) == 0


def test_blocks_do_not_cross_missing_years():
    years = [1900, 1901, 1902, 1903, 1904, 1906, 1907, 1908, 1909, 1910, 1911]
    starts = M.block_starts(years)
    assert list(starts) == [0, 5, 6]


def test_odds_fall_as_spending_rises_and_seed_repeats():
    rng = np.random.default_rng(1)
    rs, rb = rng.normal(0.06, 0.2, 60), rng.normal(0.02, 0.08, 60)
    a, _ = M.monte_carlo(rs, rb, np.random.default_rng(5))
    b, _ = M.monte_carlo(rs, rb, np.random.default_rng(5))
    for key in a:
        assert np.all(np.diff(a[key]) <= 1e-12)
        assert np.array_equal(a[key], b[key])
    assert a[(0.6, 10)][0] >= a[(0.6, 30)][0]


@pytest.fixture(scope="module")
def usa():
    return data.load().query("iso == 'USA'").set_index("year")


def test_real_return_formula(usa):
    y = 1975
    infl = usa.cpi[y] / usa.cpi[y - 1] - 1
    assert usa.rs[y] == pytest.approx((1 + usa.eq_tr[y]) / (1 + infl) - 1)


def test_simulations_never_see_the_future(usa):
    """Change every return from 1950 on. Forecasts made up to 1950 must not move."""
    early = usa.loc[:1960]
    changed = early.copy()
    changed.loc[1950:, ["rs", "rb"]] = -0.5
    _, a = build.simulate_country("USA", early)
    _, b = build.simulate_country("USA", changed)
    for s in range(1930, 1951):
        for key in a[s]["mc"]:
            assert np.array_equal(a[s]["mc"][key], b[s]["mc"][key])
            assert np.array_equal(a[s]["bb"][key], b[s]["bb"][key])
    assert not np.array_equal(a[1955]["mc"][(0.6, 30)], b[1955]["mc"][(0.6, 30)])


def test_learned_model_never_sees_its_own_country_or_unfinished_plans():
    rng = np.random.default_rng(2)
    n, H, cutoff = 600, 20, 1950
    isos = np.array(["AAA", "BBB", "CCC"])[rng.integers(0, 3, n)]
    starts = rng.integers(1880, 1990, n)
    X = rng.normal(size=(n, 3))
    sus = np.abs(rng.normal(0.05, 0.02, n))
    hidden = (isos == "AAA") | (starts + H > cutoff)
    sus2 = sus.copy()
    sus2[hidden] = 9.0
    X2 = X.copy()
    X2[hidden] = 99.0
    m1 = build.learned_job(0.6, H, "AAA", cutoff, (isos, starts, X, sus))[4]
    m2 = build.learned_job(0.6, H, "AAA", cutoff, (isos, starts, X2, sus2))[4]
    f = np.array([0.03, 0.04, 0.02])
    assert np.array_equal(M.predict_learned(m1, f), M.predict_learned(m2, f))
    assert np.all(np.diff(M.predict_learned(m1, f)) <= 1e-12)


PLAN = os.path.join(build.OUT, "plan_60_30.json")


@pytest.mark.skipif(not os.path.exists(PLAN), reason="run make build first")
def test_built_outcomes_match_a_recount_from_the_raw_file():
    """Second way: replay each plan year by year from the raw file and compare with the built JSON."""
    df = data.load()
    rows = json.load(open(PLAN))["rows"]
    checked = 0
    for row in rows[::37]:
        if row["a"] is None:
            continue
        g = df[df.iso == row["c"]].set_index("year").loc[row["s"]:row["s"] + 29]
        r = 0.6 * g.rs.values + 0.4 * g.rb.values
        for w in (3.0, 4.0, 5.0):
            paid = core.simulate_plan(r, w / 100)
            built = sum(1 for x in row["a"] if x >= w - 1e-9)
            assert abs(paid - built) <= (1 if any(abs(x - w) < 0.001 for x in row["a"]) else 0)
        checked += 1
    assert checked > 20
