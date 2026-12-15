# DecisionFlow · FiFAR v1

Run `f5b50c2fb9` · 125 configurations · 18,495 plans · 0 quota violations.

## Primary comparison

10% cap, joint vs cost at risk and top risk, full shift and first analyst offline (lost slots).

Costs and savings use arbitrary units per 1,000 selected alerts. Positive savings mean the baseline cost more. Counts refer to the full batch. Random is the average across the configured seeds.

### Joint assignment across all configurations

Lower, equal and higher count how often joint assignment cost less, the same or more than the baseline. Median saved is the median of baseline cost minus joint cost per 1,000 alerts. Each [CSV row](paired.csv) gives realized costs for the same shift, team, training log and roster.

| Shift | Baseline | Lower | Equal | Higher | Median saved |
|---|---|---|---|---|---|
| cap | Top risk | 125 | 0 | 0 | 424.05 |
| cap | Cost at risk | 120 | 0 | 5 | 125.65 |
| cap | Greedy gain | 65 | 2 | 58 | 2.24 |
| cap | Auto only | 125 | 0 | 0 | 425.17 |
| offline 0 | Top risk | 125 | 0 | 0 | 383.67 |
| offline 0 | Cost at risk | 112 | 0 | 13 | 89.75 |
| offline 0 | Greedy gain | 63 | 4 | 58 | 2.24 |
| offline 0 | Auto only | 125 | 0 | 0 | 368.63 |

### FiFAR v1 · team 1 / 1 / hom · full shift

| Policy | Expected | Realized | Misses | False flags | Reviews | vs cost | vs top |
|---|---|---|---|---|---|---|---|
| Auto only | 7,571.48 | 8,454.12 | 191.00 | 1,858.00 | 0.00 | -205.30 | 52.73 |
| Random | 7,417.44 | 8,260.04 | 180.00 | 1,837.00 | 445.00 | -11.22 | 246.80 |
| Top risk | 7,516.26 | 8,506.84 | 194.00 | 1,807.00 | 445.00 | -258.02 | 0.00 |
| Uncertainty | 7,518.90 | 8,502.36 | 194.00 | 1,805.00 | 445.00 | -253.53 | 4.49 |
| Cost at risk | 7,288.59 | 8,248.82 | 196.00 | 1,672.00 | 445.00 | 0.00 | 258.02 |
| Greedy gain | 7,032.46 | 7,939.20 | 178.00 | 1,714.00 | 445.00 | 309.63 | 567.65 |
| Joint assignment | 7,026.88 | 7,898.81 | 176.00 | 1,716.00 | 445.00 | 350.01 | 608.03 |

![Budget and cost](capacity.png)

![Estimated versus realized savings](savings.png)

### Paired results by team

Each difference compares policies on the same alerts, training log and capacity file. The rows share test cases and are dependent. Offline removes the first roster member's slots.

#### Savings vs Cost at risk

| scenario | team | min | median | max |
|---|---|---|---|---|
| cap | 1 | 6.73 | 107.70 | 350.01 |
| cap | 2 | -31.41 | 83.02 | 381.42 |
| cap | 3 | -29.17 | 71.80 | 166.03 |
| cap | 4 | 121.16 | 226.61 | 394.88 |
| cap | 5 | 4.49 | 183.98 | 325.33 |
| offline 0 | 1 | -80.77 | 2.24 | 249.05 |
| offline 0 | 2 | 2.24 | 105.45 | 415.08 |
| offline 0 | 3 | 8.97 | 98.72 | 210.90 |
| offline 0 | 4 | -33.65 | 69.55 | 201.93 |
| offline 0 | 5 | 4.49 | 186.22 | 253.53 |

Lowest full-shift median for 3 at 71.80 units.

#### Savings vs Top risk

| scenario | team | min | median | max |
|---|---|---|---|---|
| cap | 1 | 289.43 | 372.45 | 608.03 |
| cap | 2 | 311.87 | 421.81 | 720.22 |
| cap | 3 | 311.87 | 381.42 | 507.07 |
| cap | 4 | 401.62 | 502.58 | 666.37 |
| cap | 5 | 314.11 | 468.93 | 630.47 |
| offline 0 | 1 | 213.15 | 309.63 | 545.21 |
| offline 0 | 2 | 262.51 | 361.23 | 664.12 |
| offline 0 | 3 | 280.46 | 367.96 | 493.61 |
| offline 0 | 4 | 334.31 | 450.98 | 572.13 |
| offline 0 | 5 | 235.58 | 421.81 | 500.34 |

