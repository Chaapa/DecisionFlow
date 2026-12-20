"""Safe view model for the local Streamlit component."""

import json
from pathlib import Path
from zipfile import BadZipFile

import numpy as np

from .data import FIELDS, MODES
from .evaluation import Outcomes, metrics, realized, reveal
from .experiment import load_forecast
from .models import DESK_MODELS, calibration, quality
from .monthly import STAGES, monthly_candidates, monthly_forecasts, monthly_results
from .palette import PALETTE
from .performance import (
    budget_metrics,
    enrich,
    forecast_metrics,
    forecast_totals,
    pool_tests,
)
from .policies import (
    AUTO,
    GREEDY,
    JOINT,
    POLICIES,
    TOP,
    Forecast,
    Plan,
    example,
    limits,
    next_slot,
    solve,
)


def evidence(path, root):
    """Read the exact fitted-model summary beside a run or its bundled copy."""
    file = Path(path)
    model = file.parent.parent / "model.json" if root else file.parent / "model.json"
    if not model.is_file():
        model = file.with_suffix(".json")
    if not model.is_file():
        return None
    raw = json.loads(model.read_text(encoding="utf-8"))
    return {
        "splits": raw["splits"],
        "risk": raw["risk"]["selected"],
        "experts": {
            key: info["selected"] for key, info in raw["expert_errors"].items()
        },
        "fields": list(FIELDS)
        if root
        else ["velocity", "mismatch", "depth", "model_score", "segment"],
    }


def tutorial():
    c = example()
    return [
        {"rule": name, "routes": p.route.tolist(), "total": float(p.expected.sum())}
        for name, p in [
            ("No reviews", solve(c, AUTO, 0, [1, 1])),
            ("One review", solve(c, JOINT, 1, [1, 1])),
            ("Greedy · two reviews", solve(c, GREEDY, 2, [1, 1])),
            ("Joint · two reviews", solve(c, JOINT, 2, [1, 1])),
            ("Analyst 1 offline", solve(c, JOINT, 2, [0, 1])),
        ]
    ]


def generated_demo(base):
    """Return a complete set of matching synthetic forecasts or None."""
    run = base / "runs/demo"
    files = {m: run / m.lower() / "forecast.npz" for m in MODES}
    manifest = run / "manifest.json"
    try:
        info = json.loads(manifest.read_text(encoding="utf-8"))
        if info["status"] != "complete" or not set(MODES).issubset(
            info["config"]["modes"]
        ):
            return None
        for mode, file in files.items():
            _, _, _, saved_mode, seed, run_id = load_forecast(file)
            if (saved_mode, seed, run_id) != (
                mode,
                info["config"]["seed"],
                info["run_id"],
            ):
                return None
    except (OSError, EOFError, BadZipFile, ValueError, KeyError, TypeError):
        # A local generation may have stopped midway through writing a file.
        return None
    return files


def available(base):
    """Use one synthetic cohort across all team scenarios, even after a partial run."""
    files = generated_demo(base) or {
        m: base / "demo" / f"{m.lower()}.npz" for m in MODES
    }
    return {mode: (file, None) for mode, file in files.items()}


def joined_forecast(months):
    if len(months) == 1:
        return months[0]
    return Forecast(
        np.concatenate([m.ids for m in months]),
        months[0].experts,
        *(
            np.concatenate([getattr(m, key) for m in months])
            for key in ("p", "fn", "fp")
        ),
    )


def joined_plan(costs, rule, monthly_k, caps, seed):
    """Solve each queue separately. Neither slots nor applications move between months."""
    plans = [solve(c, rule, monthly_k, caps, seed) for c in costs]
    if len(plans) == 1:
        return plans[0]
    return Plan(
        rule,
        np.concatenate([p.route for p in plans]),
        np.concatenate([p.expected for p in plans]),
        np.sum([p.loads for p in plans], axis=0),
        sum(p.ms for p in plans),
    )


def joined_outcomes(months, digest, root, mode, seed, start):
    results = [
        reveal(f, digest, root=root, mode=mode, seed=seed, month=i)
        for i, f in enumerate(months, start)
    ]
    if len(results) == 1:
        return results[0]
    return Outcomes(
        np.concatenate([r.ids for r in results]),
        results[0].experts,
        np.concatenate([r.y for r in results]),
        np.concatenate([r.decisions for r in results]),
    )


