"""core: the report card is honest. Run: .venv/bin/python checks/core.py   (after make build)

Passes only when the built files hold, for every plan shape:
- a sixth method "fix": the standard method's rating passed through an isotonic map from "what it said" to
  "what happened". For a forecast in country C and start year s the map is fitted on other countries only and on
  retirements that had ended by the start of that decade (cutoff = 1880 + 10 * ((s - 1880) // 10)), all spending
  rates pooled. This check fits the same map again from the plan file and compares.
- one test set: report n equals the finished retirements that all six methods scored
- "calendar_periods" next to the per-country count
- intervals from countries and from eras, with the wider one shown: vs_base[m] = {lo, hi, verdict,
  country: {lo, hi}, era: {lo, hi}}
- meta.code_sha256 = sha256 of ninety/*.py in name order, so stale results cannot pass
"""
import glob
import hashlib
import os

import numpy as np

import lib

fail = lib.failer("core")
SIX = ["mc", "bb", "hist", "ml", "base", "fix"]


def brier(rows, m, w, wi):
    return float(np.mean([(r["f"][m][wi] / 100 - lib.lasted(r, w)) ** 2 for r in rows]))


def diffs(rows, m, ref, w, wi):
    return [(r["f"][m][wi] / 100 - lib.lasted(r, w)) ** 2 - (r["f"][ref][wi] / 100 - lib.lasted(r, w)) ** 2 for r in rows]


def fix_again(rows, H, wg, sample):
    """Fit the correction a second time for the sampled forecasts. Returns absolute differences in points."""
    from sklearn.isotonic import IsotonicRegression
    fin = [r for r in rows if r["a"] and "mc" in r["f"]]
    cache, out = {}, []
    for r in sample:
        cutoff = 1880 + 10 * ((r["s"] - 1880) // 10)
        key = (r["c"], cutoff)
        if key not in cache:
            tr = [t for t in fin if t["c"] != r["c"] and t["s"] + H <= cutoff]
            if not tr:
                fail("no corrected rating where no other country had a finished retirement yet", f"one for {r['c']} {r['s']}")
            x = np.array([t["f"]["mc"] for t in tr], float).ravel()
            y = np.array([[lib.lasted(t, w) for w in wg] for t in tr], float).ravel()
            cache[key] = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(x, y)
        pred = cache[key].predict(np.array(r["f"]["mc"], float)) * 100
        out += list(np.abs(pred - np.array(r["f"]["fix"], float)))
    return np.array(out)


def main():
    meta, report = lib.load("meta.json"), lib.load("report.json")
    wg = meta["wgrid"]
    wi = wg.index(4.0)
    seen = []
    for key in ("60_30", "40_10"):
        H = int(key.split("_")[1])
        rows = lib.load(f"plan_{key}.json")["rows"]
        fin = [r for r in rows if r["a"]]
        have = [r for r in rows if "fix" in r["f"]]
        if not have:
            fail(f"plan_{key}.json rows to carry a corrected rating f.fix beside f.mc, scored like the other methods",
                 f"0 of {len(rows)} rows with f.fix; methods in meta.json: {meta['methods']}")
        rep = report[key]
        test = lib.common(rows, SIX)
        if not test or rep["n"] != len(test):
            fail(f"report n for {key} to be the {len(test)} finished retirements all six methods scored", rep["n"])
        cal = lib.calendar_periods([r["s"] for r in test], H)
        if rep.get("calendar_periods") != cal or rep.get("non_overlapping") != lib.country_periods(test, H):
            fail(f"{key}: calendar_periods {cal} and non_overlapping {lib.country_periods(test, H)} (counted within each country)",
                 f"calendar_periods {rep.get('calendar_periods')}, non_overlapping {rep.get('non_overlapping')}")
        for m in SIX:
            mine, theirs = brier(test, m, 4.0, wi), rep["brier"][m][wi]
            if abs(mine - theirs) > 0.004:
                fail(f"{key} Brier score for {m} at 4% near my recount {mine:.4f}", theirs)
        for m in ("mc", "fix"):
            v = rep["vs_base"][m]
            if "country" not in v or "era" not in v:
                fail(f"{key} vs_base.{m} to hold both a country interval and an era interval", sorted(v))
            c, e, wide = lib.both(test, diffs(test, m, "base", 4.0, wi), H)
            for name, got, want in (("country", (v["country"]["lo"][wi], v["country"]["hi"][wi]), c),
                                    ("era", (v["era"]["lo"][wi], v["era"]["hi"][wi]), e)):
                tol = max(0.01, 0.3 * (want[1] - want[0]))
                if abs(got[0] - want[0]) > tol or abs(got[1] - want[1]) > tol:
                    fail(f"{key} {m} against base rate, {name} interval near [{want[0]:.4f}, {want[1]:.4f}]", got)
            lo, hi = v["lo"][wi], v["hi"][wi]
            if abs(lo - min(v["country"]["lo"][wi], v["era"]["lo"][wi])) > 2e-4 or abs(hi - max(v["country"]["hi"][wi], v["era"]["hi"][wi])) > 2e-4:
                fail(f"{key} {m}: the shown interval to be the wider of the two", (lo, hi))
            want = "better" if hi < 0 else "worse" if lo > 0 else "cannot tell"
            if v["verdict"][wi] != want:
                fail(f"{key} {m} verdict '{want}' from the wider interval [{lo}, {hi}]", v["verdict"][wi])
        d = fix_again(rows, H, wg, have[::23])
        if np.median(d) > 2 or np.percentile(d, 90) > 6:
            fail(f"{key}: f.fix to match a map fitted only on other countries and finished retirements (median gap 2 points or less)",
                 f"median gap {np.median(d):.1f}, 90th percentile {np.percentile(d, 90):.1f} over {len(d)} ratings")
        seen.append(f"{key}: n={len(test)}, {cal} calendar periods, Brier mc {rep['brier']['mc'][wi]:.3f} fix {rep['brier']['fix'][wi]:.3f} "
                    f"base {rep['brier']['base'][wi]:.3f}, fix against base: {rep['vs_base']['fix']['verdict'][wi]}")
    h = hashlib.sha256()
    for p in sorted(glob.glob(os.path.join(lib.ROOT, "ninety", "*.py"))):
        h.update(open(p, "rb").read())
    if meta.get("code_sha256") != h.hexdigest():
        fail("meta.code_sha256 to match the code in ninety/ (run make build)", meta.get("code_sha256"))
    print("PASS core: " + " | ".join(seen))


if __name__ == "__main__":
    main()
