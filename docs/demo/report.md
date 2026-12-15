# DecisionFlow · Synthetic demo

Run `799b48efe8` · 3 configurations · 1,053 plans · 0 quota violations.

## Primary comparison

10% cap, joint vs cost at risk and top risk, full shift and first analyst offline (lost slots).

Costs and savings use arbitrary units per 1,000 selected alerts. Positive savings mean the baseline cost more. Counts refer to the full batch. Random is the average across the configured seeds.

### Joint assignment across all configurations

Lower, equal and higher count how often joint assignment cost less, the same or more than the baseline. Median saved is the median of baseline cost minus joint cost per 1,000 alerts. Each [CSV row](paired.csv) gives realized costs for the same shift, team, training log and roster.

| Shift | Baseline | Lower | Equal | Higher | Median saved |
|---|---|---|---|---|---|
| cap | Top risk | 3 | 0 | 0 | 1,210.00 |
| cap | Cost at risk | 1 | 0 | 2 | -20.00 |
| cap | Greedy gain | 1 | 2 | 0 | 0.00 |
| cap | Auto only | 3 | 0 | 0 | 280.00 |
| offline 0 | Top risk | 3 | 0 | 0 | 830.00 |
| offline 0 | Cost at risk | 2 | 0 | 1 | 20.00 |
| offline 0 | Greedy gain | 0 | 2 | 1 | 0.00 |
| offline 0 | Auto only | 2 | 0 | 1 | 85.00 |

### Synthetic · Specialized · full shift

| Policy | Expected | Realized | Misses | False flags | Reviews | vs cost | vs top |
|---|---|---|---|---|---|---|---|
| Auto only | 5,221.57 | 5,620.00 | 30.00 | 262.00 | 0.00 | -300.00 | 830.00 |
| Random | 5,200.43 | 5,500.00 | 29.33 | 246.67 | 100.00 | -180.00 | 950.00 |
| Top risk | 5,709.41 | 6,450.00 | 41.00 | 225.00 | 100.00 | -1,130.00 | 0.00 |
| Uncertainty | 5,644.66 | 6,790.00 | 45.00 | 219.00 | 100.00 | -1,470.00 | -340.00 |
| Cost at risk | 4,808.85 | 5,320.00 | 32.00 | 202.00 | 100.00 | 0.00 | 1,130.00 |
| Greedy gain | 4,698.71 | 5,150.00 | 29.00 | 215.00 | 100.00 | 170.00 | 1,300.00 |
| Joint assignment | 4,698.71 | 5,150.00 | 29.00 | 215.00 | 100.00 | 170.00 | 1,300.00 |

![Budget and cost](capacity.png)

![Estimated versus realized savings](savings.png)

### Paired results by team

Each difference compares policies on the same alerts, training log and capacity file. The rows share test cases and are dependent. Offline removes the first roster member's slots.

#### Savings vs Cost at risk

| scenario | team | min | median | max |
|---|---|---|---|---|
| cap | Identical | -20.00 | -20.00 | -20.00 |
| cap | Shifted | -220.00 | -220.00 | -220.00 |
| cap | Specialized | 170.00 | 170.00 | 170.00 |
| offline 0 | Identical | -190.00 | -190.00 | -190.00 |
| offline 0 | Shifted | 20.00 | 20.00 | 20.00 |
| offline 0 | Specialized | 400.00 | 400.00 | 400.00 |

Lowest full-shift median for Shifted at -220.00 units.

#### Savings vs Top risk

| scenario | team | min | median | max |
|---|---|---|---|---|
| cap | Identical | 1,210.00 | 1,210.00 | 1,210.00 |
| cap | Shifted | 800.00 | 800.00 | 800.00 |
| cap | Specialized | 1,300.00 | 1,300.00 | 1,300.00 |
| offline 0 | Identical | 700.00 | 700.00 | 700.00 |
| offline 0 | Shifted | 830.00 | 830.00 | 830.00 |
| offline 0 | Specialized | 1,280.00 | 1,280.00 | 1,280.00 |

Lowest full-shift median for Shifted at 800.00 units.

### Uncertainty

200 paired resamples per reference shift. Each redraw reassigns the resampled batch under new quotas. Percentile intervals are conditional on these fitted models, roster and month. They exclude future drift.

