"""Outcome boundary. Open held-out answers only after committing a routing plan."""

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from .data import (
    FIRST_TEST,
    LAST_MONTH,
    NAMES,
    _simulate,
    demo_history,
    demo_queue,
    future_block,
)
from .policies import JOINT, RISK, TOP, Forecast, limits, solve


@dataclass(frozen=True)
class Outcomes:
    ids: np.ndarray
    experts: tuple
    y: np.ndarray
    decisions: np.ndarray

    def __post_init__(self):
        if self.decisions.shape != (
            len(self.ids),
            len(self.experts),
        ) or self.y.shape != (len(self.ids),):
            raise ValueError("Missing expert or case")
        if not (
            np.isin(self.y, [0, 1]).all() and np.isin(self.decisions, [0, 1]).all()
        ):
            raise ValueError("Non-binary outcome")


def reveal(forecast, lock, *, root=None, mode="Specialized", seed=42, month=5):
    if (
        not isinstance(lock, str)
        or len(lock) != 64
        or any(ch not in "0123456789abcdef" for ch in lock)
    ):
        raise ValueError("Freeze assignments before revealing outcomes")
    ids, experts = forecast.ids, forecast.experts
    if root is None:
        if type(month) is not int or month not in range(1, LAST_MONTH + 1):
            raise ValueError("Unknown synthetic month")
        if month < FIRST_TEST:
            queue = demo_queue(seed, len(ids))
            history, logged = demo_history(queue, seed)
            order = history.index.get_indexer(ids)
            if (order < 0).any() or not (history.month.iloc[order] == month + 2).all():
                raise ValueError("Mismatched historical alerts")
            y, matrix = _simulate(history, seed, mode, logged, complete=True)
            indices = [NAMES.index(name) for name in experts]
            return Outcomes(ids, experts, y[order], matrix[order][:, indices])
        x = (
            demo_queue(seed, len(ids)).test
            if month == FIRST_TEST
            else future_block(seed, len(ids), month)[0]
        )
        order = x.index.get_indexer(ids)
        if (order < 0).any():
            raise ValueError("Mismatched synthetic alerts")
        answers = []
        for name in experts:
            y, d = _simulate(x, seed, mode, np.full(len(x), NAMES.index(name)))
            answers.append(d)
        return Outcomes(ids, experts, y[order], np.column_stack(answers)[order])
    if month != 5:
        raise ValueError("Only the synthetic demo supports historical replay")
    root = Path(root)
    labels = pd.read_parquet(
        root / "alert_data/processed_data/alerts.parquet",
        columns=["fraud_bool"],
        filters=[("month", "=", 7)],
    )
    matrix = pd.read_parquet(
        root / "synthetic_experts/expert_predictions.parquet", columns=list(experts)
    )
    for table in (matrix, labels):
        table.index = table.index.astype(str)
        if not table.index.is_unique or not pd.Index(ids).isin(table.index).all():
            raise ValueError("Missing or repeated evaluation IDs")
    return Outcomes(
        ids,
        experts,
        labels.loc[ids, "fraud_bool"].to_numpy(),
        matrix.loc[ids, list(experts)].to_numpy(),
    )


def realized(c, plan, out):
    if c.experts != out.experts or not np.array_equal(c.ids, out.ids):
        raise ValueError("Misaligned IDs/analysts")
    route = plan.route
    review = route >= 0
    i = np.flatnonzero(review)
    choice = c.decision.astype(int)
    choice[i] = out.decisions[i, route[i]]
    fn = (out.y == 1) & (choice == 0)
    fp = (out.y == 0) & (choice == 1)
    cost = float(c.miss) * fn + float(c.flag) * fp
    cost[i] += c.fee[route[i]]
    return choice, fn, fp, cost


def ratio(a, b):
    return float(a / b) if b else None


def metrics(c, plan, out, k, caps):
    _decision, fn, fp, cost = realized(c, plan, out)
    n = len(cost)
    used = int(plan.loads.sum())
    positive = int(out.y.sum())
    return {
        "expected": float(plan.expected.mean() * 1000),
        "actual": float(cost.mean() * 1000),
        "gap": float((cost - plan.expected).mean() * 1000),
        "total": float(cost.sum()),
        "fn": int(fn.sum()),
        "fp": int(fp.sum()),
        "fnr": ratio(fn.sum(), positive),
        "fpr": ratio(fp.sum(), n - positive),
        "reviews": used,
        "utilization": ratio(used, k),
        "unused": int(k - used),
        "unused_staff": int(sum(caps) - used),
        "violations": int((plan.loads > caps).sum() + (used > k)),
        "solve_ms": plan.ms,
    }


def audit(c, plan, out, groups, min_size=50):
    _, fn, fp, _ = realized(c, plan, out)
    rows = []
    for group in np.unique(groups):
        keep = groups == group
        n = int(keep.sum())
        if n < min_size:
            continue
        pos = out.y[keep].sum()
        rows.append(
            {
                "group": group,
                "n": n,
                "positive": int(pos),
                "review_rate": float(np.mean(plan.route[keep] >= 0)),
                "fnr": ratio(fn[keep].sum(), pos),
                "fpr": ratio(fp[keep].sum(), n - pos),
            }
        )
    return rows


def detail(c, plan, out):
    choice, fn, fp, cost = realized(c, plan, out)
    return pd.DataFrame(
        {
            "case_id": c.ids,
            "policy": plan.policy,
            "risk": c.p,
            "auto": c.decision.astype(int),
            "assigned": np.array([*c.experts, "Auto"])[plan.route],
            "expected": plan.expected,
            "decision": choice,
            "label": out.y,
            "fn": fn,
            "fp": fp,
            "cost": cost,
        }
    )


def paired_bootstrap(f, out, prices, capacity, repeats, seed=42, offline=False):
    """Fixed shift and fitted models. Every resample gets new quotas and assignments."""
    rng = np.random.default_rng(seed)
    n = len(f.ids)
    samples = []
    ordered = np.argsort(f.ids)
    for _ in range(repeats):
        # Stable ranks preserve the original ID tie break, including in resamples.
        ix = ordered[np.sort(rng.integers(n, size=n))]
        # Unique per-copy identifiers allow a repeated alert to occupy multiple slots.
        ids = np.arange(n)
        batch = Forecast(ids, f.experts, f.p[ix], f.fn[ix], f.fp[ix])
        answers = Outcomes(ids, f.experts, out.y[ix], out.decisions[ix])
        k = n // 10
        b = limits(capacity, k)
        if offline:
            b[0] = 0
        c = batch.price(prices)
        costs = {}
        for policy in (JOINT, RISK, TOP):
            plan = solve(c, policy, k, b)
            costs[policy] = realized(c, plan, answers)[3].mean() * 1000
        samples.append([costs[r] - costs[JOINT] for r in (RISK, TOP)])
    return (
        {
            r: dict(
                zip(
                    ("low", "median", "high"),
                    np.percentile(np.asarray(samples)[:, i], [2.5, 50, 97.5]).tolist(),
                )
            )
            for i, r in enumerate((RISK, TOP))
        }
        if repeats
        else {}
    )
