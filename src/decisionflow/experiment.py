"""Plan first, persist the lock, then score against the same cases."""

import json
from dataclasses import dataclass, replace
from hashlib import sha256

import numpy as np
import pandas as pd
from scipy.special import expit, logit

from .evaluation import audit, detail, metrics, paired_bootstrap, reveal
from .models import calibration, quality
from .policies import (
    AUTO,
    JOINT,
    POLICIES,
    RANDOM,
    RISK,
    TOP,
    Forecast,
    limits,
    next_slot,
    solve,
)

DEFAULTS = {
    "seed": 42,
    "budgets": [0, 1, 5, 10, 20, 40],
    "prices": [100, 10, 1],
    "random_seeds": [42, 137, 901],
    "bootstrap_repeats": 200,
    "primary": "10% cap, joint vs cost at risk and top risk, full shift and first analyst offline (lost slots)",
}


def write_json(path, value):
    path.write_text(
        json.dumps(value, indent=2, allow_nan=False, default=lambda v: v.item()),
        encoding="utf-8",
    )


def save_forecast(path, f, capacity, groups, mode, seed, run_id):
    np.savez_compressed(
        path,
        ids=f.ids,
        experts=np.array(f.experts),
        p=f.p,
        fn=f.fn,
        fp=f.fp,
        capacity=capacity,
        groups=np.asarray(groups, str),
        mode=mode,
        seed=seed,
        run_id=run_id,
    )


def load_forecast(path):
    with np.load(path, allow_pickle=False) as d:
        return (
            Forecast(d["ids"], tuple(d["experts"].tolist()), d["p"], d["fn"], d["fp"]),
            d["capacity"],
            d["groups"],
            str(d["mode"]),
            int(d["seed"]),
            str(d["run_id"]),
        )


@dataclass
class Entry:
    scenario: str
    percent: int
    seed: int
    k: int
    caps: np.ndarray
    c: object
    plan: object
    digest: str


def scenarios(f, capacity, config, *, stress, author):
    prices = config["prices"]
    seeds = config["random_seeds"]
    n = len(f.ids)
    base = f.price(prices)
    entries = []

    def add(name, pct, c, k, b, *, exact=False, policies=POLICIES):
        plans = {}
        for policy in policies:
            if exact and policy == AUTO:
                continue
            for seed in seeds if policy == RANDOM else [config["seed"]]:
                plan = solve(c, policy, k, b, seed, exact=exact)
                entries.append(Entry(name, pct, seed, k, b, c, plan, plan.digest(c)))
                plans[policy] = plan
        return plans

    def mean(q):
        return np.broadcast_to(q.mean(axis=1, keepdims=True), q.shape)

    pooled = replace(f, fn=mean(f.fn), fp=mean(f.fp)).price(prices)
    for pct in config["budgets"]:
        k = n * pct // 100
        b = limits(capacity, k)
        plans = add("cap", pct, base, k, b)
        matched = int(plans[JOINT].loads.sum())
        add("matched", pct, base, matched, b, exact=True)
        add("team mean", pct, pooled, k, b, policies=(JOINT,))
    k = n // 10
    b = limits(capacity, k)
    for j in range(len(capacity) if stress else 1):
        loss = b.copy()
        loss[j] = 0
        add(f"offline {j}", 10, base, k, loss)
        if stress:
            left = capacity.copy()
            left[j] = 0
            add(f"redistribute {j}", 10, base, k, limits(left, k))
    if author:
        # Keep the published loss scale separate from the DecisionFlow price grid.
        paper = f.price((1.0, 0.057, 0.0))
        add(
            "published loss",
            100 * int(capacity.sum()) / n,
            paper,
            int(capacity.sum()),
            capacity,
            exact=True,
        )
        add("paper classifier", 0, paper, 0, capacity, policies=(AUTO,))
        reject = replace(paper, decision=np.ones(n, dtype=bool), auto=(1 - f.p) * 0.057)
        add("paper reject all", 0, reject, 0, capacity, policies=(AUTO,))
        add(
            "published quotas",
            100 * int(capacity.sum()) / n,
            base,
            int(capacity.sum()),
            capacity,
            exact=True,
        )
    if stress:
        for miss in [10, 25, 50, 100, 200, 500]:
            add(f"FN {miss}", 10, f.price((miss, *prices[1:])), k, b)

        def distort(x, scale=1, offset=0):
            return expit(scale * logit(np.clip(x, 1e-8, 1 - 1e-8)) + offset)

        for offset in (-2, -1, -0.5, 0.5, 1, 2):
            add(
                f"risk logit {offset:+g}",
                10,
                replace(f, p=distort(f.p, offset=offset)).price(prices),
                k,
                b,
            )
        for scale in (0.25, 0.5, 1.5, 2, 4):
            add(
                f"error logits x{scale}",
                10,
                replace(f, fn=distort(f.fn, scale), fp=distort(f.fp, scale)).price(
                    prices
                ),
                k,
                b,
            )
    return entries


