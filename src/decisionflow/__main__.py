"""Run a reproducible local experiment without any service calls."""

import argparse
import json
import platform
from hashlib import sha256
from importlib.metadata import version
from pathlib import Path
from time import perf_counter

import numpy as np
import pandas as pd
import yaml

from .data import (
    ARCHIVE_SHA256,
    MODES,
    NAMES,
    demo_events,
    demo_queue,
    fifar_events,
    fifar_queue,
    fifar_roster,
)
from .experiment import DEFAULTS, run_pair, write_json
from .models import fit


def configure(args):
    cfg = DEFAULTS.copy()
    if args.command == "benchmark":
        cfg.update(yaml.safe_load(args.config.read_text(encoding="utf-8")))
        if (
            set(cfg)
            - set(DEFAULTS)
            - {"teams", "training_scenarios", "capacity_scenarios"}
        ):
            raise ValueError("Unknown configuration key")
    else:
        cfg.update(seed=args.seed, modes=args.modes)
    if len(set(cfg["budgets"])) != len(cfg["budgets"]) or len(
        set(cfg["random_seeds"])
    ) != len(cfg["random_seeds"]):
        raise ValueError("Use distinct budgets and seeds")
    if len(cfg["prices"]) != 3 or not all(
        isinstance(p, (float, int)) and p >= 0 and np.isfinite(p) for p in cfg["prices"]
    ):
        raise ValueError("Set three finite non-negative prices")
    if 10 not in cfg["budgets"] or not all(
        isinstance(p, int) and 0 <= p <= 100 for p in cfg["budgets"]
    ):
        raise ValueError("Include 10 in an integer budget grid in [0,100]")
    if not cfg["random_seeds"] or cfg["bootstrap_repeats"] < 0:
        raise ValueError("Check seed list and number of bootstrap resamples")
    if args.repeats is not None and args.repeats < 0:
        raise ValueError("Negative bootstrap count")
    if args.repeats is not None:
        cfg["bootstrap_repeats"] = args.repeats
    return cfg


def choose(cfg, name, options):
    selected = cfg.get(name, "all")
    if selected == "all":
        return list(options)
    if (
        not isinstance(selected, list)
        or not selected
        or len(set(selected)) != len(selected)
        or not set(selected).issubset(options)
    ):
        raise ValueError(f"Invalid values for {name}")
    return selected