| Team | Shift | Baseline | low | median | high |
|---|---|---|---|---|---|
| Specialized | cap | Cost at risk | 19.50 | 500.00 | 1,110.25 |
| Specialized | cap | Top risk | 780.00 | 1,435.00 | 2,090.25 |
| Specialized | offline 0 | Cost at risk | -120.25 | 320.00 | 890.50 |
| Specialized | offline 0 | Top risk | 639.75 | 1,255.00 | 1,920.00 |
| Identical | cap | Cost at risk | -260.50 | 130.00 | 690.25 |
| Identical | cap | Top risk | 389.50 | 1,185.00 | 1,880.25 |
| Identical | offline 0 | Cost at risk | -580.00 | -190.00 | 230.00 |
| Identical | offline 0 | Top risk | 119.75 | 840.00 | 1,790.50 |
| Shifted | cap | Cost at risk | -400.50 | 0.00 | 600.00 |
| Shifted | cap | Top risk | 379.25 | 995.00 | 1,750.50 |
| Shifted | offline 0 | Cost at risk | -350.25 | 30.00 | 470.50 |
| Shifted | offline 0 | Top risk | 399.25 | 1,095.00 | 1,800.00 |

## What the models saw

The validation split selected **logistic**. The calibrated score, logistic regression and histogram boosting share a fixed split.

| Candidate | brier | log_loss | pr_auc | cost_per_alert |
|---|---|---|---|---|
| score | 0.09702 | 0.32963 | 0.41565 | 7.08 |
| logistic | 0.09133 | 0.30827 | 0.46848 | 5.56 |
| boost | 0.09388 | 0.31599 | 0.44267 | 5.88 |

Held-out risk quality

| n | positives | brier | log_loss | pr_auc |
|---|---|---|---|---|
| 1000 | 138 | 0.09642 | 0.32453 | 0.47389 |

![Risk calibration](calibration.png)

Observed expert errors on the selection split, conditional on the true class. Per-analyst class support, segment coverage and fallback flags are in model.json.

| Class | Model | Selected | n | positives | brier | log_loss | pr_auc |
|---|---|---|---|---|---|---|---|
| fn | smoothed | True | 65 | 17 | 0.19737 | 0.58712 | 0.22810 |
| fn | logistic | False | 65 | 17 | 0.21084 | 0.62866 | 0.27111 |
| fp | smoothed | False | 435 | 70 | 0.13707 | 0.44782 | 0.15417 |
| fp | logistic | True | 435 | 70 | 0.13427 | 0.43333 | 0.20258 |
| fp | boost | False | 435 | 70 | 0.13723 | 0.43933 | 0.18642 |

### Split checks

Case counts by stored month are `{'3': 1000, '4': 1000, '5': 1000, '6': 1000, '7': 1000}`. Pairwise ID intersections are `{'fit/select': 0, 'fit/test': 0, 'calibrate/fit': 0, 'calibrate/select': 0, 'calibrate/test': 0, 'select/test': 0}`.

Audit-only age bands with at least 50 cases are in audit.csv. Rates with no denominator are blank. Age bands do not enter routing.

## Matched volume and personalization

Matched rules fill the number of slots used by the joint policy. The team mean replaces individual error predictions by their row mean before routing. The cap row keeps personalized estimates.

| scenario | policy | reviews | actual | actual_savings_vs_risk |
|---|---|---|---|---|
| cap | Joint assignment | 100.00 | 5,150.00 | 170.00 |
| matched | Cost at risk | 100.00 | 5,320.00 | 0.00 |
| matched | Greedy gain | 100.00 | 5,150.00 | 170.00 |
| matched | Joint assignment | 100.00 | 5,150.00 | 170.00 |
| matched | Random | 100.00 | 5,500.00 | -180.00 |
| matched | Top risk | 100.00 | 6,450.00 | -1,130.00 |
| matched | Uncertainty | 100.00 | 6,790.00 | -1,470.00 |
| team mean | Joint assignment | 100.00 | 5,590.00 | -270.00 |

## Stress tests on the reference shift

All changes below are synthetic interventions. Random uses its mean realized cost across seeds. The best observed policy is descriptive. Ties use policy order.

