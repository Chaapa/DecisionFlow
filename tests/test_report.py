from pathlib import Path

import pandas as pd
import pytest

from decisionflow.policies import GREEDY, JOINT, RISK, TOP
from decisionflow.report import paired_costs, savings_table

CSV = Path(__file__).resolve().parents[1] / "docs" / "fifar" / "paired.csv"


def test_public_comparison_matches_readme():
    pairs = pd.read_csv(CSV).set_index(["scenario", "team", "training", "roster"])
    assert pairs.index.is_unique and len(pairs) == 250
    summary = savings_table(pairs).set_index(["Shift", "Baseline"])
    for baseline, lower, equal, median in (
        (TOP, 125, 0, 424.05),
        (RISK, 120, 0, 125.65),
        (GREEDY, 65, 2, 2.24),
    ):
        result = summary.loc[("cap", baseline)]
        assert (result["Lower"], result["Equal"], result["Higher"]) == (
            lower,
            equal,
            125 - lower - equal,
        )
        assert round(result["Median saved"], 2) == median


def test_pairing_uses_shift_team_log_and_roster():
    keys = ["scenario", "team", "training", "roster"]
    costs = pd.read_csv(CSV)
    rows = costs.melt(id_vars=keys, var_name="policy", value_name="actual")
    paired = paired_costs(rows.sample(frac=1, random_state=42))
    pd.testing.assert_frame_equal(
        paired.rename_axis(columns=None), costs.set_index(keys).sort_index()
    )
    missing = rows.drop(rows[rows.policy == JOINT].index[0])
    with pytest.raises(ValueError, match="Missing policy"):
        paired_costs(missing)
    with pytest.raises(ValueError):
        paired_costs(pd.concat([rows, rows.iloc[:1]]))
