# Run guide and methods

## Environment

Use Python 3.12. The reference runs used Python 3.12.1 on Windows. The package pins the numerical and application dependencies in [pyproject.toml](../pyproject.toml). The desktop server binds to loopback only. No account is needed.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e .
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m streamlit run app.py
```

Run from the root so Streamlit reads the project configuration. On Unix create a virtual environment with `python3.12 -m venv .venv` and use `.venv/bin/python`. If concurrent numerical libraries oversubscribe a CPU, set `OMP_NUM_THREADS=1` and `OPENBLAS_NUM_THREADS=1` as in CI.

## Experiments

```bash
python -m decisionflow demo --seed 42 --out runs/demo
python scripts/verify_run.py runs/demo
python scripts/fetch_fifar.py
python -m decisionflow benchmark --data data/FiFAR --config configs/smoke.yaml --out runs/smoke
python -m decisionflow benchmark --data data/FiFAR --config configs/main.yaml --out runs/fifar
python scripts/verify_run.py runs/fifar
python -m decisionflow report --out runs/fifar
```

Only the explicit fetch script needs a network after installation. Compare uses eight synthetic batches. The first five are identical to the built-in benchmark. If `runs/demo` contains all three team scenarios with matching run IDs, the desk uses them together. Otherwise it loads all three bundled forecasts. The separate FiFAR experiment remains in its own report and never replaces the dashboard queue. Reload the tab after generating a new run. Savings equal baseline cost minus selected strategy cost.

The reference demo took about 8 seconds, a one-pair smoke test about 7 seconds and the full run about 215 seconds on the development machine. Download and independent verification are separate. A cold environment can take longer. Use a fresh output directory to retain another run. Reusing an output path replaces matching artifacts.

| Configuration | Meaning |
|---|---|
| `primary` | Question fixed before viewing held-out results |
| `seed` / `random_seeds` | Model and simulation seed / independent draws for Random. The UI shows one seed. Tables average the configured seeds. |
| `prices` | Miss, false flag and review charge in loss units, default [100, 10, 1] |
| `budgets` | Integer percent caps, including the primary 10%. Default 0, 1, 5, 10, 20, 40 |
| `teams` / `training_scenarios` | `all` or a list of IDs from 1 to 5 |
| `capacity_scenarios` | `all` or a list drawn from `hom` and `var_1` through `var_4` |
| `bootstrap_repeats` | Paired resamples per reference team and shift. Use `--repeats 0` for a quick check. |

## Reading the desk

**Selected strategy** and **Compare with** describe two independent ways to process the same applications. Each has the same review budget, staffing and prices. Choose **How they differ** for an example from the current applications. The arrows swap the strategies. The flow diagram labels the selected strategy. The two rows under the chart identify each strategy separately. Choosing an outcome count in the second row makes that rule the selected strategy and opens its filtered alert log.

**Choose period** accepts one month or a continuous range. Select the first and last tiles, use the From and Through selectors, or choose a preset. Apply the range to update all screens. **Compare** shows each rule’s total cost across the entire selection. The stacked bar divides realized costs into missed fraud, false flags and manual reviews. Its vertical tick marks predicted cost. **Net savings** subtracts selected cost from comparison cost and explains the contribution of each event type. A positive value favors the selected rule. All calculations use unrounded values.

The **review limit** sets the maximum number of cases the team can check each month. Select the number beside the slider to compare the allowance, staffing capacity and actual reviews for both strategies. In CSV, `budget_slots` is the allowance, `available_slots` sums the analyst quotas after absences or a shorter shift, and `reviews` counts the cases actually assigned. The fee applies to the last number.

**Prediction vs test result** shows costs, missed fraud or false flags for the selected pair. Development or mixed ranges use the label **Replay**. The forecast adds event probabilities for the chosen routes. An automatic clear contributes `p` predicted misses and an automatic flag contributes `1 − p` predicted false flags. Reviewed cases contribute `p × miss rate` and `(1 − p) × false flag rate` for the assigned analyst. A gap is the replayed value minus the forecast. The selected point controls both the readout and **Explain the gap**. **By review limit** previews a limit without changing any other screen.

**Plot difference** displays two lines for the same pair. At each point, predicted savings equal predicted comparison cost minus predicted selected cost. Actual savings use the two realized costs in the same order. Their difference, actual savings minus predicted savings, also equals the comparison rule’s cost gap minus the selected rule’s cost gap. Swapping the pair reverses all three signs. For counts, the same subtraction gives errors avoided. **Both strategies** returns to the individual lines. Select each legend entry independently. Entries ending in **· Predicted** control only the dashed forecasts. Toggling a line changes the plot and its axis scale. The table still reports both strategies and their difference.

**Review capacity** answers how much manual review is worthwhile for a fixed set of cases. The horizontal axis sets the maximum share of cases eligible for manual review in each month. Each whole percentage from 0 to 40 has its own solved assignments for all seven strategies. Moving over the chart previews the values. Selecting a point applies that limit on every page. The table compares the current limit with a nearby one for the same strategy. A positive number means the alternative limit costs less. The heatmap compares each rule with the chosen baseline at the same limit. The extra review calculation on Compare estimates the value of one additional review in the month where it helps most.

**Alert log** shows all alerts in each risk band in grey and manual reviews under each policy in color. Risk intervals include their left edge. The last includes 100%. The histogram describes the full queue while the table applies the selected band, analyst, action and ID search. The CSV button exports the filtered rows across all pages. The footer exports all policies. Files are created locally in `runs/exports` with a content hash in the name. Identical exports reuse the same file. The confirmation shows the absolute path and a preview. CSVs identify the run, team, parameters, month and stage. The dashboard exports both forecasts and replay results. The separate forecast-only Python interface still omits test labels and analyst responses.

**Data & use** reads the historical split and model summaries for the selected run. The bundled demo uses the JSON files beside its forecasts. Its reliability plot uses ten equally sized groups by predicted risk. The team comparison uses the active strategy, prices, budget and analyst quotas on the same applications under each skill profile. The paired bars show predicted and simulated costs on the selected cohort. **Specialists** and **Changed specialties** have identical training histories. Their predicted costs agree. Under **Changed specialties**, the simulated analysts switch their best segments in month five. **Equal skills** gives each analyst the same error probabilities on a given case, with distinct random draws.

### Risk model comparison

**Model** compares fraud probabilities on the same applications under four predictors. Logistic regression and the two tree ensembles use the same features and chronological partitions. The score baseline calibrates the incoming `model_score` alone. The extra classic gradient boosting benchmark uses 80 depth-two trees, a learning rate of 0.05 and at least 35 observations per leaf. Histogram boosting uses 70 iterations, at most 12 leaves, a learning rate of 0.07 and at least 40 observations per leaf. Each predictor receives its own sigmoid calibration.

The bundled experiment chooses among the calibrated score, logistic regression and histogram boosting using the rule in [Estimation](#estimation). The classic gradient boosting option was added for exploration after this experiment. It leaves the original selection and the separate FiFAR benchmark unchanged. **Use validation choice** restores the original predictor. A manual selection changes fraud probabilities, automatic decisions, routing and cost estimates. The reviewer error models, application IDs and simulated answers stay fixed within each team. A single predictor applies to every strategy and period until changed.

The comparison uses the selected strategy on every model, with the same monthly limits, staffing and prices. Each plan is solved before the corresponding replay is scored. Brier score and average precision use the selected applications before routing. **Export models** writes one row per model. The `validation_` fields refer to the 500 selection cases in month 4 and the original experiment prices. The remaining fields describe the active calendar range and its costs. The `active` flag marks the model on the desk. A model chosen after inspecting the test period needs fresh evaluation data before claims about generalization.

The optional chart regression tests run with `node --test tests/forecast.test.cjs` using just the Node.js standard library.

### Monthly analysis

**Monthly** holds prices, staffing and the review limit fixed over time. The chart initially shows all seven policies. The legend follows the pointer, defaulting to the latest point in the selection. Choose a month or week to update the seven-row table and the shared risk summary. Choose **Entire period** to return to the aggregate. Changing the chart focus leaves the global calendar intact. The weekly view groups each synthetic month into four consecutive parts of the original queue, with 250 cases per part at the default size. These groups have no real dates. Each group reports the decisions from the frozen monthly plan. Weekly review volume can vary.

**Values** pairs a dashed forecast with a solid result for the same cases and routes. Each strategy has separate switches for its actual result and its forecast marked **· Predicted**. Use **Actual** or **Predicted** to toggle an entire group. Any combination can be selected, including forecasts alone. The switches retain their settings across metrics, months and weeks. **Gaps** plots actual minus predicted with its own selection of strategies and opens the **Predictions** table. Use the zero line to identify exact matches. Positive cost gaps are unfavorable and positive savings gaps are favorable. Manual review volume and fees are known at assignment, so the chart omits a second line for them. Selecting a number in **Predictions** opens a breakdown for the rule and period, including the cost gap due to each error type.

For the selected cohort, expected fraud is the sum of calibrated risks. Expected true positives equal that sum minus expected misses. Expected negatives equal cohort size minus expected fraud. Predicted F1 and other rates apply the ordinary metric formulas to those expected counts. These are ratios of expected counts and may differ from the mean of the ratios across repeated simulations. Each return against **Auto only** uses the automated plan’s matching forecast or realized cost. Forecasts never read the replayed labels. We pool the underlying counts before computing rates across months.

The chosen risk model is fixed across all eight cohorts. The desk regenerates the original seeded synthetic inputs and fits the original training and validation splits once per setup. It checks the resulting test IDs, expert order, risk scores and conditional error estimates against the saved forecast before showing historical results. It uses the saved month 5 forecast for the validation winner. Other risk models use their own calibrated predictions for the same cases. Changes to live review prices affect decisions and costs only. The original model selection prices stay fixed.

| Period | Role | Interpretation |
| --- | --- | --- |
| Months 1–3 | Fit predictors on 3,000 cases | In-sample diagnostics for each training cohort |
| Month 4 | Calibrate probabilities on 500 cases, select models on a separate 500 | Development data. The two groups are shown separately below the monthly charts |
| Month 5 | Test on 1,000 applications | Original holdout with a saved forecast for the default model |
| Months 6–8 | Test on 3,000 more applications | New synthetic samples scored separately with the frozen model |

This is a retrospective comparison. Scores from the first four months cannot establish future performance. The line connecting the cohorts does not represent successive rounds of retraining. The demo retains the original logged decisions and generates counterfactual reviews for historical cases only in the evaluator. See [data provenance](data.md#built-in-demo).

**Test only** selects months 5–8. The dashboard solves each month independently and stacks its routes in month order. Unused reviews cannot be carried forward. It sums counts and costs before computing ratios and recomputes the risk diagnostics from the selected predictions and labels. For each of the 41 monthly limits, the same month-by-month rule applies. A mixed range containing development cases is marked explicitly.

The monthly and weekly exports contain seven rows per interval in the calendar range. At the default settings that gives 28 monthly rows or 112 weekly rows. The review limit and available capacity in each weekly row refer to the parent month. Cost fields ending in `_per_1000` are normalized. The `period_cost` field uses the actual interval size. The CSV stores ratios as fractions, so `roi = 4.7` corresponds to a 470% return. Undefined ratios are blank in CSV and shown as a dash on screen.

For example, `predicted_period_cost`, `period_cost` and `period_cost_gap` give the forecast, replay and difference in cost units for the interval. The corresponding savings fields are `predicted_period_savings`, `period_savings` and `period_savings_gap`, all relative to `baseline`. Multiplying `f1_gap` or `roi_gap` by 100 gives the displayed difference in percentage points. In month 6, week 2 of the default test, Joint assignment’s F1 gap is about −0.02647 in CSV and −2.6 pp on screen. Gaps are computed before rounding.

### Business and decision metrics

**Net savings** in the comparison chart are relative to the second strategy. The **Business** table and the **Review ROI** curve always use **Auto only** as the reference. This keeps ROI comparable when the second strategy changes. Costs include missed fraud, false flags and review fees. A correct decision still incurs its review fee if an analyst handled it.

| Metric | Definition |
| --- | --- |
| Cost per case | Total cost divided by all incoming applications |
| Review spend | Completed reviews times the fee |
| Net vs auto | Cost of Auto only minus total cost of the strategy |
| Net per review | Net vs auto divided by completed reviews |
| Review ROI | Net vs auto divided by review spend |
| Precision | Fraud caught divided by all final flags |
| Recall | Fraud caught divided by actual fraud |
| F1 | Twice the count caught divided by twice the count caught plus misses and false flags |
| Accuracy | All correct decisions divided by all incoming cases |
| False flag rate | False flags divided by legitimate applications |

For example, the default fifth-month **Joint assignment** plan costs 5,150 units, including 100 review fees. Automation costs 5,620, so net savings are 470. The 100 fees were already charged in the 5,150 total. Review ROI is 470 ÷ 100 = 470%. A strategy that spends nothing on reviews has undefined ROI. A negative ROI means automation would have cost less. Scores using the default cost assumptions illustrate this simulation only.

**ML metrics** evaluates final decisions after routing. **Model quality** uses only risk estimates and cohort labels, so changing the routing policy leaves these measures unchanged. The Brier score averages squared probability errors. Average precision summarizes fraud ranking. The fraud rate chart compares observed prevalence with mean predicted risk.

To refresh the bundled metadata and aggregate, verify both output folders first and run `python scripts/desk_snapshot.py` from the repository root. Run IDs include the code hash, Python version and package versions. A rerun can reproduce the published tables with a different ID. The script checks all three forecasts against the new demo manifest and compares every array except the run ID with its bundled counterpart. It keeps the original forecast files intact. The [shadow routing guide](integration.md) describes the separate JSON interface for a new batch.

## Estimation

The first three available periods fit the models and all preprocessing. Both benchmarks use internal codes 3 through 7 for the original five periods. The dashboard adds synthetic codes 8 through 10 and displays months 1–8. The separate FiFAR report uses the article's 4–8. Historical labels are assumed available after resolution. A deterministic hash ordering of validation IDs gives disjoint alternating calibration and selection halves. One calibrated risk model is shared across team scenarios after verifying historical labels match. No observed test outcomes influence selection.

- Fit the supplied score, logistic regression and histogram gradient boosting. Fit sigmoid calibration on the first validation half. Among candidates within 2% of the smallest selection Brier score choose the lowest automatic decision cost, breaking ties by Brier score then model name. PR-AUC is reported as average precision.
- On past positive and negative alerts separately, estimate reviewer misses and false flags from the **single logged response**. Compare rates shrunk to a team prior, a pooled regularized logistic model with analyst × segment interactions and, at 2,000 or more class observations, histogram boosting. Forward validation within the first three periods selects a smoothing weight of 10, 50 or 200. Minimum observed selection Brier score chooses the conditional model for each class. The class with no support for a reviewer uses a team mean and records a fallback flag.
- Estimate both error probabilities for every candidate on each held-out alert without its label. Observed class and segment counts in `model.json` document support. Fitted error rates can reflect assignment mix.

## Decision rule

For risk `p`, miss price `M`, false-flag price `F` and reviewer fee `r[j]`, the two expected losses are

```text
automatic = min(p × M, (1 − p) × F)
review[j] = r[j] + p × miss_probability[j] × M
                 + (1 − p) × false_flag_probability[j] × F
