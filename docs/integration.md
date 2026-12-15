# Planning a batch alongside an existing queue

DecisionFlow accepts scores that are already available at routing time. This example proposes assignments, prints JSON locally and leaves the existing queue untouched. It does not train a model, request credentials, send data to a service or apply a decision.

## Run the example

From the repository root after installing the package, run `python -m decisionflow.route examples/queue.json`. The same interface is available in Python.

```python
import json
from pathlib import Path
from decisionflow.route import propose

payload = json.loads(Path("examples/queue.json").read_text(encoding="utf-8"))
plan = propose(payload)
assert plan["mode"] == "shadow"
assert plan["loads"] == {"R1": 1, "R2": 1}
assert plan["expected_total"] == 6.0
for row in plan["routes"]:
    print(row["id"], row["analyst"] or row["model_action"], row["expected_cost"])
```

| Alert | Risk | Model | R1 | R2 | Proposed route |
|---|---:|---:|---:|---:|---|
| A | 9% | 9.0 | 2.0 | 3.0 | Review by R2 |
| B | 8% | 8.0 | 2.5 | 8.5 | Review by R1 |
| C | 95% | 0.5 | 1.2 | 1.3 | Model would flag |

These are invented probabilities and expected costs for the two-slot tutorial. A costs one extra unit with R2. That leaves R1 free to save 5.5 units on B. The total is 6.0 versus 17.5 with no reviews. No outcome is assumed.

## Input contract

Use the [complete JSON example](../examples/queue.json) as a template. Unknown fields, including labels and analyst responses, are rejected. The CLI rejects duplicate JSON keys. A malformed batch fails before a plan is returned.

| Input | Meaning |
|---|---|
| `budget` | Maximum number of reviews for the batch, a nonnegative integer count |
| `capacity` | Analyst ID to available review count, including zero for an unavailable person. The solver enforces both individual and total limits. |
| `prices` | Finite nonnegative `miss`, `false_flag` and `review` costs in a common unit |
| `alerts[].id` | Unique pseudonymous key. Use letters A–Z or a–z, digits, underscores and dashes. Alert and analyst keys are 1–80 characters. |
| `alerts[].risk` | Estimated probability of the positive class at intake |
| `alerts[].errors[analyst_id].miss` | Probability of clearing a fraudulent alert conditional on fraud |
| `alerts[].errors[analyst_id].false_flag` | Probability of flagging a legitimate alert conditional on a legitimate case |

Use probabilities from 0 to 1. Supply estimates for every listed analyst and alert. Fit them on earlier observations and assess calibration on a later period. For thinly observed segments, test a pooled fallback or send them through the current procedure. The adapter sorts reviewer IDs before solving. Dashboard limits are apportioned from a percentage, while this API accepts exact counts.

The result includes a route digest, used slots, expected batch totals and a row for each input ID. For review rows, `model_action` is the alternative that the model would have taken. It is not the analyst’s answer. The digest covers sorted IDs, reviewer order, planned routes and model actions. Record a separate input snapshot identifier to distinguish changes in probabilities or prices that keep the same decisions.

## A practical evaluation

1. **At intake**, take a read-only snapshot of pseudonymous scores and remaining shift capacity. Keep raw identifiers, personal data and secrets outside the example. Exclude cases requiring mandatory escalation before allocating optional reviews. On invalid inputs, timeouts or unavailable estimates, retain the existing workflow.
2. **During the shift**, run the proposed plan in parallel. Save decision time, input and model versions, prices, staffing, the plan digest and the actual action chosen by the current process. Keep a separate record of overrides, queue delays and staffing changes. Reserving live slots would also require concurrency control, idempotency and stale-plan handling.
3. **After resolution**, join matured labels by ID. Report how many outcomes are missing and how old the unresolved cases are. A reviewed case can still be wrong. Check misses, false flags, review fees, operating delays and coverage by segment over multiple periods.
4. **Before drawing conclusions**, check which decisions can actually be evaluated. Historical logs usually contain one reviewer’s response. They cannot establish how every alternative reviewer would have acted. An independently reviewed sample can cover unobserved routes. Include automatically cleared cases to avoid evaluating only the cases that the current rule chose to review.
5. **Before any live change**, validate costs and hard constraints with the queue owner, set monitoring thresholds and a rollback path, and retain human oversight. Review calibration, workload distribution and behavior under outages or changes in case mix.

The pattern also applies to a quality-control queue. An item can pass an automated check, be flagged or go to a specialist. Replace the risk and error models, prices, capacity and observed outcomes with values specific to that workflow. See [the decision rule](methods.md#decision-rule) and [an example of a loss](case-study.md).