Lowest full-shift median for 1 at 372.45 units.

### Uncertainty

200 paired resamples per reference shift. Each redraw reassigns the resampled batch under new quotas. Percentile intervals are conditional on these fitted models, roster and month. They exclude future drift.

| Team | Shift | Baseline | low | median | high |
|---|---|---|---|---|---|
| 1 | cap | Cost at risk | 82.96 | 251.29 | 493.77 |
| 1 | cap | Top risk | 365.21 | 538.48 | 733.79 |
| 1 | offline 0 | Cost at risk | 31.13 | 204.17 | 390.73 |
| 1 | offline 0 | Top risk | 311.76 | 480.14 | 659.75 |
| 2 | cap | Cost at risk | 195.14 | 399.37 | 578.92 |
| 2 | cap | Top risk | 507.07 | 692.17 | 897.58 |
| 2 | offline 0 | Cost at risk | 174.22 | 379.18 | 563.22 |
| 2 | offline 0 | Top risk | 466.51 | 645.05 | 819.22 |
| 3 | cap | Cost at risk | -123.51 | 48.24 | 244.62 |
| 3 | cap | Top risk | 222.01 | 369.08 | 520.53 |
| 3 | offline 0 | Cost at risk | -105.51 | 65.07 | 256.00 |
| 3 | offline 0 | Top risk | 195.20 | 347.77 | 496.02 |
| 4 | cap | Cost at risk | 118.91 | 352.25 | 579.20 |
| 4 | cap | Top risk | 423.60 | 650.66 | 897.58 |
| 4 | offline 0 | Cost at risk | 44.03 | 219.88 | 442.23 |
| 4 | offline 0 | Top risk | 327.46 | 519.41 | 733.73 |
| 5 | cap | Cost at risk | 69.55 | 287.19 | 511.72 |
| 5 | cap | Top risk | 412.67 | 595.69 | 780.91 |
| 5 | offline 0 | Cost at risk | 6.62 | 185.10 | 363.70 |
| 5 | offline 0 | Top risk | 296.11 | 456.59 | 626.04 |

## What the models saw

The validation split selected **boost**. The calibrated score, logistic regression and histogram boosting share a fixed split.

| Candidate | brier | log_loss | pr_auc | cost_per_alert |
|---|---|---|---|---|
| score | 0.11257 | 0.37984 | 0.29064 | 8.03 |
| logistic | 0.11231 | 0.37876 | 0.28992 | 8.01 |
| boost | 0.11194 | 0.37598 | 0.28768 | 7.43 |

Held-out risk quality

| n | positives | brier | log_loss | pr_auc |
|---|---|---|---|---|
| 4457 | 711 | 0.12621 | 0.41389 | 0.32616 |

![Risk calibration](calibration.png)

Observed expert errors on the selection split, conditional on the true class. Per-analyst class support, segment coverage and fallback flags are in model.json.

| Class | Model | Selected | n | positives | brier | log_loss | pr_auc |
|---|---|---|---|---|---|---|---|
| fn | smoothed | False | 374 | 59 | 0.12961 | 0.41162 | 0.20930 |
| fn | logistic | False | 374 | 59 | 0.10164 | 0.31066 | 0.54965 |
| fn | boost | True | 374 | 59 | 0.09495 | 0.30361 | 0.59675 |
| fp | smoothed | False | 2326 | 814 | 0.18427 | 0.55220 | 0.63017 |
| fp | logistic | False | 2326 | 814 | 0.13572 | 0.42082 | 0.82106 |
| fp | boost | True | 2326 | 814 | 0.13493 | 0.41586 | 0.83093 |

### Split checks

Case counts by stored month are `{'3': 8282, '4': 7612, '5': 4871, '6': 5400, '7': 4457}`. Pairwise ID intersections are `{'fit/select': 0, 'fit/test': 0, 'calibrate/fit': 0, 'calibrate/select': 0, 'calibrate/test': 0, 'select/test': 0}`.

Audit-only age bands with at least 50 cases are in audit.csv. Rates with no denominator are blank. Age bands do not enter routing.

## Matched volume and personalization

