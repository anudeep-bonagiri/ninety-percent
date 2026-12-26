# The AI's job, and the test it has to pass

Written on 2026-12-26, before the test was run. The result goes at the bottom, whatever it is.

## Why there is a new job

The learned model on the page tried to predict which plans last. It beat the pooled base rate in 3 of 300 cases and lost in 103. That result stays on the page.

This is a different job. A saver who reads "90%" wants to know what spending rate really lasted 9 times out of 10. So the AI does not predict the market. It learns how far the standard method missed in the past, and moves its 90% spending rate until 90% should come true about 90% of the time.

## The model

- For each finished retirement, find where the real outcome fell inside the standard method's own 2,000 simulated futures. Write that place as a z score. If the method were right, the scores would have mean 0 and spread 1.
- A Bayesian linear regression learns the real mean and spread. Its one input is the dividend yield of the country's stock market in the year before the start.
- It starts from "the standard method is right" and moves as finished retirements come in. Each H year retirement counts for 0.25 / H of a case, because they overlap.
- It never learns from the country it is rating, or from a retirement that had not ended by the start year.
- Code: `ninety/ai.py`. Scoring: `scripts/ai_test.py`.

## What was used to choose it

Eight development countries, with every record from 1960 on removed before anything was computed: Belgium, Denmark, Finland, France, Japan, the Netherlands, Sweden, United States.

On that data I compared about 40 versions: other inputs (bond yield, inflation, the last ten years' return), stronger and weaker starting beliefs, one model for all lengths, and boosted trees. This one had the lowest loss at 10%, or close to it, at most lengths. On development starts from 1925 its 90% lasted 90% of the time, and the standard method's 75%. That is not a test, because the version was chosen there.

## The test

- Eight countries it never learned from: Australia, Germany, Italy, Norway, Portugal, Spain, Switzerland, United Kingdom. A fixed hash of the country codes made the split, before any model was tried.
- Starts from 1960 on that had ended by 2020. Lengths 10, 15, 20 and 30 years. Mixes 40/60, 60/40 and 80/20, averaged.
- It runs once. Nothing is changed after it.
- Measured for each method: the share of retirements that lasted at that method's own 90% spending rate, and the pinball loss at 10%. In that loss a rate that was too high costs nine times one that was too low, so being timid does not win.
- References: the standard method, and the pooled base rate (the rate that 90% of all earlier finished retirements, in every country, could pay).
- Ranges: 95%, redrawing whole countries, then whole eras as long as the plan. The wider one counts.

What I already knew: the page had counted the standard method's ratings in all 16 countries, so I knew it was often too hopeful. I had not computed any method's 90% spending rate, or this model, on the test countries.

## The pass mark

All three, or it does not go on the first screen as something that works:

1. **About 90%.** Averaged over the four lengths, the AI's 90% lasted 85% to 95% of the time.
2. **Closer than the standard method.** At least 3 points closer to 90% on average, and closer at every length with 4 or more separate stretches of years (10 and 15 years).
3. **Not just timid.** Lower loss than the standard method and than the base rate, on average and at 10 and 15 years.

**Sure or not.** If the whole range of the loss difference against the standard method is below zero at a length, the page may say "better" there. If not, it says the gap could be luck. 20 and 30 years have too few separate stretches to decide anything.

If it fails, the page says so on the first screen, and says what a saver should do instead.

## The result: it failed

Run once on 2026-12-26 with `scripts/ai_test.py --final`, from commit 2d5dfa6, which holds the plan above. Every number is in `docs/ai_test.json`.

Share that lasted at each method's own 90% spending rate, on the eight test countries, starts from 1960:

| | 10 years | 15 years | 20 years | 30 years | Average | Average loss (lower is better) |
|---|---|---|---|---|---|---|
| Standard method | 89% | 85% | 81% | 81% | 84% | 0.121 |
| AI | 94% | 94% | 95% | 96% | 95% | 0.138 |
| Pooled base rate | 91% | 92% | 90% | 90% | 91% | 0.113 |

- Mark 1, about 90%: met. 94.8% is inside 85% to 95%, just.
- Mark 2, closer than the standard method: missed. It was 1.4 points closer on average, not 3, and at 10 years it was further away.
- Mark 3, not just timid: missed. Its loss was higher than the standard method's and the base rate's, at every length.
- Sure or not: no difference in loss is sure. Every range includes zero. The test holds 6 separate stretches at 10 years, 4 at 15, 3 at 20 and 2 at 30.

Why, as far as I can tell: it learned from years that held two world wars, and it kept asking for more room than the years after 1960 needed. I did not test that reason on its own.

What did best is the plainest number in the test: the spending rate that 9 in 10 earlier retirements, in every country, could pay. It is not magic. On the development countries before 1960 its 90% came true 61% of the time, the standard method's 63% and the AI's 77%.

One lead, not a result, because it was not the pass mark: the AI's 90% range, low end to high end, held the real outcome 89% of the time, and the standard method's 74%. The pooled base rate still had the better score for its range, because its range was narrower.

A second count, written from scratch against the raw file and sharing no code with the first, got the same shares at all four lengths.

I changed nothing after seeing this. The failed AI stays on the page with its result beside it.