An extra global slot alone saves 0.00 expected units. Adding one personal slot as well gives the following savings.

| Avery | Blake | Cameron | Drew | Elliot |
|---|---|---|---|---|
| 4.54 | 4.78 | 4.68 | 5.32 | 5.27 |

| scenario | Joint assignment | Cost at risk | Top risk | Winner | vs cost |
|---|---|---|---|---|---|
| offline 0 | 5,265.00 | 5,665.00 | 6,545.00 | Greedy gain | 400.00 |
| redistribute 0 | 5,180.00 | 5,620.00 | 6,530.00 | Greedy gain | 440.00 |
| offline 1 | 5,098.00 | 5,658.00 | 6,428.00 | Greedy gain | 560.00 |
| redistribute 1 | 4,740.00 | 5,640.00 | 6,290.00 | Greedy gain | 900.00 |
| offline 2 | 5,211.00 | 5,661.00 | 6,381.00 | Greedy gain | 450.00 |
| redistribute 2 | 4,880.00 | 5,680.00 | 6,400.00 | Greedy gain | 800.00 |
| offline 3 | 5,342.00 | 5,872.00 | 6,312.00 | Greedy gain | 530.00 |
| redistribute 3 | 5,020.00 | 5,710.00 | 6,410.00 | Greedy gain | 690.00 |
| offline 4 | 5,314.00 | 5,754.00 | 6,134.00 | Greedy gain | 440.00 |
| redistribute 4 | 5,180.00 | 5,670.00 | 5,940.00 | Greedy gain | 490.00 |
| FN 10 | 1,040.00 | 1,180.00 | 1,200.00 | Greedy gain | 140.00 |
| FN 25 | 2,140.00 | 2,450.00 | 2,670.00 | Greedy gain | 310.00 |
| FN 50 | 3,490.00 | 4,070.00 | 4,490.00 | Greedy gain | 580.00 |
| FN 100 | 5,150.00 | 5,320.00 | 6,450.00 | Greedy gain | 170.00 |
| FN 200 | 7,220.00 | 7,940.00 | 9,500.00 | Greedy gain | 720.00 |
| FN 500 | 8,590.00 | 8,990.00 | 15,430.00 | Greedy gain | 400.00 |
| risk logit -2 | 8,950.00 | 9,990.00 | 10,020.00 | Joint assignment | 1,040.00 |
| risk logit -1 | 7,030.00 | 7,750.00 | 9,060.00 | Greedy gain | 720.00 |
| risk logit -0.5 | 5,660.00 | 6,090.00 | 7,300.00 | Greedy gain | 430.00 |
| risk logit +0.5 | 5,220.00 | 5,250.00 | 6,740.00 | Greedy gain | 30.00 |
| risk logit +1 | 5,700.00 | 5,940.00 | 7,290.00 | Greedy gain | 240.00 |
| risk logit +2 | 6,970.00 | 7,100.00 | 8,420.00 | Greedy gain | 130.00 |
| error logits x0.25 | 4,910.00 | 5,320.00 | 6,450.00 | Greedy gain | 410.00 |
| error logits x0.5 | 4,850.00 | 5,320.00 | 6,450.00 | Greedy gain | 470.00 |
| error logits x1.5 | 5,180.00 | 5,320.00 | 6,450.00 | Greedy gain | 140.00 |
| error logits x2 | 5,220.00 | 5,320.00 | 6,450.00 | Greedy gain | 100.00 |
| error logits x4 | 5,150.00 | 5,320.00 | 6,450.00 | Greedy gain | 170.00 |

Highest realized joint cost after slot loss occurs without Drew. See metrics.csv for exact counts, thresholds, times and shift loads.

## A decision that went wrong

Case **DF-04331** had predicted risk 9.36%. Joint chose Avery at estimated cost 3.68 against Drew at 4.57 under Cost at risk. The recorded label was 0. The joint route returned 1 and cost 11.00 against 1.00. One error cannot establish the cause of miscalibration.

## Scope

These are synthetic, preselected alerts with eventual labels. Historical assignment frequencies may reflect case mix. Costs use illustrative units and analyst responses are simulated. See assignments.npz for locked routes, decisions.parquet for reference replays and results.parquet for all comparisons, including matched volume and team mean ablations.