def freeze(path, entries):
    """Row i in the archive corresponds to row i of the scenario metrics."""
    ids = entries[0].c.ids
    digests = np.array([e.digest for e in entries])
    key = sha256(digests.tobytes()).hexdigest()
    np.savez_compressed(
        path,
        case_id=ids,
        experts=np.asarray(entries[0].c.experts),
        routes=np.stack([e.plan.route for e in entries]),
        automatic=np.stack([e.c.decision for e in entries]),
        hashes=digests,
        lock=key,
        policy=np.array([e.plan.policy for e in entries]),
        scenario=np.array([e.scenario for e in entries]),
        percent=np.array([e.percent for e in entries]),
        seed=np.array([e.seed for e in entries]),
        limits=np.stack([e.caps for e in entries]),
        budget=np.array([e.k for e in entries]),
    )
    return key


def run_pair(folder, f, capacity, groups, cfg, mode, root, stress, run_id):
    folder.mkdir(parents=True, exist_ok=True)
    save_forecast(
        folder / "forecast.npz", f, capacity, groups, mode, cfg["seed"], run_id
    )
    entries = scenarios(f, capacity, cfg, stress=stress, author=root is not None)
    lock = freeze(folder / "assignments.npz", entries)
    out = reveal(f, lock, root=root, mode=mode, seed=cfg["seed"])
    rows = []
    details = []
    audits = []
    for i, e in enumerate(entries):
        c, plan = e.c, e.plan
        row = dict(
            index=i,
            run_id=run_id,
            scenario=e.scenario,
            percent=e.percent,
            policy=plan.policy,
            seed=e.seed,
            budget=e.k,
            capacity=int(e.caps.sum()),
            threshold=c.threshold,
            miss_price=c.miss,
            flag_price=c.flag,
            review_price=c.fee[0],
            sha256=e.digest,
            limits=",".join(map(str, e.caps)),
            loads=",".join(map(str, plan.loads)),
            **metrics(c, plan, out, e.k, e.caps),
        )
        rows.append(row)
        if (
            stress
            and e.percent == 10
            and e.scenario in ("cap", "offline 0")
            and (plan.policy != RANDOM or e.seed == cfg["random_seeds"][0])
        ):
            details.append(detail(c, plan, out).assign(scenario=e.scenario))
            for a in audit(c, plan, out, groups):
                audits.append(dict(**a, scenario=e.scenario, policy=plan.policy))
    df = pd.DataFrame(rows)
    for metric in ("actual", "expected"):
        for policy, short in ((TOP, "top"), (RISK, "risk")):
            base = (
                df[df.policy == policy]
                .set_index(["scenario", "percent"])[metric]
                .to_dict()
            )
            df[f"{metric}_savings_vs_{short}"] = [
                base.get(("cap" if s == "team mean" else s, p), np.nan) - v
                for s, p, v in zip(df.scenario, df.percent, df[metric])
            ]
    df.to_csv(folder / "metrics.csv", index=False)
    if stress:
        pd.concat(details).to_parquet(folder / "decisions.parquet", index=False)
        pd.DataFrame(audits).to_csv(folder / "audit.csv", index=False)
        k = len(f.ids) // 10
        general, extra = next_slot(
            f.price(cfg["prices"]), k, limits(capacity, k), capacity
        )
        diag = {
            "lock": lock,
            "experts": f.experts,
            "heldout_risk": quality(out.y, f.p),
            "calibration": calibration(out.y, f.p),
            "extra_global": general,
            "extra_personal": extra,
            "intervals": {
                s: paired_bootstrap(
                    f,
                    out,
                    cfg["prices"],
                    capacity,
                    cfg["bootstrap_repeats"],
                    cfg["seed"],
                    offline,
                )
                for s, offline in (("cap", False), ("offline 0", True))
            },
        }
        write_json(folder / "diagnostics.json", diag)
    return df
