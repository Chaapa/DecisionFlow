"""Retrospective diagnostics for the eight synthetic cohorts, with fixed fits."""

import json
from functools import lru_cache
from pathlib import Path

import numpy as np

from .data import FIRST_TEST, LAST_MONTH, MODES, NAMES, demo_events, demo_queue
from .evaluation import Outcomes, metrics, realized, reveal
from .models import fit, fit_risk_candidates, quality
from .performance import enrich, forecast_metrics
from .policies import POLICIES, Forecast, Plan, solve

STAGES = ("Training", "Training", "Training", "Validation") + ("Test",) * (
    LAST_MONTH - FIRST_TEST + 1
)


@lru_cache(maxsize=6)
def _fit_months(mode, seed, size, selection_prices):
    queue = demo_queue(seed, size, extended=True)
    events = demo_events(queue, seed, mode)
    risks, report = fit_risk_candidates(
        queue, events, seed, selection_prices, score_all=True, desk=True
    )
    scored, _ = fit(
        queue,
        events,
        NAMES,
        seed,
        selection_prices,
        risk=(risks[report["selected"]], report),
        score_all=True,
    )
    sequences = {name: [] for name in risks}
    for month in range(1, LAST_MONTH + 1):
        mask = queue.features.month.to_numpy() == month + 2
        ids, fn, fp = scored.ids[mask], scored.fn[mask], scored.fp[mask]
        for name, risk in risks.items():
            sequences[name].append(Forecast(ids, scored.experts, risk[mask], fn, fp))
    cal = np.isin(sequences[report["selected"]][3].ids, queue.split()["calibrate"])
    return {name: tuple(seq) for name, seq in sequences.items()}, cal, report


def monthly_candidates(path, test, mode, seed):
    if mode not in MODES:
        raise ValueError("Monthly diagnostics require synthetic forecasts")
    # Price controls change the routing, never the original model selection.
    manifest = Path(path).parent.parent / "manifest.json"
    prices = (100, 10, 1)
    if Path(path).name == "forecast.npz" and manifest.is_file():
        prices = tuple(
            json.loads(manifest.read_text(encoding="utf-8"))["config"]["prices"]
        )
    candidates, cal, report = _fit_months(mode, seed, len(test.ids), prices)
    winner = report["selected"]
    sequence = candidates[winner]
    final = sequence[FIRST_TEST - 1]
    if (
        final.experts != test.experts
        or not np.array_equal(final.ids, test.ids)
        or any(
            not np.allclose(getattr(final, k), getattr(test, k), atol=1e-8, rtol=1e-7)
            for k in ("p", "fn", "fp")
        )
    ):
        raise ValueError(
            "Historical scores do not reproduce the saved month 5 forecast"
        )
    # Always use the exact bundled fifth-month predictions for the independent test.
    exact = (*sequence[: FIRST_TEST - 1], test, *sequence[FIRST_TEST:])
    return {**candidates, winner: exact}, cal, report


def monthly_forecasts(path, test, mode, seed, risk_model="auto"):
    candidates, cal, report = monthly_candidates(path, test, mode, seed)
    key = report["selected"] if risk_model == "auto" else risk_model
    return candidates[key], cal


def diagnostic_group(f, y, mask, label):
    return {
        "label": label,
        "meanRisk": float(f.p[mask].mean()),
        **quality(y[mask], f.p[mask]),
    }


def weekly_results(month, f, c, plans, outcome):
    """Four consecutive slices of the frozen monthly decisions, in queue order."""
    scored = {name: realized(c, plan, outcome) for name, plan in plans.items()}
    for week, idx in enumerate(np.array_split(np.arange(len(c.ids)), 4), 1):
        q = quality(outcome.y[idx], c.p[idx])
        counts = {}
        for name, plan in plans.items():
            _, fn, fp, cost = scored[name]
            counts[name] = {
                "fn": int(fn[idx].sum()),
                "fp": int(fp[idx].sum()),
                "reviews": int((plan.route[idx] >= 0).sum()),
                "expected": float(plan.expected[idx].mean() * 1000),
                "actual": float(cost[idx].mean() * 1000),
            }
        enrich(counts, len(idx), q["positives"], float(c.fee[0]))
        yield {
            "month": month,
            "week": week,
            "stage": STAGES[month - 1],
            "quality": q,
            "meanRisk": float(c.p[idx].mean()),
            "predicted": forecast_metrics(c, plans, f, idx),
            "counts": counts,
        }


def selected_slice(plans, outcome, idx, n_experts):
    """Recover one month's locked routes from a selected range."""
    selected = {}
    for name, p in plans.items():
        route = p.route[idx]
        loads = np.bincount(route[route >= 0], minlength=n_experts)
        selected[name] = Plan(name, route, p.expected[idx], loads, p.ms)
    return selected, Outcomes(
        outcome.ids[idx], outcome.experts, outcome.y[idx], outcome.decisions[idx]
    )


def monthly_results(sequence, calibration_mask, data, selected_plans, selected_outcome):
    """Solve every policy under the same current limits, then score each complete cohort."""
    results = []
    for month, f in enumerate(sequence, 1):
        c = f.price(data["prices"])
        budget, quotas, seed = (
            data["monthlyK"],
            np.asarray(data["limits"]) // (data["endMonth"] - data["month"] + 1),
            data["seed"],
        )
        active = data["month"] <= month <= data["endMonth"]
        if active:
            start = (month - data["month"]) * len(f.ids)
            plans, outcome = selected_slice(
                selected_plans,
                selected_outcome,
                slice(start, start + len(f.ids)),
                len(f.experts),
            )
        else:
            plans = {name: solve(c, name, budget, quotas, seed) for name in POLICIES}
        digest = plans[data["policy"]].digest(c)
        if not active:
            outcome = reveal(f, digest, mode=data["mode"], seed=seed, month=month)
        counts = {}
        for name, plan in plans.items():
            row = metrics(c, plan, outcome, budget, quotas)
            counts[name] = {
                k: row[k]
                for k in ("actual", "expected", "reviews", "fn", "fp", "violations")
            }
        entry = {
            "month": month,
            "stage": STAGES[month - 1],
            "digest": digest,
            "meanRisk": float(f.p.mean()),
            "predicted": forecast_metrics(c, plans, f),
            "quality": quality(outcome.y, f.p),
            "counts": counts,
        }
        enrich(counts, len(f.ids), entry["quality"]["positives"], data["prices"][2])
        if active:
            entry["weeks"] = list(weekly_results(month, f, c, plans, outcome))
        if month == 4:
            entry["validation"] = [
                diagnostic_group(f, outcome.y, mask, label)
                for mask, label in (
                    (calibration_mask, "Calibration"),
                    (~calibration_mask, "Model selection"),
                )
            ]
        results.append(entry)
    return results
