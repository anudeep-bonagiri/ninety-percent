import json
import os
import sys

import numpy as np
import pytest

from ninety import ai, build, core, data, methods as M

sys.path.insert(0, os.path.join(data.ROOT, "scripts"))
import ai_test  # noqa: E402


def test_split_is_fixed_and_no_country_is_on_both_sides():
    df = data.load()
    dev, held = ai.split(data.usable_countries(df))
    assert dev == ["BEL", "DNK", "FIN", "FRA", "JPN", "NLD", "SWE", "USA"]
    assert held == ["AUS", "CHE", "DEU", "ESP", "GBR", "ITA", "NOR", "PRT"]


def rows_like_the_real_ones(seed=1, n=300):
    rng = np.random.default_rng(seed)
    isos = np.array(["AAA", "BBB", "CCC", "DDD"])[rng.integers(0, 4, n)]
    return [(str(i), int(s), float(x), 0.05, float(z)) for i, s, x, z in
            zip(isos, rng.integers(1880, 1990, n), rng.normal(size=n), rng.normal(-0.5, 1.5, n))]


def test_miss_never_learns_from_its_own_country_a_test_country_or_an_unfinished_plan():
    H, start, teachers = 20, 1950, ("AAA", "BBB", "CCC")
    a = rows_like_the_real_ones()
    hidden = lambda r: r[0] in ("AAA", "DDD") or r[1] + H > start
    b = [(r[0], r[1], 3.0, 9.0, 50.0) if hidden(r) else r for r in a]
    ma, na = ai.miss_for(a, teachers, "AAA", start, H, 0.7)
    mb, nb = ai.miss_for(b, teachers, "AAA", start, H, 0.7)
    assert ma == mb and na == nb == sum(not hidden(r) for r in a) > 0
    assert ai.miss_for(b, teachers, "BBB", start, H, 0.7)[0] != ma


def test_with_nothing_to_learn_from_it_stays_at_the_standard_method():
    mid, spread, nu = ai.learn([], [], 10)(0.0)
    assert mid == 0 and spread == pytest.approx(np.sqrt(1 + 1 / ai.PRIOR_MEAN)) and nu == ai.PRIOR_SPREAD


def test_it_learns_a_method_that_is_too_hopeful_and_too_sure():
    rng = np.random.default_rng(3)
    x = rng.normal(size=20000)
    mid, spread, _ = ai.learn(x, -0.5 + 0.4 * x + rng.normal(0, 1.5, 20000), 10)(1.0)
    assert mid == pytest.approx(-0.1, abs=0.05) and spread == pytest.approx(1.5, abs=0.05)
    futures = np.sort(rng.lognormal(np.log(0.05), 0.3, 2000))
    miss = ai.learn(x, -0.5 + rng.normal(0, 1.5, 20000), 10)(0.0)
    corrected = ai.rate_at(futures, miss, 0.9)
    assert corrected < np.quantile(futures, 0.1)
    # the odds and the rate are two views of one curve
    assert ai.odds_at(futures, miss, [corrected])[0] == pytest.approx(0.9, abs=0.01)
    assert np.all(np.diff(ai.odds_at(futures, miss, M.WGRID)) <= 0)


def test_it_reads_the_same_simulated_futures_as_the_page_and_none_from_later_years():
    g = data.load().query("iso == 'GBR'").set_index("year")
    f = ai.futures(g, "GBR", 1965)[(0.6, 30)]
    later = g.copy()
    later.loc[1965:, ["rs", "rb"]] = -0.5
    assert np.array_equal(f, ai.futures(later, "GBR", 1965)[(0.6, 30)])
    row = next(r for r in json.load(open(os.path.join(build.OUT, "plan_60_30.json")))["rows"] if r["c"] == "GBR" and r["s"] == 1965)
    assert build.pct((f[:, None] >= M.WGRID[None, :]).mean(axis=0)) == row["f"]["mc"]
    assert core.non_overlapping(range(1960, 2012), 10) == 6


def test_the_kept_result_follows_the_pass_mark_and_the_page_shows_it():
    kept = json.load(open(ai_test.OUT))
    v = ai_test.verdict({int(H): o for H, o in kept["by_length"].items()})
    assert v["passed"] is kept["summary"]["passed"] is False
    assert v["marks"] == kept["summary"]["marks"] and list(v["marks"].values()) == [True, False, False]
    page = json.load(open(os.path.join(build.OUT, "ai.json")))["test"]
    assert page == json.loads(json.dumps(build.ai_scores()))
    # a limit that was too high costs nine times one that was too low by the same step
    assert ai_test.loss(0.05, 0.04) == pytest.approx(9 * ai_test.loss(0.04, 0.05))