gain[j] = automatic − review[j]
```

Flag when `p ≥ F / (F + M)`, clearing if both prices are zero. For a cap of `b` percent use `K = floor(N × b / 100)`. Hamilton apportionment scales positive roster capacities to K using largest remainders in stable roster order. Individual ceilings and zero capacities are preserved. A lost analyst removes the allocated slots. Redistribution recomputes the split over available staff. Half capacity halves the shift allocation before removing any offline member.

The [OR-Tools flow solver](https://developers.google.com/optimization/flow/mincostflow) sends up to K units on case-to-reviewer arcs with capacity one per case. Subtracting the automatic constant turns an arc's cost into negative gain. A free bypass allows unused slots. Gains are rounded to 0.00001 units, range-checked and multiplied by K + 1, adding one unit per review to prefer automation at equal total rounded gain. Cases are ordered by stable ID and experts by roster order. Remaining solver ties follow deterministic arc insertion in the pinned OR-Tools build. All metrics use the original costs. Expected monotonicity applies to nested feasible sets with fixed costs and capacities. Reapportionment can change individual quotas.

Top risk orders by descending probability. Uncertainty orders by proximity to 0.5. Cost at risk orders by descending automatic loss. All three use a cyclic slot order. Greedy takes the highest remaining positive pair. Random independently shuffles cases and slots. Auto only never reviews. The matched-volume comparison forces each feasible comparator to fill the joint policy's realized review count. Exact quotas may force negative gains. The team-mean ablation removes person-specific estimates while retaining case differences.

## Evaluation and outputs

Each pair writes its forecasts, automatic choices, route vectors and SHA-256 hashes before joining held-out responses. Route −1 uses the saved automatic decision. A nonnegative route indexes the stored roster. The evaluator scores exactly the assigned response, including mistakes. The audit independently verifies every hash, quota, FN, FP, review count and total.

| File | Contents |
|---|---|
| `manifest.json` | Source, run ID, model and evaluation code hash, versions, configuration, runtime and quota checks |
| `primary.csv` and `results.parquet` | Primary slice and complete scenario grid |
| `paired.csv` | Realized costs per 1,000 alerts for five deterministic policies at a 10% limit. Each row matches the shift, team, training log and roster. Subtract Joint assignment from a baseline within each row before taking the median. |
| `model.json` | Split intersections, calibration, selection metrics and per-class support |
| `forecast.npz` | Decision-time inputs, roster, seed and run ID |
| `assignments.npz` and `metrics.csv` | Matching row indices, route hashes, loads, execution time, usage, losses and signed differences |
| `diagnostics.json`, `decisions.parquet`, `audit.csv` | Fixed-shift intervals, extra-slot values, replay rows and age-band diagnostics for reference scenarios |
| `report.md` and PNGs | Comparison, counterexample, calibration and budget curves |

Pair directories follow `team_T/shuffle_S/roster` for FiFAR or the mode name for the demo. The full grid includes both primary shifts for every combination. More expensive stress tests use the first configured log and capacity file of each team. They include every single-person outage with and without redistribution, six miss prices and synthetic distortions of risk and reviewer-error logits.

Each bootstrap resamples alerts with replacement, assigns a unique technical ID per copy in stable original-ID order, reapportions capacity and solves all three policies again. The 2.5% and 97.5% quantiles condition on fitted models, one roster and one month. The 125 scenarios use the same held-out cases. They are never pooled as independent samples. Bands below 50 observations are omitted from age diagnostics. Undefined rates are blank or shown as no observations.

## Optional synthetic queue

```bash
python -m decisionflow.timeline --window 5 --max-wait 12 --price 0.03
```

This second experiment uses a fitted demo forecast. Arrivals span a simulated 480-minute shift. Review durations are uniform from 4 to 16 minutes and known at intake. The router sees only arrivals through the current decision time. It assigns at most one new booking per analyst per round, accounts for existing work, and rejects bookings beyond the wait limit. Automatic cases incur batching delay. Reviewed cases also pay queue and service time. A full-information batch is included as a hindsight reference without a timing score.

On seed 42 the immediate policy cost 5,238.38 per 1,000 including delay, versus 5,627.37 for five-minute batches. Both used 100 reviews. This is a separate synthetic stress test. FiFAR provides no observed service durations in its one test batch.
