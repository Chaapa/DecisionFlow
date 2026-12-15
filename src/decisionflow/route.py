"""Offline shadow routing. Accept forecasts only and emit proposed assignments."""

import argparse
import json
import math
import re
from pathlib import Path

import numpy as np

from .policies import JOINT, Forecast, solve


def _fields(value, expected, scope):
    if not isinstance(value, dict) or set(value) != set(expected):
        raise ValueError(f"{scope} must contain exactly {', '.join(expected)}")


def _number(value, name, maximum=None):
    if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
        raise ValueError(f"{name} must be a finite nonnegative number")
    if maximum is not None and value > maximum:
        raise ValueError(f"{name} must be at most {maximum}")
    return value


def _slots(value):
    if type(value) is not int or value < 0:
        raise ValueError("Slot limits must be nonnegative integers")
    return value


def _identifier(name):
    if not isinstance(name, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", name):
        raise ValueError("Use short alphanumeric IDs, dashes or underscores only")
    return name


def propose(payload):
    """Apply the shared solver with explicit per-person and total count limits."""
    _fields(payload, ("budget", "prices", "capacity", "alerts"), "Request")
    capacity, alerts = payload["capacity"], payload["alerts"]
    if not isinstance(alerts, list) or not alerts:
        raise ValueError("Expected a nonempty alerts list")
    if not isinstance(capacity, dict) or not 1 <= len(capacity) <= 32768:
        raise ValueError("Expected a nonempty analyst roster with valid route indices")
    analysts = tuple(sorted(_identifier(name) for name in capacity))
    caps = [min(_slots(capacity[name]), len(alerts)) for name in analysts]
    budget = _slots(payload["budget"])
    keys = ("miss", "false_flag", "review")
    _fields(payload["prices"], keys, "Prices")
    prices = [_number(payload["prices"][key], key) for key in keys]
    ids, risk, misses, flags = [], [], [], []
    for alert in alerts:
        _fields(alert, ("id", "risk", "errors"), "Alert")
        ids.append(_identifier(alert["id"]))
        risk.append(_number(alert["risk"], "Risk", 1))
        estimates = alert["errors"]
        _fields(estimates, analysts, "Analyst estimates")
        fn, fp = [], []
        for analyst in analysts:
            row = estimates[analyst]
            _fields(row, keys[:2], "Conditional error rates")
            fn.append(_number(row["miss"], "Miss probability", 1))
            fp.append(_number(row["false_flag"], "False flag probability", 1))
        misses.append(fn)
        flags.append(fp)

    forecast = Forecast(
        np.array(ids),
        analysts,
        np.array(risk, float),
        np.array(misses, float),
        np.array(flags, float),
    )
    costs = forecast.price(prices)
    plan = solve(costs, JOINT, budget, caps)
    routes = []
    for i, j in enumerate(plan.route):
        routes.append(
            {
                "id": ids[i],
                "proposed_route": "review" if j >= 0 else "model",
                "analyst": analysts[j] if j >= 0 else None,
                "model_action": "flag" if costs.decision[i] else "clear",
                "expected_cost": round(float(plan.expected[i]), 8),
                "expected_savings_vs_model": round(
                    float(costs.auto[i] - plan.expected[i]), 8
                ),
            }
        )
    return {
        "mode": "shadow",
        "policy": JOINT,
        "route_digest": plan.digest(costs),
        "review_limit": budget,
        "review_count": int(plan.loads.sum()),
        "loads": dict(zip(analysts, plan.loads.tolist())),
        "expected_total": round(float(plan.expected.sum()), 8),
        "expected_model_total": round(float(costs.auto.sum()), 8),
        "routes": routes,
    }


def _unique(items):
    result = dict(items)
    if len(result) != len(items):
        raise ValueError("Duplicate JSON key")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "queue", type=Path, help="Local JSON file with estimates and caps"
    )
    args = parser.parse_args()
    try:
        payload = json.loads(
            args.queue.read_text(encoding="utf-8-sig"), object_pairs_hook=_unique
        )
        print(json.dumps(propose(payload), indent=2, allow_nan=False))
    except (OSError, ValueError, OverflowError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
