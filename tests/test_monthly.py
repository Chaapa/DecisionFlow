"""Cross-check the eight-month dashboard against the fitted model and logged history."""

import csv
from pathlib import Path

import numpy as np
import pytest

from decisionflow.data import NAMES, demo_events, demo_queue
from decisionflow.desk import available, compare_teams, view
from decisionflow.evaluation import reveal
from decisionflow.experiment import load_forecast
from decisionflow.export import save_csv
from decisionflow.monthly import monthly_forecasts
from decisionflow.performance import indicators
from decisionflow.policies import AUTO, JOINT, POLICIES, TOP

ROOT = Path(__file__).parents[1]
DEMO = ROOT / "demo/specialized.npz"


@pytest.fixture(scope="module")
def result():
    return view(DEMO, None, show=True, with_history=True)


def test_replayed_history_keeps_observed_actions(result):
    test, _, _, mode, seed, _ = load_forecast(DEMO)
    series, cal = monthly_forecasts(DEMO, test, mode, seed)
    assert series[4] is test
    assert len(set(np.concatenate([f.ids for f in series]))) == 8000
    q = demo_queue(seed)
    history = demo_events(q, seed, mode)
    assert set(series[3].ids[cal]) == set(q.split()["calibrate"])
    assert set(series[3].ids[~cal]) == set(q.split()["select"])
    for month, f in enumerate(series[:4], 1):
        a = reveal(
            f, result["months"][month - 1]["digest"], mode=mode, seed=seed, month=month
        )
        log = history.loc[f.ids]
        np.testing.assert_array_equal(a.y, log.fraud_bool)
        j = [NAMES.index(v) for v in log.assignment]
        np.testing.assert_array_equal(a.decisions[np.arange(len(j)), j], log.decision)
    with pytest.raises(ValueError):
        reveal(series[1], result["digest"], month=1)


def test_monthly_metrics_match_desk_and_budget_chart(result):
    assert [r["stage"] for r in result["months"]] == ["Training"] * 3 + [
        "Validation",
    ] + ["Test"] * 4
    assert [r["counts"][JOINT]["actual"] for r in result["months"]] == [
        4110,
        4810,
        4170,
        4520,
        5150,
        5120,
        5240,
        5080,
    ]
    assert [v["n"] for v in result["months"][3]["validation"]] == [500, 500]
    for month, item in enumerate(result["months"], 1):
        data = result if month == 5 else view(DEMO, None, month=month, show=True)
        assert data["digest"] == item["digest"]
        assert data["quality"] == item["quality"]
        for key in POLICIES:
            score = item["counts"][key]
            assert all(data["counts"][key][k] == v for k, v in score.items())
            assert (
                score["actual"]
                == 100 * score["fn"] + 10 * score["fp"] + score["reviews"]
            )
            assert score["reviews"] <= 100
            assert score["violations"] == 0
            values = data["budgetCounts"][key]
            costs = (
                np.add(100 * np.array(values["fn"]), 10 * np.array(values["fp"]))
                + values["reviews"]
            )
            np.testing.assert_allclose(data["curves"][key], costs)
    assert result["months"][4]["counts"][TOP]["actual"] == 6450


def test_val_budget_and_team_consistency():
    opt = available(ROOT)
    data = view(
        *opt["Specialized"],
        with_history=True,
        month=4,
        policy=TOP,
        baseline=JOINT,
        offline=1,
        half=True,
        prices=(90, 5, 0.5),
        budget=17,
        show=True,
    )
    teams = compare_teams([p[0] for p in opt.values()], data)
    assert data["calibrationCases"].count(True) == 500
    assert data["limits"][1] == 0
    assert data["halfLimits"][0] == data["limits"][0]
    assert teams["Specialized"]["actual"] == teams["Shifted"]["actual"]
    assert teams["Specialized"]["actual"] == data["months"][3]["counts"][TOP]["actual"]
    for row in data["months"]:
        for r in row["counts"].values():
            assert r["actual"] == r["fn"] * 90 + r["fp"] * 5 + r["reviews"] * 0.5
            assert r["reviews"] <= sum(data["limits"])


