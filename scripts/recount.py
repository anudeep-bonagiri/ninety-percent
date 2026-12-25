"""Second count of the near 90% number on the test set, straight from the raw file and the built forecasts.
Run: .venv/bin/python scripts/recount.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ninety import build, core, data

df = data.load()
rows = json.load(open(os.path.join(build.OUT, "plan_60_30.json")))["rows"]
meta = json.load(open(os.path.join(build.OUT, "meta.json")))
for w in (4.0, 5.0):
    wi = meta["wgrid"].index(w)
    n = hit = 0
    by = {}
    for row in rows:
        p = row["f"].get("mc")
        if row["a"] is None or any(m not in row["f"] for m in meta["methods"]) or abs(p[wi] - 90) > 5:
            continue
        g = df[df.iso == row["c"]].set_index("year").loc[row["s"]:row["s"] + 29]
        ok = core.simulate_plan(0.6 * g.rs.values + 0.4 * g.rb.values, w / 100) == 30
        n += 1; hit += ok
        by.setdefault(row["c"], []).append((row["s"], ok))
    print(f"60/40, 30 years, {w}% spending: standard method said 85 to 95 for {n} test set retirements, money lasted in {hit} ({hit / n:.0%})")
    for c, v in sorted(by.items()):
        print(f"  {c}: starts {min(s for s, _ in v)} to {max(s for s, _ in v)}, {sum(o for _, o in v)} of {len(v)} lasted")