def compare_teams(files, data):
    """Hold the cases, policy, budget and per-analyst quotas fixed across skill profiles."""
    rows = {}
    policy = data["policy"]
    for file in files:
        f, _, _, mode, seed, run_id = load_forecast(file)
        months = (f,)
        if data["month"] != 5 or data["endMonth"] != 5 or data["modelChoice"] != "auto":
            periods, _ = monthly_forecasts(file, f, mode, seed, data["modelChoice"])
            months = periods[data["month"] - 1 : data["endMonth"]]
            f = joined_forecast(months)
        if (
            run_id != data["run"]
            or seed != data["seed"]
            or f.ids.tolist() != data["ids"]
            or list(f.experts) != data["experts"]
            or mode not in MODES
        ):
            raise ValueError(
                "Team scenarios must use a single synthetic queue and roster"
            )
        if mode == data["mode"]:
            rows[mode] = data["counts"][policy]
            continue
        c = f.price(data["prices"])
        caps = np.asarray(data["limits"])
        plan = joined_plan(
            [m.price(data["prices"]) for m in months],
            policy,
            data["monthlyK"],
            caps // len(months),
            seed,
        )
        if data["shown"]:
            out = joined_outcomes(
                months, plan.digest(c), None, mode, seed, data["month"]
            )
            rows[mode] = metrics(c, plan, out, data["k"], caps)
        else:
            automated = solve(c, AUTO, 0, np.zeros_like(caps), seed)
            rows[mode] = forecast_metrics(c, {AUTO: automated, policy: plan}, f)[policy]
    return rows