def execute(args):
    started = perf_counter()
    cfg = configure(args)
    out = args.out
    out.mkdir(exist_ok=True, parents=True)
    root = args.data if args.command == "benchmark" else None
    seed = cfg["seed"]
    path = Path(__file__).parent
    code = sha256(
        b"".join(
            (path / name).read_text(encoding="utf-8").encode()
            for name in (
                "data.py",
                "models.py",
                "policies.py",
                "experiment.py",
                "evaluation.py",
                "__main__.py",
            )
        )
    ).hexdigest()
    manifest = {
        "config": cfg,
        "code_sha256": code,
        "python": platform.python_version(),
        "packages": {
            p: version(p)
            for p in [
                "numpy",
                "pandas",
                "scipy",
                "pyarrow",
                "scikit-learn",
                "ortools",
                "streamlit",
                "decisionflow",
            ]
        },
    }
    if root:
        archive = root.parent / "FiFAR.zip"
        if archive.is_file():
            with archive.open("rb") as f:
                import hashlib

                if hashlib.file_digest(f, "sha256").hexdigest() != ARCHIVE_SHA256:
                    raise ValueError("Unexpected FiFAR release. Check the v1 archive.")
        manifest.update(
            source="FiFAR v1",
            data_root=str(root.resolve()),
            doi="10.6084/m9.figshare.28351172.v1",
            archive_verified=archive.is_file(),
            expected_sha256=ARCHIVE_SHA256,
        )
        queue = fifar_queue(root)
        teams = choose(cfg, "teams", range(1, 6))
        shuffles = choose(cfg, "training_scenarios", range(1, 6))
        capacities = choose(
            cfg, "capacity_scenarios", ["hom", "var_1", "var_2", "var_3", "var_4"]
        )
    else:
        manifest.update(source="Synthetic demo", generator="v1")
        queue = demo_queue(seed)
        teams, shuffles, capacities = args.modes, [1], ["hom"]
    run_id = sha256(
        json.dumps(
            {k: v for k, v in manifest.items() if k != "data_root"}, sort_keys=True
        ).encode()
    ).hexdigest()[:10]
    manifest.update(run_id=run_id, status="routing")
    write_json(out / "manifest.json", manifest)
    groups = queue.audit.loc[queue.test.index].astype(str).to_numpy()
    results = []
    risk = previous = None
    for team in teams:
        mode = "FiFAR" if root else team
        experts = fifar_roster(root, team, "hom", queue)[0] if root else NAMES
        for shuffle in shuffles:
            events = (
                fifar_events(root, team, shuffle, queue, experts)
                if root
                else demo_events(queue, seed, team)
            )
            truth = events.loc[
                queue.features.index[queue.features.month < 7], "fraud_bool"
            ].to_numpy()
            if risk is not None and not np.array_equal(truth, previous):
                raise ValueError("Historical labels changed across scenarios")
            forecast, info = fit(queue, events, experts, seed, cfg["prices"], risk)
            previous = truth
            risk = (forecast.p, info["risk"])
            home = (
                out / f"team_{team}" / f"shuffle_{shuffle}"
                if root
                else out / team.lower()
            )
            home.mkdir(parents=True, exist_ok=True)
            write_json(home / "model.json", info)
            for scenario in capacities:
                folder = home / scenario if root else home
                capacity = (
                    fifar_roster(root, team, scenario, queue)[1]
                    if root
                    else np.array([125, 110, 95, 90, 80])
                )
                stress = shuffle == shuffles[0] and scenario == capacities[0]
                print(
                    f"{run_id}  {team} / {shuffle} / {scenario}  {perf_counter() - started:.1f}s",
                    flush=True,
                )
                df = run_pair(
                    folder, forecast, capacity, groups, cfg, mode, root, stress, run_id
                )
                results.append(df.assign(team=team, training=shuffle, roster=scenario))
    all_rows = pd.concat(results, ignore_index=True)
    all_rows.to_parquet(out / "results.parquet", index=False)
    primary = all_rows[
        (all_rows.percent == 10) & all_rows.scenario.isin(["cap", "offline 0"])
    ]
    primary.to_csv(out / "primary.csv", index=False)
    manifest.update(
        status="reporting",
        seconds=perf_counter() - started,
        pairs=len(results),
        quota_violations=int(all_rows.violations.sum()),
        plans=len(all_rows),
    )
    write_json(out / "manifest.json", manifest)
    from .report import generate

    generate(out)
    manifest.update(status="complete", seconds=perf_counter() - started)
    write_json(out / "manifest.json", manifest)
    print(
        f"Completed {run_id} in {perf_counter() - started:.1f}s. See {out / 'report.md'}"
    )


def main():
    parser = argparse.ArgumentParser(prog="decisionflow")
    commands = parser.add_subparsers(dest="command", required=True)
    demo = commands.add_parser("demo")
    demo.add_argument("--seed", type=int, default=42)
    demo.add_argument("--modes", nargs="+", choices=MODES, default=list(MODES))
    bench = commands.add_parser("benchmark")
    bench.add_argument("--data", type=Path, required=True)
    bench.add_argument("--config", type=Path, default=Path("configs/main.yaml"))
    for p, name in ((demo, "demo"), (bench, "fifar")):
        p.add_argument("--out", type=Path, default=Path("runs") / name)
        p.add_argument(
            "--repeats", type=int, help="Bootstrap repeats, use 0 for a smoke test"
        )
    rep = commands.add_parser("report")
    rep.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "report":
        from .report import generate

        generate(args.out)
    else:
        execute(args)


if __name__ == "__main__":
    main()
