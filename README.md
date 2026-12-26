# Ninety Percent

For savers and students using retirement calculators: see how often a "90% chance" really came true.

Open it: https://anudeepb.tech/hackathon/ai-in-finance (no sign-in, works on a phone)

This is a teaching tool. It is not advice and it cannot say whether any plan will work.

## What runs today

Pick an example plan: yearly spending, a stock and bond mix, and a length of 10, 15, 20 or 30 years.
One button moves spending until the standard method reads about 90%. The first screen then says what it said and what happened, over a grid of every real retirement the method rated within 5 points of that number. Each square is colored by whether the money lasted.

The plan is rated six ways. The first four have a card on the page. All six are in the score table.

1. **Standard random draws.** Independent yearly draws from one two-asset normal fitted to the country's past log returns. This is the method being tested.
2. **Block bootstrap.** Real past years replayed in runs of five.
3. **Plain history.** The share of the country's own finished retirements that paid for the plan.
4. **Learned model.** Gradient boosting with isotonic recalibration (scikit-learn). Inputs: spending rate, dividend yield, bond yield, five year inflation. It trains only on other countries and only on retirements that had ended before the forecast year. It is refit every ten years.
5. **Constant base rate.** The share of all finished retirements on record, in every country, that paid for the plan. This is the reference every method is scored against.
6. **Corrected standard method.** The standard method's rating passed through an isotonic map from what it said to what happened. The map is fitted only on other countries and only on retirements that had ended by the start of the decade.

Every forecast for a start year uses only data from before that year.

How the page counts:

- Test set: finished retirements that all six methods scored. The cards, the grid, the table and the numbers below all use it.
- Periods are counted two ways. Separate calendar periods: put all starts in all countries together, take one, skip the next years of the plan, repeat. Periods counted within each country: the same count done country by country and added up. Countries share the same years, so the second count overstates the sample.
- Interval: 95%, from resampling whole countries and then whole eras. The wider of the two is shown. With fewer than 3 countries the page says "too few to say" and shows no interval.
- Verdict: "too hopeful" when the whole interval is below the average rating, "too gloomy" when it is above, "cannot tell" otherwise.

## Run it

Needs Python 3.12 or newer, Node 24 and make. It was run on Python 3.12, 3.13 and 3.14 on macOS. If your `python3` is older, name a newer one: `make quick PYTHON=python3.13`. No API key. The only network use is pip installing the pinned packages in `requirements.txt`. If `data/JSTdatasetR6.xlsx` is missing, the build downloads it from the official link.

```
make quick
```

`make quick` takes about a minute. It does three things and stops:

1. Installs the pinned Python packages into `.venv` in this folder.
2. Rebuilds one plan shape (60/40 mix, 30 years, all six methods, 16 countries) from `data/JSTdatasetR6.xlsx` into `.quick/plan_60_30.json` and compares it with the committed `site/public/data/plan_60_30.json`. It prints "Equal to the committed file" or stops with an error and the rows that differ.
3. Runs the tests.

To check another shape: `.venv/bin/python scripts/quick.py 80 20` (mix 40, 60 or 80; length 10, 15, 20 or 30).

To rebuild everything and open the page:

```
make all                      # rebuild all 12 plan shapes and the score table (about 4 minutes on 14 cores), run the tests
make site                     # install and build the static site
cd site && npm run dev        # open the page locally; this one keeps running until you stop it
```

Other commands:

```
make spike                        # count usable years and non-overlapping periods per country
make test                         # 11 Python tests, 9 JavaScript tests
sh scripts/facts.sh               # write every claimed number to docs/facts.json and into the Results list below
node scripts/findings.mjs         # verdict tally per length and hit rates near 90% for other plans
.venv/bin/python scripts/recount.py   # second count of the near 90% number, by country, replayed from the raw file
```

## What the data holds

From `make spike`, run 2026-12-23:

- The file covers 18 countries, 1870 to 2020. Canada and Ireland have no stock or bond returns in it. 16 countries are used.
- Missing years inside the series: Belgium 1914 to 1919, Switzerland 1915, Germany 1944 to 1948, Denmark 1915, Spain 1937 to 1940, Japan 1946 to 1947. Six countries only start around 1900.
- Periods counted within each country and added up over the 16 countries: 67 at 30 years, 103 at 20 years, 216 at 10 years. Countries share the same years, so the number of separate calendar periods is far smaller.

