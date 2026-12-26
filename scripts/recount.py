"""Second count of the near 90% number, and of the 15 year number the page shows, on the test set, straight from the raw file and the built forecasts.
Run: .venv/bin/python scripts/recount.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ninety import build, core, data

df = data.load()
meta = json.load(open(os.path.join(build.OUT, "meta.json")))
for H, w, about in ((30, 4.0, 90), (30, 5.0, 90), (15, 4.5, 100)):
    rows = json.load(open(os.path.join(build.OUT, f"plan_60_{H}.json")))["rows"]
    wi = meta["wgrid"].index(w)
    n = hit = 0
    by = {}
    for row in rows:
        p = row["f"].get("mc")
        if row["a"] is None or any(m not in row["f"] for m in meta["methods"]) or abs(p[wi] - about) > 5:
            continue
        g = df[df.iso == row["c"]].set_index("year").loc[row["s"]:row["s"] + H - 1]
        ok = core.simulate_plan(0.6 * g.rs.values + 0.4 * g.rb.values, w / 100) == H
        n += 1; hit += ok
        by.setdefault(row["c"], []).append((row["s"], ok))
    print(f"60/40, {H} years, {w}% spending: standard method said {about - 5} to {min(about + 5, 100)} for {n} test set retirements, money lasted in {hit} ({hit / n:.0%})")
    for c, v in sorted(by.items()):
        print(f"  {c}: starts {min(s for s, _ in v)} to {max(s for s, _ in v)}, {sum(o for _, o in v)} of {len(v)} lasted")
