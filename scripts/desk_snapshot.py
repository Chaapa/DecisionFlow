"""Build the portable desk evidence from completed, verified runs."""

import json
from pathlib import Path

import numpy as np
import pandas as pd

from decisionflow.desk import generated_demo
from decisionflow.experiment import write_json
from decisionflow.policies import JOINT


def demo_models(base):
    files = generated_demo(base)
    if not files:
        raise ValueError("Expected a complete demo run for all three teams")
    models = {}
    for mode, path in files.items():
        forecast = base / "demo" / f"{mode.lower()}.npz"
        # A dependency update changes the run ID even for identical predictions.
        with (
            np.load(path, allow_pickle=False) as fresh,
            np.load(forecast, allow_pickle=False) as bundled,
        ):
            if set(fresh.files) != set(bundled.files) or any(
                not np.array_equal(fresh[k], bundled[k])
                for k in fresh.files
                if k != "run_id"
            ):
                raise ValueError(f"Different forecast data for {forecast.name}")
        models[mode.lower()] = json.loads(
            path.with_name("model.json").read_text(encoding="utf-8")
        )
    return models


def build(base=Path(".")):
    catalog = base / "demo"
    models = demo_models(base)
    source = base / "runs/fifar"
    meta = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
    cfg = meta["config"]
    if (
        meta["pairs"] != 125
        or meta["status"] != "complete"
        or cfg["prices"] != [100, 10, 1]
    ):
        raise ValueError("Expected the complete default FiFAR benchmark")
    scores = pd.read_csv(source / "primary.csv")
    pairs = scores[(scores.policy == JOINT) & (scores.percent == 10)]
    if (
        not (pairs.groupby(["team", "scenario"]).size() == 25).all()
        or len(pairs) != 250
        or set(pairs["scenario"]) != {"cap", "offline 0"}
        or set(pairs["team"]) != {1, 2, 3, 4, 5}
        or not pairs["run_id"].eq(meta["run_id"]).all()
        or pairs.duplicated(["scenario", "team", "training", "roster"]).any()
        or not pairs["violations"].eq(0).all()
    ):
        raise ValueError("Incomplete paired comparisons")
    output = {
        "run": meta["run_id"],
        "seed": cfg["seed"],
        "prices": cfg["prices"],
        "teams": [],
    }
    for team, group in pairs.groupby("team"):

        def summarize(shift, base, group=group):
            v = group[group.scenario == shift][f"actual_savings_vs_{base}"]
            return {
                "low": float(v.min()),
                "median": float(v.median()),
                "high": float(v.max()),
                "wins": int((v > 0).sum()),
                "n": len(v),
            }

        output["teams"].append(
            {
                "team": int(team),
                **{
                    base: {s: summarize(s, base) for s in ("cap", "offline 0")}
                    for base in ("risk", "top")
                },
            }
        )
    for name, model in models.items():
        write_json(catalog / (name + ".json"), model)
    write_json(catalog / "benchmark.json", output)


if __name__ == "__main__":
    build()