Matched rules fill the number of slots used by the joint policy. The team mean replaces individual error predictions by their row mean before routing. The cap row keeps personalized estimates.

| scenario | policy | reviews | actual | actual_savings_vs_risk |
|---|---|---|---|---|
| cap | Joint assignment | 445.00 | 7,898.81 | 350.01 |
| matched | Cost at risk | 445.00 | 8,248.82 | 0.00 |
| matched | Greedy gain | 445.00 | 7,939.20 | 309.63 |
| matched | Joint assignment | 445.00 | 7,898.81 | 350.01 |
| matched | Random | 445.00 | 8,260.04 | -11.22 |
| matched | Top risk | 445.00 | 8,506.84 | -258.02 |
| matched | Uncertainty | 445.00 | 8,502.36 | -253.53 |
| team mean | Joint assignment | 445.00 | 8,089.52 | 159.30 |

Difference from 4,457 published test alerts is 0. The release contains alert months 3–7 only. The first three months belong to upstream model development.

## Separate constraint replay

Published quotas use each original integer capacity and force the remaining alerts to automation. This first table uses DecisionFlow prices. These figures do not reproduce the authors' benchmark scores.

| policy | reviews | actual | fn | fp |
|---|---|---|---|---|
| Cost at risk | 4,052.00 | 6,670.85 | 99.00 | 1,578.00 |
| Greedy gain | 4,052.00 | 5,488.45 | 55.00 | 1,491.00 |
| Joint assignment | 4,052.00 | 5,775.63 | 72.00 | 1,449.00 |
| Random | 4,052.00 | 6,409.84 | 84.67 | 1,605.00 |
| Top risk | 4,052.00 | 6,621.49 | 100.00 | 1,546.00 |
| Uncertainty | 4,052.00 | 6,617.01 | 100.00 | 1,544.00 |

### Published error weights

The next table uses FN + 0.057 × FP with no review charge, scaled per 1,000. The original quotas total 4,052. Flooring the nominal 10/11 rate gives 4,051. We retain the archive capacities. The classifier and reject-all references have no manual reviews. Model fitting and the random policy differ from OpenL2D.

| scenario | policy | reviews | actual | fn | fp |
|---|---|---|---|---|---|
| paper classifier | Auto only | 0.00 | 50.20 | 30.00 | 3,399.00 |
| paper reject all | Auto only | 0.00 | 47.91 | 0.00 | 3,746.00 |
| published loss | Cost at risk | 4,052.00 | 36.05 | 68.00 | 1,626.00 |
| published loss | Greedy gain | 4,052.00 | 32.65 | 44.00 | 1,781.00 |
| published loss | Joint assignment | 4,052.00 | 31.56 | 44.00 | 1,696.00 |
| published loss | Random | 4,052.00 | 38.27 | 70.67 | 1,752.67 |
| published loss | Top risk | 4,052.00 | 42.09 | 98.00 | 1,572.00 |
| published loss | Uncertainty | 4,052.00 | 42.07 | 98.00 | 1,570.00 |

## Stress tests on the reference shift

All changes below are synthetic interventions. Random uses its mean realized cost across seeds. The best observed policy is descriptive. Ties use policy order.

An extra global slot alone saves 0.00 expected units. Adding one personal slot as well gives the following savings.

| standard#4 | standard#9 | standard#11 | standard#16 | standard#19 | standard#23 | standard#25 | standard#26 | standard#29 | standard#45 |
|---|---|---|---|---|---|---|---|---|---|
| 4.76 | 4.93 | 4.90 | 5.67 | 4.57 | 5.88 | 6.15 | 5.03 | 4.22 | 4.81 |

