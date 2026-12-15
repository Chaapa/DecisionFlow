"""Period totals preserve the per-month plans, even for partial teams."""

import csv
from pathlib import Path

import numpy as np
import pytest

from decisionflow.desk import available, compare_teams, view
from decisionflow.export import save_csv
from decisionflow.policies import JOINT, POLICIES, TOP

CHOICES = available(Path(__file__).parents[1])
DEMO = CHOICES["Specialized"]


@pytest.fixture(scope="module")
def period():
    return view(*DEMO, month=5, end_month=8, show=True, with_history=True)


def test_combined_test_results(period):
    assert (period["k"], period["monthlyK"], period["stage"]) == (400, 100, "Test")
    assert len(set(period["ids"])) == 4000
    assert sum(period["limits"]) == 400
    assert period["counts"][JOINT]["total"] == 20590
    assert period["counts"][TOP]["total"] == 28250
    for name in POLICIES:
        row = period["counts"][name]
        for k, v in period["testTotals"]["counts"][name].items():
            assert row[k] == pytest.approx(v)
        for k in ("reviews", "fp", "fn", "roi", "f1"):
            assert period["budgetCounts"][name][k][10] == row[k]
        assert period["curves"][name][10] == row["actual"]
        assert period["estimatedCurves"][name][10] == row["expected"]
    assert np.sum(period["cost"]) == 20590
    assert len(period["reliability"]) == 10
    assert period["quality"]["positives"] == 578
    assert period["meanRisk"] == pytest.approx(np.mean(period["risk"]), abs=1e-7)
    assert period["quality"]["brier"] == pytest.approx(
        np.mean((np.array(period["risk"]) - period["label"]) ** 2)
    )
    teams = compare_teams([file for file, _ in CHOICES.values()], period)
    assert teams["Shifted"]["expected"] == teams["Specialized"]["expected"]
    assert teams["Specialized"]["actual"] == 5147.5


def test_precommitted_weeks(period):
    for i, month in enumerate(period["months"][4:]):
        weeks = month["weeks"]
        assert [r["week"] for r in weeks] == [1, 2, 3, 4]
        assert all(w["quality"]["n"] == 250 for w in weeks)
        assert (
            sum(w["quality"]["positives"] for w in weeks)
            == month["quality"]["positives"]
        )
        for name in POLICIES:
            for key in ["fp", "fn", "reviews", "net_vs_auto"]:
                assert sum(w["counts"][name][key] for w in weeks) == pytest.approx(
                    month["counts"][name][key]
                )
            assert np.mean(
                [w["counts"][name]["actual"] for w in weeks]
            ) == pytest.approx(month["counts"][name]["actual"])
        for j, w in enumerate(weeks):
            lo = i * 1000 + j * 250
            assert (
                np.sum(period["cost"][lo : lo + 250])
                == w["counts"][JOINT]["actual"] / 4
            )


def test_prevent_cross_month_transfers():
    args = {
        "show": True,
        "with_history": True,
        "policy": TOP,
        "baseline": JOINT,
        "budget": 13,
        "offline": 1,
        "half": True,
        "prices": (75, 11, 0.5),
    }
    result = view(*DEMO, month=4, end_month=5, **args)
    assert result["stage"] == "Mixed"
    assert result["calibrationCases"].count(True) == 500
    separate = [view(*DEMO, month=m, **args) for m in (4, 5)]
    for k in ("ids", "routes", "compare", "full", "label", "cost"):
        assert result[k] == separate[0][k] + separate[1][k]
    for k in ("limits", "fullLimits", "halfLimits", "loads"):
        np.testing.assert_array_equal(result[k], np.add(*[a[k] for a in separate]))
    for name in POLICIES:
        for key in ("curves", "estimatedCurves"):
            np.testing.assert_allclose(
                result[key][name], np.mean([a[key][name] for a in separate], axis=0)
            )
    assert result["counts"][TOP]["actual"] == np.mean(result["cost"]) * 1000