## Results

Every line in this list is written by `sh scripts/facts.sh`, which counts from `data/JSTdatasetR6.xlsx` and the built files in `site/public/data/`. Do not edit the list by hand. Run the command again after `make build`.

<!-- facts:start -->
- Test set for the 60/40 mix, 30 years: 916 finished retirements starting 1930 to 1991 in 16 countries, each scored by all six methods. That is 3 separate calendar periods. It is 42 periods when counted within each country, but countries share the same years.
- At 4% spending the standard method rated 157 of those retirements between 85% and 95%, 90.7% on average. The money lasted in 132 of them, 84.1% (interval 46.6% to 100.0%, the wider of the country and era intervals; 8 countries, 3 separate calendar periods). Verdict: cannot tell, the interval holds the average rating, so the data cannot say the method was wrong.
- Brier score for the same plan (0 is perfect, lower is better): standard method 0.217, corrected standard method 0.366, block bootstrap 0.207, plain history 0.239, learned model 0.276, constant base rate 0.212. Against the base rate, on the wider interval: standard method cannot tell, corrected worse, block bootstrap cannot tell, plain history cannot tell, learned model worse.
- Before and after: across all 25 spending rates on the test set, the standard method's ratings sat 9.0 points from what happened on average. After the correction learned from earlier retirements in other countries, they sat 28.2 points away. The correction made it worse.
- The 4% plan with a 60/40 mix, every 30 year retirement in the raw file: it lasted in 116 of 120 United States retirements (97%) and in 991 of 1468 (68%) in the other 15 countries.
- Over all 300 cases (3 mixes, 4 lengths, 25 spending rates), the standard method beat the constant base rate in 0, was worse in 43, and the data cannot tell in 257.
- Over all 300 cases (3 mixes, 4 lengths, 25 spending rates), the learned model beat the constant base rate in 3, was worse in 103, and the data cannot tell in 194.
- Over all 300 cases (3 mixes, 4 lengths, 25 spending rates), the corrected standard method beat the constant base rate in 10, was worse in 157, and the data cannot tell in 133.
<!-- facts:end -->

What these say, in plain words:

- The data cannot show that a "90%" from the standard method was wrong. It also cannot show it was right. Three separate calendar periods is a very small sample.
- No method beat the constant base rate with any consistency. The base rate knows nothing about the country or the year.
- I built a correction for the standard method and it made the ratings worse. The correction could only learn from retirements that had ended, and until 1960 those mostly ran through two world wars. I report it as a failed fix, not an improvement.
- The United States is the usual source for the "4% rule". The other countries in the same file did much worse on the same plan.

## Limits and risks

- The 16 countries are survivors. Markets that closed for good are not in the file.
- A retirement that crosses a missing year is left out. That hides some of the worst periods.
- Overlapping periods are not independent, and countries share the same wars and crashes. The count of separate calendar periods is the honest sample size, and it is small.
- Intervals resample at most 16 countries or a handful of eras. With so few, the intervals are rough too.
- The corrected method and the learned model are both worse than the base rate for the 30 year, 4% plan. Neither should be read as a better forecast.
- The near 90% line is for one plan shape. Other mixes, lengths and countries give other numbers, and some never read 90% at any spending rate from 2% to 8%.
- Each plan holds its own country's stocks and bonds in local currency, rebalanced yearly, with spending fixed after inflation. No taxes, fees, pensions or spending changes.
- Records end in 2020.
- The hit rate line and the calibration dots are computed in the browser from the built files. The Brier table is computed in Python. `scripts/facts.py` repeats the browser's count in Python and gets the same numbers.
- What to verify before relying on any calculator: which return assumptions it uses, and how its percentages held up in the past.

## Attribution

Data: Jordà-Schularick-Taylor Macrohistory Database, Release 6, https://www.macrohistory.net/database/, CC BY-NC-SA 4.0. See `data/LICENSE.md` for the citations. The files in `site/public/data/` are derived from it and carry the same license.

Libraries: pandas, NumPy, scikit-learn, joblib, openpyxl, pytest, React, Vite.

The code license is not chosen yet.
