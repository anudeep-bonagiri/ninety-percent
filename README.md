# Ninety Percent

For savers and students using retirement calculators: see how often a "90% chance" really came true.

This is a teaching tool. It is not advice and it cannot say whether any plan will work.

## What runs today

Pick an example plan: yearly spending, a stock and bond mix, and a length of 10, 15, 20 or 30 years.
The page gives the odds four ways:

1. **Standard random draws.** Independent yearly draws from one two-asset normal fitted to the country's past log returns.
2. **Block bootstrap.** Real past years replayed in runs of five.
3. **Plain history.** The share of the country's own finished retirements that paid for the plan.
4. **Learned model.** Gradient boosting with isotonic recalibration (scikit-learn). Inputs: spending rate, dividend yield, bond yield, five year inflation. It trains only on other countries and only on retirements that had ended before the forecast year. It is refit every ten years.

Every forecast for a start year uses only data from before that year.
Next to each number is the method's report card: what it said in the past against what then happened.
Below is a grid of every real retirement the chosen method rated within 5 points of today's number, colored by whether the money lasted.
One line gives the hit rate, a 95% interval from resampling whole countries, and how many of those periods share no years.
A table gives each method's Brier score against a plain base rate and says "cannot tell" when the interval includes zero.

## Run it

Needs Python 3.13, Node 24 and make. No API key. No network if `data/JSTdatasetR6.xlsx` is present. If it is missing, the build downloads it from the official link.

```
make all                      # venv, rebuild every number (about 4 minutes on 14 cores), run the tests
make site                     # install and build the static site
cd site && npm run dev        # open the page locally
```

Other commands:

```
make spike                        # count usable years and non-overlapping periods per country
make test                         # 9 Python tests, 5 JavaScript tests
node scripts/findings.mjs         # verdict tally and hit rates near 90%
.venv/bin/python scripts/recount.py   # second count of one headline number from the raw file
```

## What the data holds

From `make spike`, run 2026-12-23:

- The file covers 18 countries, 1870 to 2020. Canada and Ireland have no stock or bond returns in it. 16 countries are used.
- Missing years inside the series: Belgium 1914 to 1919, Switzerland 1915, Germany 1944 to 1948, Denmark 1915, Spain 1937 to 1940, Japan 1946 to 1947. Six countries only start around 1900.
- Periods that share no years, all 16 countries together: 67 at 30 years, 103 at 20 years, 216 at 10 years.

## Results so far

From `make build` and `node scripts/findings.mjs`, run 2026-12-23. Test set: every start year that all methods could score. For 30 year plans that is 1006 retirements starting 1920 to 1991, of which 42 share no years.

- No method beats the base rate with any consistency. Over 3 mixes and 25 spending rates, the standard method was never better than the base rate at any length. It was worse in 42 of 300 cases and "cannot tell" in the rest.
- The learned model was worse than the base rate in all 75 cases at 10 years and 60 of 75 at 15 years. It was better in 14 of 75 at 20 years and 3 of 75 at 30 years.
- 60/40 mix, 30 years, 4% spending: retirements the standard method rated 85% to 95% lasted 81% of the time (95% interval 51% to 92%, 222 retirements, 19 that share no years).
- Same plan at 5% spending: 18% (interval 5% to 28%, 120 retirements, 11 that share no years). Almost all of those started between 1891 and 1917, before two world wars.

## Limits and risks

- The 16 countries are survivors. Markets that closed for good are not in the file.
- A retirement that crosses a missing year is left out. That hides some of the worst periods.
- Overlapping periods are not independent. The count of periods that share no years is the honest sample size, and it is small.
- Intervals resample 16 countries. With so few, the intervals are rough too.
- Each plan holds its own country's stocks and bonds in local currency, rebalanced yearly, with spending fixed after inflation. No taxes, fees, pensions or spending changes.
- Records end in 2020.
- The hit rate line and the calibration dots are computed in the browser from the built files. The Brier table is computed in Python.
- What to verify before relying on any calculator: which return assumptions it uses, and how its percentages held up in the past.

## Attribution

Data: Jordà-Schularick-Taylor Macrohistory Database, Release 6, https://www.macrohistory.net/database/, CC BY-NC-SA 4.0. See `data/LICENSE.md` for the citations. The files in `site/public/data/` are derived from it and carry the same license.

Libraries: pandas, NumPy, scikit-learn, joblib, openpyxl, pytest, React, Vite.

The code license is not chosen yet.