def test_only_forecasts_before_outcomes():
    data = view(DEMO, None, month=3, with_history=True)
    assert {"months", "budgetCounts", "quality", "label", "cost", "miss"}.isdisjoint(
        data
    )
    for n in (0, 9, -1, True, 3.5):
        with pytest.raises(ValueError):
            view(DEMO, None, month=n)


def test_monthly_export(result, tmp_path):
    file = save_csv(tmp_path, result, "Specialized", {"type": "months"})
    with Path(file["path"]).open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == len(POLICIES) * 8 == file["rows"]
    assert {r["month"] for r in rows} == set("12345678")
    r = next(r for r in rows if r["policy"] == JOINT and r["month"] == "5")
    assert float(r["savings_per_1000"]) == 1300
    assert int(r["correct"]) == 756
    assert int(r["caught_fraud"]) == 109
    assert r["stage"] == "Test"
    assert float(r["roi"]) == 4.7
    assert float(r["net_vs_auto"]) == 470
    assert float(r["auto_cost_per_1000"]) == 5620
    assert float(r["baseline_cost_per_1000"]) == 6450
    assert {r["month"] for r in rows if r["cohort"] == "extension"} == {"6", "7", "8"}
    assert float(r["f1"]) == pytest.approx(218 / 462)
    assert not next(r for r in rows if r["policy"] == AUTO)["roi"]


def test_decision_indicators(result):
    row = result["counts"][JOINT]
    assert row["cost_per_case"] == 5.15
    assert row["review_spend"] == 100
    assert row["net_vs_auto"] == 470
    assert row["net_per_review"] == 4.7
    assert row["roi"] == 4.7
    assert result["counts"][TOP]["roi"] == -8.3
    assert row["accuracy"] == 0.756
    assert row["precision"] == 109 / 324
    assert row["recall"] == 109 / 138
    assert row["f1"] == 218 / 462
    assert row["false_positive_rate"] == 215 / 862
    for name in POLICIES:
        curves = result["budgetCounts"][name]
        assert curves["roi"][0] is None
        assert curves["net_per_review"][0] is None
        for key in curves:
            assert curves[key][10] == result["counts"][name][key]
    assert result["counts"][AUTO]["roi"] is None
    free = indicators(0, 0, 20, 0, 100, 500, 0, 0)
    assert free["roi"] is free["precision"] is free["recall"] is free["f1"] is None
    assert free["net_per_review"] == 2.5


def test_pool_only_test_months(result):
    totals = result["testTotals"]
    assert totals["n"] == 4000
    assert totals["positives"] == 578
    joint = totals["counts"][JOINT]
    assert joint["total"] == 20590
    assert joint["net_vs_auto"] == 2730
    assert joint["roi"] == 2730 / 400
    assert joint["f1"] == 934 / (934 + 111 + 909)
    assert totals["counts"][AUTO]["roi"] is None
    initial = demo_queue()
    extended = demo_queue(extended=True)
    assert extended.features.loc[initial.features.index].equals(initial.features)
    for k in ("fit", "calibrate", "select"):
        assert extended.split()[k].equals(initial.split()[k])
    assert len(extended.test) == 4000


def test_extension_team_and_zero_fee(tmp_path):
    choices = available(ROOT)
    data = view(
        *choices["Specialized"],
        month=8,
        prices=(100, 10, 0),
        show=True,
        with_history=True,
    )
    teams = compare_teams([file for file, _ in choices.values()], data)
    assert data["ids"][0] == "DF-07001"
    assert teams["Specialized"]["actual"] == data["counts"][JOINT]["actual"]
    assert teams["Specialized"]["expected"] == teams["Shifted"]["expected"]
    assert teams["Specialized"]["actual"] != teams["Shifted"]["actual"]
    for row in data["counts"].values():
        assert row["roi"] is None
        assert row["review_spend"] == 0
    assert data["counts"][JOINT]["net_per_review"] is not None
    assert data["testTotals"]["counts"][JOINT]["roi"] is None
    export = save_csv(tmp_path, data, "Specialized", {"type": "strategies"})
    with Path(export["path"]).open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 7
    assert all(not row["roi"] and row["month"] == "8" for row in rows)
    assert float(rows[0]["auto_cost_per_1000"]) == data["counts"][AUTO]["actual"]
