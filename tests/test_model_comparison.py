"""Risk model changes preserve the case population, reviewer models and shift."""

import csv
from pathlib import Path

import numpy as np
import pytest

from decisionflow.desk import available, compare_teams, view
from decisionflow.export import save_csv
from decisionflow.models import DESK_MODELS
from decisionflow.policies import AUTO, JOINT, POLICIES

CHOICES = available(Path(__file__).parents[1])
DEMO = CHOICES["Specialized"]


@pytest.fixture(scope="module")
def period():
    return view(*DEMO, month=5, end_month=8, show=True, with_history=True)


def test_validation_and_test_are_separate(period):
    assert period["riskModel"] == period["validationWinner"] == "logistic"
    assert period["modelChoice"] == "auto"
    comparison = period["modelComparison"]
    assert set(comparison) == set(DESK_MODELS)
    assert len({r["predictedFraud"] for r in comparison.values()}) == len(comparison)
    for row in comparison.values():
        assert row["validation"]["n"] == 500
        assert row["quality"]["n"] == 4000
        assert row["quality"]["positives"] == 578
        assert row["total"] == 100 * row["fn"] + 10 * row["fp"] + row["reviews"]
    assert comparison["logistic"]["total"] == 20590
    assert comparison["gb"]["total"] == 22270
    assert comparison["boost"]["total"] == 22340


@pytest.mark.parametrize("model", DESK_MODELS)
def test_selected_model_replays_its_frozen_plan(period, model):
    d = view(
        *DEMO, month=5, end_month=8, show=True, with_history=True, risk_model=model
    )
    assert d["modelChoice"] == d["riskModel"] == d["training"]["risk"] == model
    assert d["validationWinner"] == period["validationWinner"]
    for key in ("ids", "label", "limits", "fnRisk", "fpRisk", "modelComparison"):
        assert d[key] == period[key]
    assert (d["risk"] == period["risk"]) == (model == period["riskModel"])
    row = period["modelComparison"][model]
    assert d["quality"] == row["quality"]
    assert d["counts"][JOINT]["total"] == row["total"]
    assert d["estimatedCurves"][JOINT][10] * 4 == pytest.approx(row["predictedCost"])
    assert np.sum(d["risk"]) == pytest.approx(row["predictedFraud"], abs=0.0002)
    for name in POLICIES:
        for curves, key in [("estimatedCurves", "expected"), ("curves", "actual")]:
            monthly = sum(m["counts"][name][key] for m in d["months"][4:])
            weekly = sum(
                w["counts"][name][key] / 4 for m in d["months"][4:] for w in m["weeks"]
            )
            assert d[curves][name][10] * 4 == pytest.approx(monthly)
            assert monthly == pytest.approx(weekly)


def test_point_forecasts_reconcile_with_unrounded_costs(period):
    for name in (period["policy"], period["baseline"]):
        for limit, p in enumerate(period["errorCurves"][name]):
            assert p["reviews"] == period["budgetCounts"][name]["reviews"][limit]
            assert p["fn"] * 100 + p["fp"] * 10 + p["reviews"] == pytest.approx(
                period["estimatedCurves"][name][limit] * 4
            )
        months = period["months"][4:]
        for key in ("fn", "fp", "reviews"):
            assert sum(m["predicted"][name][key] for m in months) == pytest.approx(
                period["predicted"][name][key]
            )
            for month in months:
                assert sum(
                    w["predicted"][name][key] for w in month["weeks"]
                ) == pytest.approx(month["predicted"][name][key])
        for week in months[0]["weeks"]:
            p = week["predicted"][name]
            assert p["fn"] * 100 + p["fp"] * 10 + p["reviews"] == pytest.approx(
                week["counts"][name]["expected"] * week["quality"]["n"] / 1000
            )


def test_month_five_override_does_not_restore_default_for_teams():
    settings = {
        "month": 5,
        "risk_model": "gb",
        "half": True,
        "offline": 1,
        "prices": (70, 5, 2),
    }
    locked = view(*DEMO, **settings)
    assert not {"modelComparison", "label", "quality", "months"}.intersection(locked)
    d = view(*DEMO, **settings, show=True, with_history=True)
    assert d["digest"] == locked["digest"]
    assert d["routes"] == locked["routes"]
    assert d["k"] == 100
    assert 0 < sum(d["limits"]) < d["k"]
    teams = compare_teams([file for file, _ in CHOICES.values()], d)
    other = view(*CHOICES["Identical"], **settings, show=True)
    assert teams["Identical"]["actual"] == other["counts"][JOINT]["actual"]
    assert d["risk"] == other["risk"]
    assert all(
        row["reviews"] <= sum(d["limits"]) for row in d["modelComparison"].values()
    )


def test_models_export_and_limits(tmp_path):
    d = view(
        *DEMO,
        month=4,
        end_month=5,
        policy=AUTO,
        risk_model="boost",
        show=True,
        with_history=True,
    )
    out = save_csv(tmp_path, d, d["mode"], {"type": "models"})
    with Path(out["path"]).open(encoding="utf-8-sig", newline="") as src:
        rows = list(csv.DictReader(src))
    assert {row["risk_model"] for row in rows} == set(DESK_MODELS)
    assert [r["risk_model"] for r in rows if r["active"] == "True"] == ["boost"]
    assert all(
        r["stage"] == "Mixed" and r["reviews"] == "0" and r["budget_slots"] == "200"
        for r in rows
    )
    assert not any(None in r for r in rows)
    with pytest.raises(ValueError, match="risk model"):
        view(*DEMO, risk_model="unknown")