def view(
    path,
    root,
    budget=10,
    prices=(100, 10, 1),
    offline=-1,
    half=False,
    policy=JOINT,
    baseline=TOP,
    show=False,
    month=5,
    with_history=False,
    end_month=None,
    risk_model="auto",
):
    f, ceiling, _, mode, seed, run_id = load_forecast(path)
    if end_month is None:
        end_month = month
    if (
        type(month) is not int
        or type(end_month) is not int
        or not 1 <= month <= end_month <= len(STAGES)
    ):
        raise ValueError(
            f"Choose an ordered range of months between 1 and {len(STAGES)}"
        )
    if risk_model != "auto" and (risk_model not in DESK_MODELS or root is not None):
        raise ValueError("Choose a supported synthetic risk model")
    training = evidence(path, root)
    winner = training["risk"] if training else None
    active_model = winner
    selected = (f,)
    if month != 5 or end_month != 5 or (show and with_history) or risk_model != "auto":
        candidates, calibration_mask, report = monthly_candidates(path, f, mode, seed)
        winner = report["selected"]
        active_model = winner if risk_model == "auto" else risk_model
        if training:
            training["risk"] = active_model
        sequence = candidates[active_model]
        selected = sequence[month - 1 : end_month]
        f = joined_forecast(selected)
    c = f.price(prices)
    costs = [m.price(prices) for m in selected]
    periods = len(selected)
    n = len(f.ids)
    size = len(selected[0].ids)
    monthly_k = size * budget // 100
    k = monthly_k * periods

    def caps(pct):
        b = limits(ceiling, size * pct // 100)
        if half:
            b = limits(b, int(b.sum()) // 2)
        if offline >= 0:
            b[offline] = 0
        return b

    b = caps(budget)
    active = ceiling.copy()
    if offline >= 0:
        active[offline] = 0
    plans = {rule: joined_plan(costs, rule, monthly_k, b, seed) for rule in POLICIES}
    a, ref = plans[policy], plans[baseline]
    full = (
        joined_plan(costs, policy, monthly_k, limits(ceiling, monthly_k), seed)
        if offline >= 0 or half
        else a
    )
    # Value of one extra slot, allocated to a single month with the highest estimated gain.
    gains = [next_slot(part, monthly_k, b, active) for part in costs]
    general = max(g for g, _ in gains)
    extras = {name: max(e[name] for _, e in gains) for name in gains[0][1]}
    # Every curve uses the same quota schedule, including outage and half shift.
    quotas = {pct: caps(pct) for pct in range(41)}
    grid = list(quotas)
    curves = {
        rule: [
            plans[rule]
            if pct == budget
            else joined_plan(costs, rule, size * pct // 100, quotas[pct], seed)
            for pct in grid
        ]
        for rule in POLICIES
    }
    digest = a.digest(c)
    data = {
        "ids": f.ids.tolist(),
        "experts": list(f.experts),
        "mode": mode,
        "seed": seed,
        "run": run_id,
        "k": k,
        "threshold": c.threshold,
        "prices": list(prices),
        "budget": budget,
        "month": month,
        "stage": STAGES[month - 1]
        if STAGES[month - 1] == STAGES[end_month - 1]
        else "Mixed",
        "endMonth": end_month,
        "monthlyK": monthly_k,
        "monthSize": size,
        "fullLimits": (limits(ceiling, monthly_k) * periods).tolist(),
        "halfLimits": (
            limits(limits(ceiling, monthly_k), min(monthly_k, int(ceiling.sum())) // 2)
            * periods
        ).tolist(),
        "half": half,
        "offline": offline,
        "policy": policy,
        "baseline": baseline,
        "shown": show,
        "colors": PALETTE,
        "training": training,
        "riskModel": active_model,
        "modelChoice": risk_model,
        "validationWinner": winner,
        "fnRisk": f.fn.round(6).tolist(),
        "fpRisk": f.fp.round(6).tolist(),
        "estimatedCurves": {},
        "predicted": forecast_metrics(c, plans, f),
        "estimatedSavings": (ref.expected - a.expected).round(7).tolist(),
        "planned": a.expected.round(7).tolist(),
        "changed": int(np.count_nonzero(a.route != ref.route)),
        "referenceLoads": ref.loads.tolist(),
        "shiftChanges": int(np.count_nonzero(a.route != full.route)),
        "movement": {
            name: int(np.count_nonzero(p.route != ref.route))
            for name, p in plans.items()
        },
        "ceiling": (ceiling * periods).tolist(),
        "policies": list(POLICIES),
        "limits": (b * periods).tolist(),
        "loads": a.loads.tolist(),
        "routes": a.route.tolist(),
        "compare": ref.route.tolist(),
        "full": full.route.tolist(),
        "risk": f.p.round(7).tolist(),
        "decision": c.decision.astype(int).tolist(),
        "auto": c.auto.round(5).tolist(),
        "review": c.review.round(5).tolist(),
        "extra": extras,
        "general": general,
        "grid": grid,
        "digest": digest,
        "tutorial": tutorial(),
        "counts": {},
        "curves": {},
    }
    # Lock each alternative on the same applications with the same monthly limits.
    # Only the risk scores change. The reviewer error models stay fixed.
    if show and with_history:
        data["errorCurves"] = {
            name: [forecast_totals(c, plan, f) for plan in curves[name]]
            for name in (policy, baseline)
        }
        alternatives = {}
        for name, series in candidates.items():
            window = series[month - 1 : end_month]
            alt = joined_forecast(window)
            plan = (
                a
                if name == active_model
                else joined_plan(
                    [m.price(prices) for m in window], policy, monthly_k, b, seed
                )
            )
            alternatives[name] = (alt, plan)
    out = joined_outcomes(selected, digest, root, mode, seed, month) if show else None
    if show:
        data["budgetCounts"] = {}
    for name, p in plans.items():
        data["counts"][name] = (
            metrics(c, p, out, k, b * periods) if show else data["predicted"][name]
        )
    for name, points in curves.items():
        data["estimatedCurves"][name] = [
            float(p.expected.mean() * 1000) for p in points
        ]
        if show:
            scored = [realized(c, p, out) for p in points]
            data["curves"][name] = [
                float(cost.mean() * 1000) for _, _, _, cost in scored
            ]
            data["budgetCounts"][name] = {
                "fn": [int(fn.sum()) for _, fn, _, _ in scored],
                "fp": [int(fp.sum()) for _, _, fp, _ in scored],
                "reviews": [int(p.loads.sum()) for p in points],
            }
        else:
            data["curves"][name] = data["estimatedCurves"][name]
    if show:
        enrich(data["counts"], n, int(out.y.sum()), prices[2])
        budget_metrics(data, n, int(out.y.sum()), prices[2])
        if with_history:
            data["modelComparison"] = {}
            for name, (alt, plan) in alternatives.items():
                scores = report["selection"][name]
                result = metrics(alt.price(prices), plan, out, k, b * periods)
                data["modelComparison"][name] = {
                    "validation": {
                        k: scores[k] for k in ("n", "brier", "pr_auc", "cost_per_alert")
                    },
                    "quality": quality(out.y, alt.p),
                    "predictedFraud": float(alt.p.sum()),
                    "predictedCost": float(plan.expected.sum()),
                    "total": result["total"],
                    "reviews": result["reviews"],
                    "fn": result["fn"],
                    "fp": result["fp"],
                }
            data["months"] = monthly_results(
                sequence, calibration_mask, data, plans, out
            )
            data["testTotals"] = pool_tests(data["months"], prices[2])
            if month <= 4 <= end_month:
                data["calibrationCases"] = np.concatenate(
                    [
                        calibration_mask if i == 4 else np.zeros(size, bool)
                        for i in range(month, end_month + 1)
                    ]
                ).tolist()
        data["reliability"] = calibration(out.y, f.p)
        data["quality"] = quality(out.y, f.p)
        data["meanRisk"] = float(f.p.mean())
        data["baselineChoice"] = realized(c, ref, out)[0].tolist()
        action, fn, fp, cost = realized(c, a, out)
        data.update(
            label=out.y.astype(int).tolist(),
            choice=action.tolist(),
            miss=fn.tolist(),
            falseFlag=fp.tolist(),
            cost=cost.tolist(),
            baseCost=realized(c, ref, out)[3].tolist(),
        )
    return data
