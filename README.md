# Ninety Percent

For savers and students using retirement calculators: see how often a "90% chance" really came true.

Why it matters: in a 2016 Corporate Insight study, more than ten public calculators gave one saver monthly incomes from $3,772 to $6,013 ([InvestmentNews](https://investmentnews.com/retirement-planning/retirement-calculators-show-dramatically-different-results/68105)).

Open it: https://anudeepb.tech/hackathon/ai-in-finance (no sign-in, works on a phone)

An AI is on trial here too. It learned how far the standard method had missed and tried to fix its 90%. The pass mark was written down first, and the test was run once, on 8 countries the AI never learned from. It failed, and a simple count of past retirements did better:

| Whose 90% | How often it came true | Average loss (lower is better) |
|---|---|---|
| Simple count: what 9 in 10 earlier retirements, in every country, could pay | 91% | 0.113 |
| AI correction | 95%, too timid | 0.138 |
| Standard method | 84% | 0.121 |

So when a calculator says 90%, ask what 9 in 10 past retirements in every country could pay. The test holds 6 separate stretches of years at most, so the gaps could still be luck. The plan, the pass mark and the full result: [docs/AI_TEST.md](docs/AI_TEST.md).

This is a teaching tool. It is not advice and it cannot say whether any plan will work.

![The page prints one mark per past start year and country that the standard method rated about the same and all six methods could score. Blue ones ran out of money](docs/media/tape.gif)

The page opens on a 15 year plan: 60/40 stocks and bonds, 4.5% spending. The standard method said 100%, and it happened 90%. Its ratings allowed for about 10 of 1,039 to run out, and 99 did, 73 of them through a world war. For 30 years at the same 4.5% spending the method said 88% and 74% lasted. Those 104 marks are only 3 separate 30 year stretches, so the page says it cannot tell if 88% was wrong. `?years=30` opens on that plan.

The tape keeps only the starts all six methods could score, so most early starts are left out. The page counts every start the standard method rated right beside it. That matters most at 20 years: 95% lasted on the tape, 82% on the fuller count, and the verdict moves from "cannot tell" to "too hopeful". Every number and range is under Results.

Each mark is one example plan replayed on the real returns that followed one start year in one country. No person is behind a mark. The method tested is the standard random-draw method, fitted to each country's own past returns. No commercial calculator was tested.

## What runs today

Pick an example plan: yearly spending, a stock and bond mix, and a length of 10, 15, 20 or 30 years.
One button moves spending until the standard method reads about 90%. The first screen then says what it said and what happened, over a grid of past start years and countries where the method rated the plan within 5 points of that number and all six methods could score it. Each square is colored by whether the money lasted. When the tape is out, the same button offers the same plan for 15 years.

The plan is rated six ways. The first four have a card on the page. All six are in the score table.

1. **Standard random draws.** Independent yearly draws from one two-asset normal fitted to the country's past log returns. This is the method being tested.
2. **Block bootstrap.** Real past years replayed in runs of five.
3. **Plain history.** The share of the country's own finished retirements that paid for the plan.
4. **Learned model.** Gradient boosting with isotonic recalibration (scikit-learn). Inputs: spending rate, dividend yield, bond yield, five year inflation. It trains only on other countries and only on retirements that had ended before the forecast year. It is refit every ten years.
5. **Pooled base rate.** For each start year, the share of all retirements, in every country, that had already finished and paid for the plan. It changes as more retirements finish. This is the reference every method is scored against.
6. **Corrected standard method.** The standard method's rating passed through an isotonic map from what it said to what happened. The map is fitted only on other countries and only on retirements that had ended by the start of the decade.

Every forecast for a start year uses only data from before that year.

The AI on trial is a separate part. It does not rate plans. It moves the standard method's 90% spending rate. It is a Bayesian linear regression with one input, the dividend yield at the start, and it learns from 8 countries, never the one it rates. The page shows its 90% rate for the plan on screen beside the standard method's and the simple count's.

Where to read each part:

| What | Tool | File |
|---|---|---|
| Real returns after inflation, from the raw file | pandas | [ninety/data.py](ninety/data.py) |
| Standard random draws and the block bootstrap | NumPy | [ninety/methods.py](ninety/methods.py) |
| Learned model: gradient boosting, then isotonic recalibration | scikit-learn | [ninety/methods.py](ninety/methods.py) |
| Corrected standard method and the Brier table | scikit-learn, NumPy | [ninety/build.py](ninety/build.py) |
| The AI on trial: how far the standard method misses | NumPy, SciPy | [ninety/ai.py](ninety/ai.py) |
| The AI's test and its pass mark | NumPy | [scripts/ai_test.py](scripts/ai_test.py) |
| The tape, its range and the verdict | JavaScript in the browser | [site/src/stats.js](site/src/stats.js) |
| Tests that no method sees the future, and that the learned parts never see their own country | pytest | [tests/test_core.py](tests/test_core.py), [tests/test_ai.py](tests/test_ai.py) |

How the page counts:

- Test set: finished retirements that all six methods scored. The cards, the grid and the score table use it. The learned model and the correction need finished retirements to train on, so this leaves out most early starts.
- Every start: finished retirements the standard method rated, whether or not the others could. The page prints this count under the tape, and on the first screen when it gives another verdict.
- Periods are counted two ways. Separate calendar periods: put all starts in all countries together, take one, skip the next years of the plan, repeat. Periods counted within each country: the same count done country by country and added up. Countries share the same years, so the second count overstates the sample.
- Interval: 95%, from resampling whole countries and then whole eras. The wider of the two is shown. With fewer than 3 countries the page says "too few to say" and shows no interval.
- Verdict: "too hopeful" when the whole interval is below the average rating, "too gloomy" when it is above, "cannot tell" otherwise. It uses the exact numbers, and the page prints extra decimals when rounding would hide the reason.

## Run it

Needs Python 3.12 or newer, Node 22 or newer and make. It was run on Python 3.12, 3.13 and 3.14 and Node 22 on macOS. If your `python3` is older, name a newer one: `make quick PYTHON=python3.13`. No API key. The only network use is pip installing the pinned packages in `requirements.txt`. If `data/JSTdatasetR6.xlsx` is missing, the build downloads it from the official link.

```
make quick
```

`make quick` takes about a minute. It does five things and stops:

1. Installs the pinned Python packages into `.venv` in this folder.
2. Rebuilds one plan shape (60/40 mix, 30 years, all six methods, 16 countries) from `data/JSTdatasetR6.xlsx` into `.quick/plan_60_30.json` and compares it with the committed `site/public/data/plan_60_30.json`. It prints "Equal to the committed file" or stops with an error and the rows that differ.
3. Recomputes the score table for that shape (Brier scores and their intervals) and compares it with the committed `site/public/data/report.json`. It prints "Score table equal to the committed file" or stops with an error.
4. Scores the AI's test again and compares it with the committed [docs/ai_test.json](docs/ai_test.json).
5. Runs the tests.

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
make test                         # 30 tests: 18 in Python, 12 in JavaScript
.venv/bin/python scripts/ai_test.py --dev   # the data the AI was chosen on: 8 countries, records before 1960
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
- Before and after: across all 25 spending rates on the test set, with the ratings sorted into five groups (0 to 20%, 20 to 40% and so on), the standard method's ratings sat 9.0 points from what happened on average. After the correction learned from earlier retirements in other countries, they sat 28.2 points away. The correction made it worse.
- The 4% plan with a 60/40 mix, every 30 year retirement in the raw file: it lasted in 116 of 120 United States retirements (97%) and in 991 of 1468 (68%) in the other 15 countries.
- Over all 300 cases (3 mixes, 4 lengths, 25 spending rates), the standard method beat the pooled base rate in 0, was worse in 43, and the data cannot tell in 257.
- Over all 300 cases (3 mixes, 4 lengths, 25 spending rates), the learned model beat the pooled base rate in 3, was worse in 103, and the data cannot tell in 194.
- Over all 300 cases (3 mixes, 4 lengths, 25 spending rates), the corrected standard method beat the pooled base rate in 10, was worse in 157, and the data cannot tell in 133.
- The plan the page opens on (60/40 mix, 4.5% spending, rated for a 2021 start in the United States), at 10 years: the standard method said 100%. It rated 1478 test set retirements within 5 points of that, 99.5% on average, and the money lasted in 1436, 97% (range 95% to 99%, 16 countries, 11 separate calendar periods). Verdict: too hopeful.
- The plan the page opens on (60/40 mix, 4.5% spending, rated for a 2021 start in the United States), at 15 years: the standard method said 100%. It rated 1039 test set retirements within 5 points of that, 99.1% on average, and the money lasted in 940, 90% (range 81% to 96%, 16 countries, 7 separate calendar periods). Verdict: too hopeful.
- The plan the page opens on (60/40 mix, 4.5% spending, rated for a 2021 start in the United States), at 20 years: the standard method said 98%. It rated 447 test set retirements within 5 points of that, 96.3% on average, and the money lasted in 423, 95% (range 88% to 98%, 13 countries, 5 separate calendar periods). Verdict: cannot tell.
- The opening plan (60/40 mix, 4.5% spending, rated for a 2021 start in the United States), at 30 years: the standard method said 88%. It rated 104 test set retirements within 5 points of that, 86.5% on average, and the money lasted in 77, 74% (range 53% to 100%, 3 countries, 3 separate calendar periods). Verdict: cannot tell.
- Of those 1039 retirements at 15 years, 99 ran out. The ratings allowed for about 10. 73 of the 99 ran through a world war. Among the 709 that did not, 26 ran out where the ratings allowed for about 7, and the range for the share that lasted, 91% to 100%, holds their average rating. All 99 came from 9 of the 16 countries. In the United States 0 of 97 ran out.
- Of those 1478 retirements at 10 years, 42 ran out. The ratings allowed for about 7. 20 of the 42 ran through a world war. In the United States 0 of 102 ran out.
- Those counts use the test set, the starts all six methods could score. That leaves out most early starts, because the learned model and the correction need finished retirements to train on. Counting every start the standard method rated within 5 points, for the same plan: 10 years, 1608 of 1650 lasted, 97% (range 95% to 99%, 16 countries), too hopeful; 15 years, 1109 of 1211 lasted, 92% (range 85% to 97%, 16 countries), too hopeful; 20 years, 566 of 689 lasted, 82% (range 68% to 95%, 15 countries), too hopeful; 30 years, 114 of 169 lasted, 67% (range 39% to 88%, 10 countries), cannot tell. At 20 years, 111 of the 123 that ran out ran through a world war.
- Over the 300 United States plans on the page (3 mixes, 4 lengths, 25 spending rates), the two counts give a different verdict in 102: 84 go from cannot tell to too hopeful, 12 go from too hopeful to cannot tell, 6 go from too few to say to too hopeful.
- The page cuts history into eras starting at 1870. With the cut moved to every other possible year, the tape's verdict stays the same in 10 of 10 cuts at 10 years (too hopeful); 15 of 15 cuts at 15 years (too hopeful); 20 of 20 cuts at 20 years (cannot tell); 23 of 30 cuts at 30 years (cannot tell).
- One year is capped: German bonds in 1923, at a loss of 99.99%. The size of that cap matters for Germany's later ratings. For the 40/60, 10 years, 4.5% spending plan starting in 2021, the standard method says 91% with it and 96% with a cap of 99%.
- The verdicts for the test set use marks rated within 5 points of the plan's own rating. With the band at 3, 5 and 10 points: 10 years too hopeful, too hopeful, too hopeful; 15 years too hopeful, too hopeful, too hopeful; 20 years cannot tell, cannot tell, cannot tell; 30 years cannot tell, cannot tell, cannot tell.
- For the United States forecast for 2021 on the 60/40, 30 year plan, the learned model trained on 1453 finished retirements from the other 15 countries. Of the 657 30 year retirements in the raw file that had ended by 1960, 530 ran through a world war, 108 of them through both.
- The AI's test, run once with the pass mark written first: 8 countries it never learned from, starts from 1960, 3 mixes and 4 lengths. At each method's own 90% spending rate, the money lasted 95% of the time for the AI, 84% for the standard method and 91% for the pooled base rate. Average loss, lower is better: AI 0.138, standard method 0.121, pooled base rate 0.113. The AI failed: it met 1 of its 3 marks.
- The same shares by length (standard method, AI, pooled base rate): 10 years 89%, 94%, 91%, from 6 separate stretches; 15 years 85%, 94%, 92%, from 4 separate stretches; 20 years 81%, 95%, 90%, from 3 separate stretches; 30 years 81%, 96%, 90%, from 2 separate stretches. Before 1960, on the 8 countries the AI was chosen on, the three came true 63%, 77% and 61% of the time.
<!-- facts:end -->

What these say, in plain words:

- At 10 and 15 years the standard method was too hopeful. It said 100%, and more plans ran out than its ratings allowed for. At 15 years most of those ran through a world war (73 of 99). At 10 years 20 of 42 did. None were in the United States at either length.
- The tape is the kinder count. Over every start the standard method rated, the 20 year plan goes from "cannot tell" to "too hopeful", and 84 of the 300 United States plans on the page do the same. The 10, 15 and 30 year verdicts for this plan stay as they are. Most of the extra misses at 20 years ran through a world war.
- Moving the band from 5 points to 3 or 10 does not change any of the four verdicts for this plan. Moving the year the eras are cut changes nothing at 10, 15 or 20 years. At 30 years, 7 of the 30 possible cuts say "too hopeful". I did not test other lengths for the five year block.
- At 30 years the data cannot show that a "90%" from the standard method was wrong. It also cannot show it was right. Three separate calendar periods is a very small sample.
- No method beat the pooled base rate with any consistency. For each start year the base rate is the share of all retirements, in every country, that had already finished and paid for the plan. It knows nothing about the country or about market conditions.
- The learned model lost to that base rate far more often than it won (3 better, 103 worse of 300). It can only learn from retirements that had ended, and of the 30 year ones that had ended by 1960, 530 of 657 ran through a world war. I think that is the reason, but I did not test it on its own. Read the model as a tested idea that did not work.
- The AI on trial met one of its three marks. Its 90% came true 95% of the time, which is within 5 points. But it was not clearly closer than the standard method, and its loss was the highest of the three at every length. It learned from years that held two world wars and stayed too careful after 1960. That reason is my reading, not a tested result.
- The simple count did best on the AI's test, and it is no promise. Before 1960, on the 8 countries the AI was chosen on, its 90% came true 61% of the time.
- I built a correction for the standard method and it made the ratings worse. The correction could only learn from retirements that had ended, and of the 30 year ones that had ended by 1960, 530 of 657 ran through at least one world war. I report it as a failed fix, not an improvement.
- The United States is the usual source for the "4% rule". The other countries in the same file did much worse on the same plan.

## Limits and risks

- The 16 countries are survivors. Markets that closed for good are not in the file.
- A retirement that crosses a missing year is left out. That hides some of the worst periods.
- Overlapping periods are not independent, and countries share the same wars and crashes. The count of separate calendar periods is the honest sample size, and it is small.
- Intervals resample at most 16 countries or a handful of eras. With so few, the intervals are rough too.
- The corrected method and the learned model are both worse than the base rate for the 30 year, 4% plan. Neither should be read as a better forecast.
- The AI on trial failed its test. Its 90% rate is on the page to be compared, not followed.
- The near 90% line is for one plan shape. Other mixes, lengths and countries give other numbers, and some never read 90% at any spending rate from 2% to 8%.
- Each plan holds its own country's stocks and bonds in local currency, rebalanced yearly, with spending fixed after inflation. No taxes, fees, pensions or spending changes.
- Records end in 2020. The plan on the page is rated for a 2021 start.
- German bonds lost almost everything in 1923. The build caps that loss at 99.99%, and the size of the cap moves Germany's later ratings.
- No commercial calculator was tested. Real ones use their own return forecasts, so their numbers can differ from this method's.
- A "retirement" here is an example plan replayed on real returns. It is not a person or a household.
- The hit rate line and the calibration dots are computed in the browser from the built files. The Brier table is computed in Python. `scripts/facts.py` repeats the browser's count in Python and gets the same numbers.
- What to verify before relying on any calculator: which return assumptions it uses, and how its percentages held up in the past.

## Earlier work

- Derek Tharp and Justin Fitzpatrick ([Kitces.com, 2023](https://www.kitces.com/blog/monte-carlo-models-simulation-forecast-error-brier-score-retirement-planning/)) scored planning methods on forecasts from 1951 to 2002 with the Brier score, and found the standard one overconfident above 50%. This project runs the same kind of test.
- Wade Pfau ([2010](https://ideas.repec.org/p/ngi/dpaper/10-12.html)) tested the 4% rule in 17 developed countries and called it "surprisingly risky" outside the United States. My count of the 4% plan repeats that finding on another data set.
- Anarkulova, Cederburg, O'Doherty and Sias ([2025](https://resolve.cambridge.org/core/journals/journal-of-pension-economics-and-finance/article/safe-withdrawal-rate-evidence-from-a-broad-sample-of-developed-markets/5D6C1EBBAFE135FC27D236C9F46E677F)) studied withdrawal rates in 38 developed countries, more than the 16 here.

What this adds: a version anyone can click and rerun, with the number of separate stretches of history printed beside each result.

## Attribution

Data: Jordà-Schularick-Taylor Macrohistory Database, Release 6, https://www.macrohistory.net/database/, CC BY-NC-SA 4.0. See `data/LICENSE.md` for the citations. The files in `site/public/data/` are derived from it and carry the same license.

Libraries: pandas, NumPy, SciPy, scikit-learn, joblib, threadpoolctl, openpyxl, pytest, React, Vite.

Font: Familjen Grotesk, SIL Open Font License, via Fontsource.

Sources for the two outside claims: the calculator study is reported by [InvestmentNews](https://investmentnews.com/retirement-planning/retirement-calculators-show-dramatically-different-results/68105) (June 24, 2016). "The most commonly used approach to forecasting in financial planning" is from [Kitces.com](https://www.kitces.com/blog/monte-carlo-models-simulation-forecast-error-brier-score-retirement-planning/).

The code is under the MIT license, see [LICENSE](LICENSE). The data file and the results built from it are not: they stay under CC BY-NC-SA 4.0.
