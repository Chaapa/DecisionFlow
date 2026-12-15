# When the cheapest estimate loses

## The two-slot example

A and B compete for one specialist. Reviewing A with Analyst 1 costs 2.0, versus 3.0 with Analyst 2. For B the alternatives cost 2.5 and 8.5, while automation costs 8.0. A greedy assignment spends the first analyst's slot on A. Switching A costs one extra unit and frees a slot worth 5.5 on B. C stays automatic at 0.5. The total drops from 10.5 to 6.0.

![Expected costs for alerts A, B and C and the two analyst assignments](figures/assignment.svg)

Run `python -m decisionflow.route examples/queue.json` for the [three invented alerts](../examples/queue.json). The [solver tests](../tests/test_policies.py) also cover a smaller budget and the loss of Analyst 1.

## A losing shift in FiFAR

**Team 2, shuffle 4, variable capacity 3, 10% cap** is the largest observed full-shift loss to Cost at risk in the 125 paired comparisons. It was chosen for diagnosis after the experiment. Both rules used 445 reviews.

| Policy | Expected per 1,000 | Realized per 1,000 | Misses | False flags |
|---|---:|---:|---:|---:|
| Cost at risk | 7,242.60 | 8,152.34 | 191 | 1,679 |
| Joint assignment | 7,019.16 | 8,183.76 | 187 | 1,733 |

Joint assignment avoided four misses, saving 400 units, but added 54 false flags costing 540. The 140-unit difference across 4,457 alerts is **31.41 more per 1,000**. This explains the arithmetic. It does not isolate a causal model failure.

To inspect the fixed comparison after the benchmark, open `runs/fifar/team_2/shuffle_4/var_3/metrics.csv`. Filter to `scenario = cap` and `percent = 10`. Each row points to the same index in `assignments.npz`.

## Why predicted savings can diverge

![Savings for team 1, shuffle 1, homogeneous roster](fifar/savings.png)

In team 1's first log and homogeneous roster, increasing the cap from 10% to 40% raised expected savings against Cost at risk from 261.71 to 918.53 per 1,000. Realized savings went from 350.01 to 325.33. Both policies improved in absolute terms.

The held-out fraud share was 711 / 4,457, or 15.95%, versus a mean forecast of 12.11%. In the second-highest risk bin, 445 cases averaged 18.07% predicted risk and 28.76% observed fraud. The [calibration plot](fifar/calibration.png) documents underprediction on this month. Expert estimates and the composition of the reviewed cases can also affect the gap. None of these diagnostics was used to retune the primary comparison.

## A failed review at the desk

Select **Specialists** with a 10% budget and take Avery offline. On **DF-04903** the model would flag at 11.31% risk. A review by Blake looked cheaper, 3.98 versus 8.87 estimated units. Blake cleared the alert. The positive label made the review cost **101** while Top risk left it to the correct automatic flag.

## What changes in production?

One historical decision per alert leaves the other experts' responses unobserved. Sparse support calls for shrinkage and explicit fallback. If final labels are available only for reviewed cases, comparing all decisions directly becomes invalid. A prospective design would need independent audits, logged assignment propensities and adequate overlap. Delayed labels would require a maturity window before evaluation. The optional time simulation uses invented minutes and cannot validate a real service target.
