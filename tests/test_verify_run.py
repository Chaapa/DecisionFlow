from pathlib import Path

import pytest

from decisionflow.experiment import DEFAULTS, load_forecast, run_pair, write_json
from decisionflow.report import paired_costs
from scripts.verify_run import verify_run


def test_replay_checks_published_tables_against_the_plans(tmp_path):
    source = Path(__file__).parents[1] / "demo/specialized.npz"
    forecast, capacity, groups, mode, _, run = load_forecast(source)
    home = tmp_path / mode.lower()
    cfg = dict(DEFAULTS, budgets=[10], bootstrap_repeats=0)
    rows = run_pair(home, forecast, capacity, groups, cfg, mode, None, False, run)
    data = rows.assign(team=mode, training=1, roster="hom")
    write_json(
        tmp_path / "manifest.json",
        {
            "source": "Synthetic demo",
            "status": "complete",
            "run_id": run,
            "pairs": 1,
            "plans": len(data),
        },
    )
    results = tmp_path / "results.parquet"
    data.to_parquet(results, index=False)
    primary = data[data.scenario.isin(["cap", "offline 0"])]
    primary.to_csv(tmp_path / "primary.csv", index=False)
    paired = tmp_path / "paired.csv"
    paired_costs(primary).to_csv(paired)
    verify_run(tmp_path)

    # A non-primary row is only cross-checked against the per-pair export.
    altered = data.copy()
    altered.loc[altered.scenario == "matched", "total"] += 1
    altered.to_parquet(results, index=False)
    with pytest.raises(ValueError, match="metrics.csv"):
        verify_run(tmp_path)
    data.to_parquet(results, index=False)
    (paired_costs(primary) + 1).to_csv(paired)
    with pytest.raises(ValueError, match="paired.csv"):
        verify_run(tmp_path)
