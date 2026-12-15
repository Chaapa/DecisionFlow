# Data provenance and rights

## Built-in demo

The seed-42 benchmark uses five periods of 1,000 artificial alerts. The interactive dashboard extends that series to eight periods. It samples a label from a logistic risk function of observable features, an interaction, segment and a period shock. Each analyst has a conditional error process with a shared case-difficulty term and an individual draw. **Equal skills** (`Identical`) uses common skill parameters. **Specialists** (`Specialized`) gives each reviewer a preferred segment. **Changed specialties** (`Shifted`) rotates those preferences from month 5 onward. One uniformly drawn assignment per past case is exposed for training. All three modes use the same labels. The `demo/*.npz` files contain model predictions and audit bands, with no held-out labels or expert answers.

For the monthly diagnostics, the evaluator generates months 1–4 together in the same case order as the training history. This preserves the period shocks, fraud labels and case difficulty. For each reviewer, the first draws from the seeded stream reproduce the original logged responses. Subsequent draws simulate answers for the other applications. A regression test compares every logged action and label against the historical replay. These alternative responses are available only in the simulation. The training API still sees a single assigned decision for each historical application. The original test generator and forecast for month 5 remain unchanged.

The dashboard uses `demo_queue(extended=True)` to append months 6–8. Each block has 1,000 fresh IDs and uses the original feature distributions with a separate random stream keyed by seed and month. Labels, case difficulty and analyst responses use month-specific streams during evaluation. None of these test outcomes feeds training, probability calibration or model selection. At the default size, each added period occupies its own ID range from DF-05001 through DF-08000. Month labels indicate sequence, with no assigned calendar dates. For weekly diagnostics the evaluator splits the applications in each month in queue order into four consecutive groups of 250. It keeps both the month-level assignments and the simulated answers fixed. The resulting within-month fluctuations are illustrative. They cannot establish calendar effects or seasonality. The command-line benchmark and the separate FiFAR data retain their original windows.

## FiFAR release checks

The reference is [Alves et al., Scientific Data 12, 506 (2025)](https://pmc.ncbi.nlm.nih.gov/articles/PMC12019285/). The [earlier FiFAR repository](https://github.com/feedzai/fifar-dataset) points to the newer study. The input release is [Financial Fraud Alert Review Dataset v1](https://doi.org/10.6084/m9.figshare.28351172.v1) by Jean V. Alves, Diogo Leitão, Sérgio Jesus, Marco O. P. Sampaio, Javier Liébana, Pedro Saleiro, Mário A. T. Figueiredo and Pedro Bizarro, 2025. The [Figshare metadata](https://api.figshare.com/v2/articles/28351172) lists [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for the dataset.

| Release property | Verified locally |
|---|---|
| File | FiFAR.zip, Figshare file 52147616, 209,350,760 bytes |
| Published and observed MD5 | `2255e7b8a391d0ab567f37ec27e52f3d` |
| Locally computed SHA-256 | `bbd9fafb4abae6563d9d0448440b74b055c8d7945cee17822a11f9b35bf72302` |
| Archive root | `FiFAR/` |
| Selected alert features | `alert_data/processed_data/alerts.parquet`, 30,622 rows |
| Historical log | `testbed/train_alert/shuffle_S#team_T/train.parquet`, 26,165 unique historical IDs per log |
| Evaluation batch | `testbed/test/testsize#team_T-hom` or `testsize#team_T-var_V`, 4,457 matched IDs each |
| Quota format | `capacity.csv` and `batches.csv`, one final batch, 50 analyst columns, ten team members |
| Evaluation answers | `synthetic_experts/expert_predictions.parquet`, 30,622 rows by 50 experts, indexed by case ID |

FiFAR is a synthetic review queue selected from synthetic BAF applications. The alert file contains stored months 3–7. Article month equals stored month plus one. No upstream rows were recreated, joined by position or deleted to match a target count.

| Article period | Stored month | Matched alerts | Role |
|---|---|---:|---|
| 1–3 | 0–2 | Outside this table | Upstream screening |
| 4 | 3 | 8,282 | Training |
| 5 | 4 | 7,612 | Training |
| 6 | 5 | 4,871 | Training |
| 7 | 6 | 5,400 | 2,700 calibration and 2,700 selection |
| 8 | 7 | 4,457 | Final test |

All pairwise split intersections are zero. The test ID set is checked against every batch file. The feature loader reads an allowlist, separates age for audit and renames payment type to segment. The training interface reads one assignment and answer per case from one historical scenario. True expert parameters and latent error probabilities are never loaded. Only the evaluation module joins held-out labels and the candidate team’s answer columns by case ID. The lock is a reproducibility check. Anyone with local access to the underlying data can inspect it separately.

## Published constraints and model differences

The reference implementation reviewed was [OpenL2D at cfe5fd0](https://github.com/feedzai/openl2d/tree/cfe5fd00850684a321187e41bdd49719a96a0ba1). Its [test generation code](https://github.com/feedzai/openl2d/blob/cfe5fd00850684a321187e41bdd49719a96a0ba1/Code/testbed/testbed_test_generation.py) truncates the target count, floors individual quotas and distributes remaining units randomly. Its [configuration](https://github.com/feedzai/openl2d/blob/cfe5fd00850684a321187e41bdd49719a96a0ba1/Code/testbed/cfg.yaml) specifies 0.9090909090. Truncation on 4,457 gives 4,051. All 25 released rosters sum to **4,052**. We use these exact integers and leave 405 automated, following the residual capacity logic in [run_alert.py](https://github.com/feedzai/openl2d/blob/cfe5fd00850684a321187e41bdd49719a96a0ba1/Code/deferral/run_alert.py).

The [reference results notebook](https://github.com/feedzai/openl2d/blob/cfe5fd00850684a321187e41bdd49719a96a0ba1/Code/deferral/results.ipynb) uses FN + 0.057 × FP. The `published loss` scenario applies those weights with no review charge and also reports reject-all and classifier-only references. The `published quotas` scenario keeps the same loads with DecisionFlow prices. The main cap experiment uses its own apportionment. The original implementation includes OvA and DeCCaF, a separately trained classifier and a random choice among available agents. This project fits its own conditional models, uses a uniform shuffle of slots for Random and solves assignments by min-cost flow. The experiments reproduce the constraint setting only.

## Ownership

The original source code and built-in demo are separate from third-party materials. No public source-code license has been assigned by the project owner. The dataset license above applies to FiFAR. OpenL2D has its [own terms](https://github.com/feedzai/openl2d/blob/cfe5fd00850684a321187e41bdd49719a96a0ba1/LICENSE.txt). The repository excludes FiFAR raw records and archives, OpenL2D code and upstream trained artifacts. Derived aggregate tables, figures and the example analysis credit the release above. Preprocessing, model estimates, policies and the analysis here are original transformations.

## Interface assets

The local WOFF2 files use the Latin variable versions of Geist, Geist Mono and Newsreader distributed through Fontsource. The [Geist](../desk/fonts/geist-LICENSE.txt), [Geist Mono](../desk/fonts/geist-mono-LICENSE.txt) and [Newsreader](../desk/fonts/newsreader-LICENSE.txt) font licenses accompany the files. Interface marks, SVG plots and icons are drawn locally. The app makes no font or chart requests to third parties.
