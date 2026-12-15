"""Expected and realized performance of the final decision, including any analyst intervention."""

import numpy as np

from .evaluation import ratio
from .policies import AUTO, POLICIES


def forecast_totals(c, plan, f, scope=slice(None)):
    """Expected event counts for fixed routes, with no access to outcome labels."""
    route = plan.route[scope]
    p, flag = c.p[scope], c.decision[scope]
    misses, false_flags = p * ~flag, (1 - p) * flag
    i = np.flatnonzero(route >= 0)
    misses[i] = p[i] * f.fn[scope][i, route[i]]
    false_flags[i] = (1 - p[i]) * f.fp[scope][i, route[i]]
    return {
        "fn": float(misses.sum()),
        "fp": float(false_flags.sum()),
        "expected": float(plan.expected[scope].mean() * 1000),
        "reviews": len(i),
    }


def indicators(fn, fp, reviews, actual, automated, n, positives, fee):
    """Costs are per thousand. Net savings already include the price of reviews."""
    tp = positives - fn
    spend = reviews * fee
    net = (automated - actual) * n / 1000
    return {
        "cost_per_case": actual / 1000,
        "review_spend": spend,
        "net_vs_auto": net,
        "net_per_review": ratio(net, reviews),
        "roi": ratio(net, spend),
        "accuracy": ratio(n - fn - fp, n),
        "precision": ratio(tp, tp + fp),
        "recall": ratio(tp, positives),
        "f1": ratio(2 * tp, 2 * tp + fp + fn),
        "false_positive_rate": ratio(fp, n - positives),
    }


def forecast_metrics(c, plans, f, scope=slice(None)):
    """Use expected counts for every ratio, including on partial or pooled periods."""
    rows = {name: forecast_totals(c, plan, f, scope) for name, plan in plans.items()}
    risk = c.p[scope]
    enrich(rows, len(risk), float(risk.sum()), float(c.fee[0]), cost_field="expected")
    return rows


def enrich(counts, n, positives, fee, *, cost_field="actual"):
    for row in counts.values():
        row.update(
            indicators(
                row["fn"],
                row["fp"],
                row["reviews"],
                row[cost_field],
                counts[AUTO][cost_field],
                n,
                positives,
                fee,
            )
        )


def budget_metrics(data, n, positives, fee):
    for name, col in data["budgetCounts"].items():
        rows = [
            indicators(fn, fp, used, actual, automated, n, positives, fee)
            for fn, fp, used, actual, automated in zip(
                col["fn"],
                col["fp"],
                col["reviews"],
                data["curves"][name],
                data["curves"][AUTO],
                strict=True,
            )
        ]
        col.update({key: [r[key] for r in rows] for key in rows[0]})


def pool_tests(months, fee):
    """Combine the held-out decisions first so denominators stay correct."""
    tests = [m for m in months if m["stage"] == "Test"]
    n = sum(m["quality"]["n"] for m in tests)
    fraud = sum(m["quality"]["positives"] for m in tests)
    counts = {}
    for name in POLICIES:
        total = sum(
            m["counts"][name]["actual"] * m["quality"]["n"] / 1000 for m in tests
        )
        counts[name] = {
            "total": total,
            "actual": total * 1000 / n,
            **{
                k: sum(m["counts"][name][k] for m in tests)
                for k in ("reviews", "fn", "fp")
            },
        }
    enrich(counts, n, fraud, fee)
    return {"n": n, "positives": fraud, "counts": counts}
