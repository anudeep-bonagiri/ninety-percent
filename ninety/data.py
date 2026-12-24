"""Load the Jorda-Schularick-Taylor Macrohistory Database (R6) and turn it into real returns."""
import hashlib
import os
import sys
import urllib.request

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XLSX = os.path.join(ROOT, "data", "JSTdatasetR6.xlsx")
URL = "https://www.macrohistory.net/app/download/9834512569/JSTdatasetR6.xlsx"
SHA256 = "c1bb91fe56ea50d4f27af5c0fc897d481e89ae38ce41eaecab62134c9354981d"
NEEDED = ["year", "iso", "country", "cpi", "eq_tr", "bond_tr", "eq_dp", "ltrate"]


def ensure_file(path=XLSX):
    """Use the committed copy. If it is missing, download it from the official link."""
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        print(f"data file missing, downloading from {URL}", file=sys.stderr)
        req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as r, open(path, "wb") as f:
            f.write(r.read())
    with open(path, "rb") as f:
        digest = hashlib.sha256(f.read()).hexdigest()
    if digest != SHA256:
        print(f"warning: {path} does not match the checksum of the R6 file this was built on", file=sys.stderr)
    return path


def load_raw(path=None):
    df = pd.read_excel(ensure_file(path or XLSX), sheet_name=0)
    missing = [c for c in NEEDED if c not in df.columns]
    if missing:
        raise SystemExit(f"columns missing from the xlsx: {missing}")
    return df[NEEDED].sort_values(["iso", "year"]).reset_index(drop=True)


def add_real_returns(df):
    """Real (after inflation) stock and bond total returns in local currency.

    eq_tr and bond_tr are nominal total returns over the calendar year.
    Inflation for year t is cpi[t] / cpi[t-1] - 1.
    """
    df = df.copy()
    infl = df.groupby("iso")["cpi"].pct_change()
    df["infl"] = infl
    for src, dst in (("eq_tr", "rs"), ("bond_tr", "rb")):
        real = (1.0 + df[src]) / (1.0 + infl) - 1.0
        df[dst] = real.clip(lower=-0.9999)
    df["ok"] = df[["rs", "rb"]].notna().all(axis=1)
    return df


def load():
    return add_real_returns(load_raw())


def usable_countries(df, min_years=40):
    n = df.groupby("iso")["ok"].sum()
    return sorted(n[n >= min_years].index)
