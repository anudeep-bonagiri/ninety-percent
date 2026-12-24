"""Spike: open the real JST R6 file and count what can be scored. No mock, no sample."""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
t0 = time.time()
from ninety import core, data

raw = data.load_raw()
df = data.add_real_returns(raw)
print(f"file: {os.path.relpath(data.XLSX, data.ROOT)}  rows: {len(raw)}  years: {raw.year.min()} to {raw.year.max()}  countries in file: {raw.iso.nunique()}")
print("columns used: eq_tr (stock total return), bond_tr (bond total return), cpi, eq_dp, ltrate")
W, MIX = 0.04, 0.6
print(f"plan: {W:.0%} spending, {MIX:.0%} stocks, yearly rebalance, real local returns")
print("iso  years_all_three  first  last  gap_years_inside  windows30  nonoverlap30  nonoverlap20  nonoverlap10  failed30")
tot = {10: 0, 20: 0, 30: 0}
usable = 0
for iso, g in df.groupby("iso"):
    g = g.set_index("year")
    have = g.index[g.eq_tr.notna() & g.bond_tr.notna() & g.cpi.notna()]
    if len(have) == 0:
        print(f"{iso}  0  no stock or bond return series in the file")
        continue
    usable += 1
    inside = [y for y in range(have.min(), have.max() + 1) if y not in set(have)]
    ok = g.ok
    res = {}
    for H in (10, 20, 30):
        starts, fails = [], 0
        for s in g.index:
            yrs = range(s, s + H)
            if s + H - 1 <= g.index.max() and all(ok.get(y, False) for y in yrs):
                starts.append(s)
                r = core.mix_returns(g.rs.loc[s:s + H - 1], g.rb.loc[s:s + H - 1], MIX)
                fails += not core.survived(core.sustainable(r), W, H)
        res[H] = (len(starts), core.non_overlapping(starts, H), fails)
        tot[H] += res[H][1]
    print(f"{iso}  {len(have)}  {have.min()}  {have.max()}  {len(inside)} {inside[:8]}  {res[30][0]}  {res[30][1]}  {res[20][1]}  {res[10][1]}  {res[30][2]}")
avg = tot[30] / max(usable, 1)
print(f"countries with usable returns: {usable} of {raw.iso.nunique()}")
print(f"non-overlapping windows in total: 30y={tot[30]}  20y={tot[20]}  10y={tot[10]}  (30y average per usable country: {avg:.2f})")
print(f"seconds to first real value: {time.time() - t0:.1f}")
if usable < 10 or avg < 3:
    print("KILL: too few countries or too few non-overlapping 30 year windows to score one method against another")
    sys.exit(1)
print("PASS: enough non-overlapping windows to build a report card")
