"""Optional synthetic timing experiment on a previously fitted forecast."""

import argparse
import json
from dataclasses import replace
from hashlib import sha256
from pathlib import Path
from time import perf_counter

import numpy as np
import pandas as pd

from .evaluation import metrics, reveal
from .experiment import load_forecast, write_json
from .policies import JOINT, Plan, limits, solve


def dispatch(c, arrivals, durations, k, caps, window=0, max_wait=12.0, delay=0.03):
    """Dispatch arrived cases only, with at most one new booking per person per round."""
    if min(window, max_wait, delay) < 0 or window > max_wait or np.any(durations <= 0):
        raise ValueError("Check window, delay, wait limit and service times")
    started = perf_counter()
    route = np.full(len(arrivals), -1, dtype=np.int16)
    free = np.zeros(len(caps))
    left = np.array(caps)
    remaining = k
    when = np.ceil(arrivals / window) * window if window else arrivals.copy()
    wait = when - arrivals
    cost = c.auto.copy()
    # Grouping identifies the event times. Decisions below see only the current prefix.
    order = np.argsort(when, kind="stable")
    batches = np.split(order, np.flatnonzero(np.diff(when[order])) + 1)
    for indices in batches:
        now = when[indices[0]]
        if remaining <= 0:
            continue
        extra = np.maximum(0, free - now)
        valid = wait[indices, None] + extra <= max_wait
        # The common wait to this decision point is sunk for both routes.
        options = c.review[indices] + delay * (extra + durations[indices, None])
        adjusted = np.where(valid, options, c.auto[indices, None] + 1.0)
        batch = replace(
            c,
            ids=c.ids[indices],
            p=c.p[indices],
            decision=c.decision[indices],
            auto=c.auto[indices],
            review=adjusted,
        )
        pick = solve(batch, JOINT, remaining, np.minimum(left, 1))
        for local in np.flatnonzero(pick.route >= 0):
            j = pick.route[local]
            i = indices[local]
            route[i] = j
            wait[i] += extra[j]
            free[j] = now + extra[j] + durations[i]
            cost[i] = c.review[i, j]
            remaining -= 1
            left[j] -= 1
    elapsed = wait + durations * (route >= 0)
    return (
        Plan(
            "Immediate" if not window else f"{window:g} min batches",
            route,
            cost,
            caps - left,
            (perf_counter() - started) * 1000,
        ),
        wait,
        elapsed,
    )


def run(path, out, seed=42, window=5, max_wait=12, price=0.03):
    f, ceiling, _, mode, source_seed, run_id = load_forecast(path)
    if mode == "FiFAR":
        raise ValueError(
            "Use a bundled synthetic forecast for this separate simulation"
        )
    out.mkdir(exist_ok=True, parents=True)
    n = len(f.ids)
    rng = np.random.default_rng(seed)
    arrivals = np.sort(rng.uniform(0, 480, n))
    durations = rng.uniform(4, 16, n)
    k = n // 10
    caps = limits(ceiling, k)
    c = f.price()
    plans = [
        dispatch(c, arrivals, durations, k, caps, w, max_wait, price)
        for w in (0, window)
    ]
    benchmark = solve(c, JOINT, k, caps)
    plans.append((replace(benchmark, policy="Full batch · hindsight only"), None, None))
    hashes = [p.digest(c) for p, _, _ in plans]
    np.savez_compressed(
        out / "assignments.npz",
        case_id=f.ids,
        arrival=arrivals,
        duration=durations,
        routes=np.stack([p.route for p, _, _ in plans]),
        automatic=c.decision,
        hashes=hashes,
    )
    key = sha256(json.dumps(hashes).encode()).hexdigest()
    truth = reveal(f, key, mode=mode, seed=source_seed)
    rows = []
    for p, w, e in plans:
        scored = metrics(c, p, truth, k, caps)
        rows.append(
            dict(
                policy=p.policy,
                **scored,
                p95_wait=float(np.quantile(w, 0.95)) if w is not None else None,
                max_wait=float(w.max()) if w is not None else None,
                cost_with_delay=scored["actual"] + price * e.mean() * 1000
                if e is not None
                else None,
            )
        )
    write_json(
        out / "manifest.json",
        {
            "source": "Synthetic time only",
            "forecast_run": run_id,
            "seed": seed,
            "window": window,
            "max_wait": max_wait,
            "price_per_minute": price,
            "lock": key,
        },
    )
    df = pd.DataFrame(rows)
    df.to_csv(out / "timeline.csv", index=False)
    print(
        df[["policy", "reviews", "actual", "max_wait", "cost_with_delay"]].to_string(
            index=False
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--forecast", type=Path, default=Path("demo/specialized.npz"))
    parser.add_argument("--out", type=Path, default=Path("runs/timeline"))
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--window", type=float, default=5)
    parser.add_argument("--max-wait", type=float, default=12)
    parser.add_argument("--price", type=float, default=0.03)
    run(
        **{
            ("path" if k == "forecast" else k): v
            for k, v in vars(parser.parse_args()).items()
        }
    )
