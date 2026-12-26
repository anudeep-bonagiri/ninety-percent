# Ninety Percent

For savers and students using retirement calculators: see how often a "90% chance" really came true.

Why it matters: in a 2016 Corporate Insight study, more than ten public calculators gave one saver monthly incomes from $3,772 to $6,013 ([InvestmentNews](https://investmentnews.com/retirement-planning/retirement-calculators-show-dramatically-different-results/68105)).

Open it: https://anudeepb.tech/hackathon/ai-in-finance (no sign-in, works on a phone)

This is a teaching tool. It is not advice and it cannot say whether any plan will work.

![The page prints one mark for every past start year and country the standard method rated about the same. Blue ones ran out of money](docs/media/tape.gif)

The page opens on a 30 year plan: 60/40 stocks and bonds, 4.5% spending. The standard method said 88%, and it happened 74%. Those 104 marks are only 3 separate 30 year stretches, so the page says it cannot tell if 88% was wrong. For 15 years at the same 4.5% spending the method said 100% and 90% lasted. Its ratings allowed for about 10 of 1,039 to run out, and 99 did. Every number and range is under Results.

Each mark is one example plan replayed on the real returns that followed one start year in one country. No person is behind a mark. The method tested is the standard random-draw method, fitted to each country's own past returns. No commercial calculator was tested.

## What runs today

Pick an example plan: yearly spending, a stock and bond mix, and a length of 10, 15, 20 or 30 years.
One button moves spending until the standard method reads about 90%. The first screen then says what it said and what happened, over a grid of every past start year and country where the method rated the plan within 5 points of that number. Each square is colored by whether the money lasted. When the tape is out, the same button offers the same plan for 15 years.

The plan is rated six ways. The first four have a card on the page. All six are in the score table.

1. **Standard random draws.** Independent yearly draws from one two-asset normal fitted to the country's past log returns. This is the method being tested.
2. **Block bootstrap.** Real past years replayed in runs of five.
3. **Plain history.** The share of the country's own finished retirements that paid for the plan.
4. **Learned model.** Gradient boosting with isotonic recalibration (scikit-learn). Inputs: spending rate, dividend yield, bond yield, five year inflation. It trains only on other countries and only on retirements that had ended before the forecast year. It is refit every ten years.
5. **Pooled base rate.** For each start year, the share of all retirements, in every country, that had already finished and paid for the plan. It changes as more retirements finish. This is the reference every method is scored against.
6. **Corrected standard method.** The standard method's rating passed through an isotonic map from what it said to what happened. The map is fitted only on other countries and only on retirements that had ended by the start of the decade.

Every forecast for a start year uses only data from before that year.

Where to read each part:

| What | Tool | File |
|---|---|---|
| Real returns after inflation, from the raw file | pandas | [ninety/data.py](ninety/data.py) |
| Standard random draws and the block bootstrap | NumPy | [ninety/methods.py](ninety/methods.py) |
| Learned model: gradient boosting, then isotonic recalibration | scikit-learn | [ninety/methods.py](ninety/methods.py) |
| Corrected standard method and the Brier table | scikit-learn, NumPy | [ninety/build.py](ninety/build.py) |
| The tape, its range and the verdict | JavaScript in the browser | [site/src/stats.js](site/src/stats.js) |
| Tests that no method sees the future, and that the learned parts never see their own country | pytest | [tests/test_core.py](tests/test_core.py) |

How the page counts:

- Test set: finished retirements that all six methods scored. The cards, the grid, the table and the numbers below all use it.
- Periods are counted two ways. Separate calendar periods: put all starts in all countries together, take one, skip the next years of the plan, repeat. Periods counted within each country: the same count done country by country and added up. Countries share the same years, so the second count overstates the sample.
- Interval: 95%, from resampling whole countries and then whole eras. The wider of the two is shown. With fewer than 3 countries the page says "too few to say" and shows no interval.
- Verdict: "too hopeful" when the whole interval is below the average rating, "too gloomy" when it is above, "cannot tell" otherwise.

## Run it

Needs Python 3.12 or newer, Node 22 or newer and make. It was run on Python 3.12, 3.13 and 3.14 and Node 22 on macOS. If your `python3` is older, name a newer one: `make quick PYTHON=python3.13`. No API key. The only network use is pip installing the pinned packages in `requirements.txt`. If `data/JSTdatasetR6.xlsx` is missing, the build downloads it from the official link.

```
make quick
```

`make quick` takes about a minute. It does four things and stops:

1. Installs the pinned Python packages into `.venv` in this folder.
2. Rebuilds one plan shape (60/40 mix, 30 years, all six methods, 16 countries) from `data/JSTdatasetR6.xlsx` into `.quick/plan_60_30.json` and compares it with the committed `site/public/data/plan_60_30.json`. It prints "Equal to the committed file" or stops with an error and the rows that differ.
3. Recomputes the score table for that shape (Brier scores and their intervals) and compares it with the committed `site/public/data/report.json`. It prints "Score table equal to the committed file" or stops with an error.
4. Runs the tests.

To check another shape: `.venv/bin/python scripts/quick.py 80 20` (mix 40, 60 or 80; length 10, 15, 20 or 30).

To rebuild everything and open the page:

```
make all                      # rebuild all 12 plan shapes and the score table (about 4 minutes on 14 cores), run the tests
make site                     # install and build the static site
npm --prefix site run dev     # open the page locally; this one keeps running until you stop it
```

Other commands:

```
make spike                        # count usable years and non-overlapping periods per country
make test                         # 12 Python tests, 9 JavaScript tests
sh scripts/facts.sh               # write every claimed number to docs/facts.json and into the Results list below
node scripts/findings.mjs         # verdict tally per length and hit rates near 90% for other plans
.venv/bin/python scripts/recount.py   # second count of the 30 year and 15 year numbers, by country, replayed from the raw file
node scripts/lengths.mjs          # what the page says at each length, and the verdicts with the band at 3, 5 and 10 points, counted with the page's own code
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
- Brier score for the same plan (0 is perfect, lower is better): standard method 0.217, corrected standard method 0.366, block bootstrap 0.207, plain history 0.239, learned model 0.276, pooled base rate 0.212. Against the base rate, on the wider interval: standard method cannot tell, corrected worse, block bootstrap cannot tell, plain history cannot tell, learned model worse.
- Before and after: across all 25 spending rates on the test set, the standard method's ratings sat 9.0 points from what happened on average. After the correction learned from earlier retirements in other countries, they sat 28.2 points away. The correction made it worse.
- The 4% plan with a 60/40 mix, every 30 year retirement in the raw file: it lasted in 116 of 120 United States retirements (97%) and in 991 of 1468 (68%) in the other 15 countries.
- Over all 300 cases (3 mixes, 4 lengths, 25 spending rates), the standard method beat the pooled base rate in 0, was worse in 43, and the data cannot tell in 257.
- Over all 300 cases (3 mixes, 4 lengths, 25 spending rates), the learned model beat the pooled base rate in 3, was worse in 103, and the data cannot tell in 194.
- Over all 300 cases (3 mixes, 4 lengths, 25 spending rates), the corrected standard method beat the pooled base rate in 10, was worse in 157, and the data cannot tell in 133.
- The plan the page opens on (60/40 mix, 4.5% spending, rated today for the United States), at 10 years: the standard method said 100%. It rated 1478 test set retirements within 5 points of that, 99.5% on average, and the money lasted in 1436, 97% (range 95% to 99%, 16 countries, 11 separate calendar periods). Verdict: too hopeful.
- The plan the page opens on (60/40 mix, 4.5% spending, rated today for the United States), at 15 years: the standard method said 100%. It rated 1039 test set retirements within 5 points of that, 99.1% on average, and the money lasted in 940, 90% (range 81% to 96%, 16 countries, 7 separate calendar periods). Verdict: too hopeful.
- The plan the page opens on (60/40 mix, 4.5% spending, rated today for the United States), at 20 years: the standard method said 98%. It rated 447 test set retirements within 5 points of that, 96.3% on average, and the money lasted in 423, 95% (range 88% to 98%, 13 countries, 5 separate calendar periods). Verdict: cannot tell.
- The plan the page opens on (60/40 mix, 4.5% spending, rated today for the United States), at 30 years: the standard method said 88%. It rated 104 test set retirements within 5 points of that, 86.5% on average, and the money lasted in 77, 74% (range 53% to 100%, 3 countries, 3 separate calendar periods). Verdict: cannot tell.
- Of those 1039 retirements at 15 years, 99 ran out. The ratings allowed for about 10. 73 of the 99 ran through a world war. Among the 709 that did not, 26 ran out where the ratings allowed for about 7, and the range for the share that lasted, 91% to 100%, holds their average rating. All 99 came from 9 of the 16 countries. In the United States 0 of 97 ran out.
- Of those 1478 retirements at 10 years, 42 ran out. The ratings allowed for about 7. 20 of the 42 ran through a world war. In the United States 0 of 102 ran out.
- The verdicts above use marks rated within 5 points of today's rating. With the band at 3, 5 and 10 points: 10 years too hopeful, too hopeful, too hopeful; 15 years too hopeful, too hopeful, too hopeful; 20 years cannot tell, cannot tell, cannot tell; 30 years cannot tell, cannot tell, cannot tell.
- For the United States forecast for 2021 on the 60/40, 30 year plan, the learned model trained on 1453 finished retirements from the other 15 countries. Of the 657 30 year retirements in the raw file that had ended by 1960, 530 ran through a world war.
<!-- facts:end -->

What these say, in plain words:

- At 10 and 15 years the standard method was too hopeful. It said 100%, and more plans ran out than its ratings allowed for. At 15 years most of those ran through a world war (73 of 99). At 10 years 20 of 42 did. None were in the United States at either length.
- Moving the band from 5 points to 3 or 10 does not change any of the four verdicts for this plan. The five year block and the era cut are fixed in the build, and I did not test other values.
- At 30 years the data cannot show that a "90%" from the standard method was wrong. It also cannot show it was right. Three separate calendar periods is a very small sample.
- No method beat the pooled base rate with any consistency. For each start year the base rate is the share of all retirements, in every country, that had already finished and paid for the plan. It knows nothing about the country or about market conditions.
- The learned model lost to that base rate far more often than it won (3 better, 103 worse of 300). It can only learn from retirements that had ended, and of the 30 year ones that had ended by 1960, 530 of 657 ran through a world war. I think that is the reason, but I did not test it on its own. Read the model as a tested idea that did not work.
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
- No commercial calculator was tested. Real ones use their own return forecasts, so their numbers can differ from this method's.
- A "retirement" here is an example plan replayed on real returns. It is not a person or a household.
- The hit rate line and the calibration dots are computed in the browser from the built files. The Brier table is computed in Python. `scripts/facts.py` repeats the browser's count in Python and gets the same numbers.
- What to verify before relying on any calculator: which return assumptions it uses, and how its percentages held up in the past.

## Attribution

Data: Jordà-Schularick-Taylor Macrohistory Database, Release 6, https://www.macrohistory.net/database/, CC BY-NC-SA 4.0. See `data/LICENSE.md` for the citations. The files in `site/public/data/` are derived from it and carry the same license.

Libraries: pandas, NumPy, scikit-learn, joblib, threadpoolctl, openpyxl, pytest, React, Vite.

Font: Familjen Grotesk, SIL Open Font License, via Fontsource.

Sources for the two outside claims: the calculator study is reported by [InvestmentNews](https://investmentnews.com/retirement-planning/retirement-calculators-show-dramatically-different-results/68105) (June 24, 2016). "The most commonly used approach to forecasting in financial planning" is from [Kitces.com](https://www.kitces.com/blog/monte-carlo-models-simulation-forecast-error-brier-score-retirement-planning/).

The code is under the MIT license, see [LICENSE](LICENSE). The data file and the results built from it are not: they stay under CC BY-NC-SA 4.0.