| scenario | Joint assignment | Cost at risk | Top risk | Winner | vs cost |
|---|---|---|---|---|---|
| offline 0 | 7,958.27 | 8,207.31 | 8,490.02 | Joint assignment | 249.05 |
| redistribute 0 | 7,927.98 | 8,154.59 | 8,509.09 | Joint assignment | 226.61 |
| offline 1 | 7,980.70 | 8,220.78 | 8,490.02 | Greedy gain | 240.07 |
| redistribute 1 | 7,901.05 | 8,172.54 | 8,509.09 | Greedy gain | 271.48 |
| offline 2 | 7,987.44 | 8,229.75 | 8,507.96 | Joint assignment | 242.32 |
| redistribute 2 | 7,934.71 | 8,188.24 | 8,529.28 | Greedy gain | 253.53 |
| offline 3 | 7,935.83 | 8,223.02 | 8,510.21 | Joint assignment | 287.19 |
| redistribute 3 | 7,885.35 | 8,183.76 | 8,531.52 | Joint assignment | 298.41 |
| offline 4 | 7,940.32 | 8,256.67 | 8,501.23 | Joint assignment | 316.36 |
| redistribute 4 | 7,907.79 | 8,212.92 | 8,520.31 | Joint assignment | 305.14 |
| offline 5 | 7,956.25 | 8,250.17 | 8,479.02 | Joint assignment | 293.92 |
| redistribute 5 | 7,907.79 | 8,212.92 | 8,502.36 | Joint assignment | 305.14 |
| offline 6 | 7,971.95 | 8,250.17 | 8,465.56 | Joint assignment | 278.21 |
| redistribute 6 | 7,921.25 | 8,215.17 | 8,466.46 | Joint assignment | 293.92 |
| offline 7 | 7,942.79 | 8,245.68 | 8,454.34 | Joint assignment | 302.89 |
| redistribute 7 | 7,892.08 | 8,206.19 | 8,446.26 | Joint assignment | 314.11 |
| offline 8 | 7,969.71 | 8,203.05 | 8,449.85 | Greedy gain | 233.34 |
| redistribute 8 | 7,923.49 | 8,161.32 | 8,441.78 | Greedy gain | 237.83 |
| offline 9 | 8,016.83 | 8,207.54 | 8,443.12 | Greedy gain | 190.71 |
| redistribute 9 | 7,979.58 | 8,168.05 | 8,435.05 | Greedy gain | 188.47 |
| FN 10 | 1,592.55 | 1,809.51 | 1,814.00 | Auto only | 216.96 |
| FN 25 | 3,620.37 | 3,634.73 | 3,638.10 | Greedy gain | 14.36 |
| FN 50 | 5,776.31 | 5,841.37 | 6,182.41 | Greedy gain | 65.07 |
| FN 100 | 7,898.81 | 8,248.82 | 8,506.84 | Joint assignment | 350.01 |
| FN 200 | 8,255.55 | 8,369.98 | 8,457.48 | Greedy gain | 114.43 |
| FN 500 | 8,650.44 | 9,630.92 | 8,726.72 | Auto only | 980.48 |
| risk logit -2 | 14,127.89 | 12,758.58 | 12,758.58 | Top risk | -1,369.31 |
| risk logit -1 | 11,805.03 | 12,168.50 | 12,758.58 | Greedy gain | 363.47 |
| risk logit -0.5 | 9,267.44 | 9,713.93 | 9,841.82 | Joint assignment | 446.49 |
| risk logit +0.5 | 7,889.84 | 7,961.63 | 8,311.64 | Joint assignment | 71.80 |
| risk logit +1 | 8,091.77 | 8,073.82 | 8,450.75 | Cost at risk | -17.95 |
| risk logit +2 | 8,221.45 | 8,105.23 | 8,457.48 | Cost at risk | -116.22 |
| error logits x0.25 | 7,954.90 | 8,248.82 | 8,506.84 | Greedy gain | 293.92 |
| error logits x0.5 | 7,919.00 | 8,248.82 | 8,506.84 | Joint assignment | 329.82 |
| error logits x1.5 | 7,966.12 | 8,248.82 | 8,506.84 | Greedy gain | 282.70 |
| error logits x2 | 7,981.83 | 8,248.82 | 8,506.84 | Joint assignment | 267.00 |
| error logits x4 | 8,064.84 | 8,248.82 | 8,506.84 | Greedy gain | 183.98 |

Highest realized joint cost after slot loss occurs without standard#45. See metrics.csv for exact counts, thresholds, times and shift loads.

## A decision that went wrong

Case **903519** had predicted risk 11.58%. Joint chose standard#23 at estimated cost 2.41 against Auto at 8.84 under Cost at risk. The recorded label was 0. The joint route returned 1 and cost 11.00 against 10.00. One error cannot establish the cause of miscalibration.

## Scope

These are synthetic, preselected alerts with eventual labels. Historical assignment frequencies may reflect case mix. Costs use illustrative units and analyst responses are simulated. See assignments.npz for locked routes, decisions.parquet for reference replays and results.parquet for all comparisons, including matched volume and team mean ablations.
