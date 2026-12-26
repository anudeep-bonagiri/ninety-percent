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


def fake_tables(change_from=None):
    """Three made-up countries, 1880 to 1960. With change_from, every return from that year on is replaced."""
    import pandas as pd
    rng = np.random.default_rng(6)
    out = {}
    for iso in ("AAA", "BBB", "CCC"):
        years = np.arange(1880, 1961)
        g = pd.DataFrame({"rs": rng.normal(0.05, 0.18, len(years)), "rb": rng.normal(0.02, 0.08, len(years)),
                          "eq_dp": 0.04, "ltrate": 4.0, "cpi": 1.02 ** np.arange(len(years)), "ok": True}, index=years)
        if change_from:
            g.loc[change_from:, ["rs", "rb"]] = -0.5
        out[iso] = g
    return out


def no_simulation(iso, g):
    return iso, {}


def no_model(mix, H, held_out, cutoff, win):
    return (mix, H, held_out, cutoff, None, 0)


def test_plain_history_and_base_rate_never_see_the_future(monkeypatch):
    """Change every return from 1930 on. Plain history and the base rate for starts up to 1930 must not move."""
    monkeypatch.setattr(build, "simulate_country", no_simulation)  # the two simulations and the learned model
    monkeypatch.setattr(build, "learned_job", no_model)           # have their own tests above
    a, b = fake_tables(), fake_tables(change_from=1930)
    fa, _ = build.build_forecasts(a, build.realised(a))
    fb, _ = build.build_forecasts(b, build.realised(b))
    for key in fa:
        early = [k for k in fa[key] if k[1] <= 1930]
        assert any("hist" in fa[key][k] for k in early) and any("base" in fa[key][k] for k in early)
        for k in early:
            for m in ("hist", "base"):
                assert (m in fa[key][k]) == (m in fb[key][k])
                if m in fa[key][k]:
                    assert np.array_equal(fa[key][k][m], fb[key][k][m])
        late = [k for k in fa[key] if k[1] >= 1945]
        assert any(not np.array_equal(fa[key][k]["hist"], fb[key][k]["hist"]) for k in late)
        assert any(not np.array_equal(fa[key][k]["base"], fb[key][k]["base"]) for k in late)


def fake_rows(seed=3):
    rng = np.random.default_rng(seed)
    rows = []
    for c in ("AAA", "BBB", "CCC", "DDD"):
        for s in range(1890, 1990):
            mc = np.sort(rng.integers(0, 101, len(build.WG_PCT)))[::-1]
            done = s + 20 <= 1985
            rows.append({"c": c, "s": s, "a": [float(rng.uniform(2, 8))] if done else None,
                         "f": {"mc": [int(v) for v in mc]}})
    return rows


def test_corrected_method_never_sees_its_own_country_or_unfinished_plans():
    """Change what happened in AAA, and everywhere for plans not yet ended by 1950. AAA's 1950s ratings must not move."""
    a, b = fake_rows(), fake_rows()
    for r in b:
        if r["a"] and (r["c"] == "AAA" or r["s"] + 20 > 1950):
            r["a"] = [0.0]
    build.add_corrected(a, 20)
    build.add_corrected(b, 20)
    fa = {(r["c"], r["s"]): r["f"].get("fix") for r in a}
    fb = {(r["c"], r["s"]): r["f"].get("fix") for r in b}
    for s in range(1950, 1960):
        assert fa[("AAA", s)] is not None and fa[("AAA", s)] == fb[("AAA", s)]
    assert fa[("AAA", 1975)] != fb[("AAA", 1975)]
    # nothing had ended anywhere before 1910, so there is nothing to correct with
    assert all(fa[("AAA", s)] is None for s in range(1890, 1910))
    # the map keeps the order: more spending never raises the corrected rating
    assert all(np.all(np.diff(v) <= 0) for v in fa.values() if v)


def test_report_keeps_the_wider_interval_and_counts_calendar_periods():
    rng = np.random.default_rng(4)
    rows = fake_rows()
    build.add_corrected(rows, 20)
    for r in rows:
        for m in ("bb", "hist", "ml", "base"):
            r["f"][m] = [int(v) for v in np.sort(rng.integers(0, 101, len(build.WG_PCT)))[::-1]]
    rep = build.brier_table(rows, 20, np.random.default_rng(0))
    test = [r for r in rows if r["a"] and "fix" in r["f"]]
    assert rep["n"] == len(test)
    assert rep["calendar_periods"] == core.non_overlapping([r["s"] for r in test], 20) == 3
    assert rep["non_overlapping"] == 4 * 3
    v = rep["vs_base"]["fix"]
    for i in range(len(build.WG_PCT)):
        assert v["lo"][i] == min(v["country"]["lo"][i], v["era"]["lo"][i])
        assert v["hi"][i] == max(v["country"]["hi"][i], v["era"]["hi"][i])
        want = "better" if v["hi"][i] < 0 else "worse" if v["lo"][i] > 0 else "cannot tell"
        assert v["verdict"][i] == want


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