def test_period_csvs(period, tmp_path):
    def load(kind):
        output = save_csv(
            tmp_path,
            period,
            "Specialized",
            {"type": kind, "indices": [0, 999, 1000, 3999]},
        )
        with Path(output["path"]).open(encoding="utf-8-sig", newline="") as stream:
            return list(csv.DictReader(stream))

    weeks = load("weeks")
    assert len(weeks) == 112
    assert {r["month"] for r in weeks} == set("5678")
    assert sum(float(r["period_cost"]) for r in weeks if r["policy"] == JOINT) == 20590
    months = load("periods")
    assert len(months) == 28 and {r["budget_slots"] for r in months} == {"100"}
    assert len(load("months")) == 56
    assert [(r["month"], r["week_in_month"]) for r in load("cases")] == [
        ("5", "1"),
        ("5", "4"),
        ("6", "1"),
        ("8", "4"),
    ]
    j = next(r for r in load("strategies") if r["policy"] == JOINT)
    assert float(j["period_savings"]) == 7660
    assert float(j["predicted_period_savings"]) == pytest.approx(
        sum(period["estimatedSavings"]), abs=0.001
    )
    for name in POLICIES:
        for rows in (months, weeks):
            scoped = [r for r in rows if r["policy"] == name]
            for key in ("cost", "savings"):
                value = sum(float(r["period_" + key]) for r in scoped)
                prediction = sum(float(r["predicted_period_" + key]) for r in scoped)
                actual = period["counts"][name]["total"]
                expected = period["predicted"][name]["expected"] * 4
                if key == "savings":
                    actual = period["counts"][TOP]["total"] - actual
                    expected = period["predicted"][TOP]["expected"] * 4 - expected
                assert value == pytest.approx(actual)
                assert prediction == pytest.approx(expected)
                assert sum(
                    float(r["period_" + key + "_gap"]) for r in scoped
                ) == pytest.approx(value - prediction)
            for row in scoped:
                assert None not in row
                for field in (
                    "accuracy",
                    "roi",
                    "f1",
                    "net_vs_auto",
                    "misses",
                    "false_flags",
                ):
                    if not row[field]:
                        assert row[field + "_gap"] == ""
                        continue
                    assert float(row[field + "_gap"]) == pytest.approx(
                        float(row[field]) - float(row["predicted_" + field])
                    )


def test_forecast_ratios_use_expected_counts(period):
    for scope in [period, *period["months"], *period["months"][4]["weeks"]]:
        n = scope["quality"]["n"]
        predicted_positives = scope["meanRisk"] * n
        for name, row in scope["predicted"].items():
            tp = predicted_positives - row["fn"]
            assert row["accuracy"] == pytest.approx(1 - (row["fn"] + row["fp"]) / n)
            assert row["recall"] == pytest.approx(tp / predicted_positives)
            assert row["f1"] == pytest.approx(2 * tp / (2 * tp + row["fp"] + row["fn"]))
            assert row["cost_per_case"] == pytest.approx(row["expected"] / 1000)
            assert row["reviews"] == scope["counts"][name]["reviews"]
            if row["review_spend"]:
                assert row["roi"] == pytest.approx(
                    row["net_vs_auto"] / row["review_spend"]
                )
            else:
                assert row["roi"] is None


def test_empty_review_and_flag_denominators():
    data = view(
        *DEMO, month=5, prices=(0, 10, 1), budget=0, show=True, with_history=True
    )
    for row in data["predicted"].values():
        assert row["precision"] is None
        assert row["roi"] is None
        assert row["net_per_review"] is None
        assert row["f1"] == 0
        assert row["cost_per_case"] == 0


@pytest.mark.parametrize("start,end", [(3, 2), (0, 1), (3, 9), (3, 5.5), (1, True)])
def test_bad_dates(start, end):
    with pytest.raises(ValueError):
        view(*DEMO, month=start, end_month=end)
