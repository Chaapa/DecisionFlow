# DecisionFlow

**Which fraud alerts should a team review, and who should take each one?**

DecisionFlow estimates the cost of clearing, flagging or reviewing each alert. It assigns reviews within the team’s budget and each analyst’s capacity.

On **4,457 synthetic FiFAR alerts**, joint assignment cost less than reviewing the highest-risk cases first in **all 125 full-shift scenarios**. Both strategies used 445 reviews at a 10% cap.

[60-second demo](docs/demo.mp4) · [Dashboard guide](docs/dashboard.md) · [Benchmark report](docs/fifar/report.md) · [Run locally](#run-locally)

## How it works

![FiFAR full shift. Fraud probabilities and reviewer error rates feed a min-cost flow solver. Of 4,457 alerts, 445 go to analysts and 4,012 stay automated.](docs/figures/routing.svg)

1. **Estimate risk.** Fit scikit-learn models for fraud risk and analyst errors. Calibrate risk scores on a later period, then select the model on separate validation cases.
2. **Allocate reviews.** Google OR-Tools solves a min-cost flow problem. Each alert can go to at most one analyst. The solver leaves capacity unused when extra reviews would raise expected cost.
3. **Replay decisions.** Save the assignments and their hashes before joining test labels and simulated analyst responses. Score all seven strategies on the same alerts.

## Why the assignment matters

Each analyst can review one alert. Both reduce the cost of A. Only R1 improves on automation for B.

![Cost matrix for three alerts. The optimizer sends A to R2, B to R1 and flags C automatically.](docs/figures/assignment.svg)

Giving A to R2 costs **1 extra unit** and frees R1 to save **5.5 units** on B. Total expected cost falls from **10.5 with greedy routing to 6.0 with joint assignment**. [Run this example](docs/integration.md#run-the-example).

## Results on FiFAR v1

Five teams, five historical logs per team and five capacity profiles give 125 paired comparisons. They share the same held-out alerts. A miss costs 100 units, a false flag 10 and a review 1.

| Baseline | Joint costs less | Ties | Median savings per 1,000 alerts |
| :--- | ---: | ---: | ---: |
| Top risk | 125 / 125 | 0 | 424.05 |
| Cost at risk | 120 / 125 | 0 | 125.65 |
| Greedy gain | 65 / 125 | 2 | 2.24 |

Cost at risk prioritizes expensive automatic decisions. Greedy gain picks the most valuable reviewer and alert pair at each step. In the [largest loss against Cost at risk](docs/case-study.md#a-losing-shift-in-fifar), four fewer misses came with 54 extra false flags, adding 140 units to the total.

[Paired costs](docs/fifar/paired.csv) · [Data and attribution](docs/data.md) · [Reproduce the benchmark](docs/methods.md#experiments)

## Run locally

Use Python 3.12 in a fresh virtual environment.

```bash
git clone https://github.com/Chaapa/DecisionFlow.git
cd DecisionFlow
python -m pip install -e .
python -m streamlit run app.py
```

Open [localhost:8501](http://127.0.0.1:8501). The Streamlit dashboard runs offline with a separate synthetic queue. Change staffing, switch risk models or compare forecasts with outcomes by week and month.

<p>
  <a href="docs/review-desk.jpg"><img src="docs/review-desk.jpg" width="49%" alt="Compare two strategies under the same review budget"></a>
  <a href="docs/monthly.jpg"><img src="docs/monthly.jpg" width="49%" alt="Compare individual predictions and outcomes for seven strategies"></a>
</p>

[Windows setup](docs/methods.md#environment) · [Python integration](docs/integration.md) · [Routing code](src/decisionflow/policies.py) · [Solver tests](tests/test_policies.py)
