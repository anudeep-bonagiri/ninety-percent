# Proof it runs live

Newest last. Each entry is a real run of the sponsor's tech in this project.
- `hack prove -- <command>` runs the command with .env.local loaded and records what it printed.
- `hack prove --saw "what you saw"` records a run only a person can do: a camera on your face, a phone, a device.

## 2026-12-23 22:22 PASS command: `make spike`
Commit: no commit yet
Exit 0 in 1 s
```
.venv/bin/python spike/spike.py
file: data/JSTdatasetR6.xlsx  rows: 2718  years: 1870 to 2020  countries in file: 18
columns used: eq_tr (stock total return), bond_tr (bond total return), cpi, eq_dp, ltrate
plan: 4% spending, 60% stocks, yearly rebalance, real local returns
iso  years_all_three  first  last  gap_years_inside  windows30  nonoverlap30  nonoverlap20  nonoverlap10  failed30
AUS  121  1900  2020  0 []  92  4  6  12  11
BEL  145  1870  2020  6 [1914, 1915, 1916, 1917, 1918, 1919]  86  4  7  14  26
CAN  0  no stock or bond return series in the file
CHE  120  1900  2020  1 [1915]  76  3  5  11  6
DEU  146  1870  2020  5 [1944, 1945, 1946, 1947, 1948]  87  4  6  14  21
DNK  147  1873  2020  1 [1915]  89  4  7  14  0
ESP  117  1900  2020  4 [1937, 1938, 1939, 1940]  59  3  5  11  31
FIN  125  1896  2020  0 []  96  4  6  12  37
FRA  151  1870  2020  0 []  121  5  7  15  79
GBR  150  1871  2020  0 []  121  5  7  15  29
IRL  0  no stock or bond return series in the file
ITA  151  1870  2020  0 []  121  5  7  15  66
JPN  133  1886  2020  2 [1946, 1947]  75  4  6  13  5
NLD  121  1900  2020  0 []  92  4  6  12  26
NOR  140  1881  2020  0 []  111  4  7  14  61
PRT  150  1871  2020  0 []  121  5  7  15  57
SWE  150  1871  2020  0 []  121  5  7  15  22
USA  149  1872  2020  0 []  120  4  7  14  4
countries with usable returns: 16 of 18
non-overlapping windows in total: 30y=67  20y=103  10y=216  (30y average per usable country: 4.19)
seconds to first real value: 1.0
PASS: enough non-overlapping windows to build a report card
```
