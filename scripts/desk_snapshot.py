"""Build the portable desk evidence from completed, verified runs."""

import json
from pathlib import Path

import pandas as pd

from decisionflow.experiment import load_forecast, write_json
from decisionflow.policies import JOINT


def build(base=Path(".")):
    catalog = base / "demo"
    models = {}
    for forecast in catalog.glob("*.npz"):
        folder = base / "runs/demo" / forecast.stem
        generated = load_forecast(folder / "forecast.npz")
        if generated[3:] != load_forecast(forecast)[3:]:
            raise ValueError(
                f"Different source, mode, seed or run ID for {forecast.name}"
            )
        models[forecast.stem] = json.loads(
            (folder / "model.json").read_text(encoding="utf-8")
        )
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
