"""Regression checks for the live views and offline JSON integration."""

import json
import shutil
from pathlib import Path

import numpy as np
import pytest

from decisionflow.desk import available, compare_teams, view
from decisionflow.policies import JOINT, POLICIES, RISK, TOP
from decisionflow.route import _unique, propose
from scripts.desk_snapshot import demo_models

ROOT = Path(__file__).parents[1]
DEMO = ROOT / "demo/specialized.npz"


@pytest.fixture
def snapshot():
    return json.loads((ROOT / "examples/queue.json").read_text(encoding="utf-8"))


def test_forecast_and_replay_views():
    options = {
        "budget": 13,
        "policy": RISK,
        "baseline": JOINT,
        "half": True,
        "offline": 1,
        "prices": (80, 9.5, 2),
    }
    before = view(DEMO, None, **options)
    after = view(DEMO, None, show=True, **options)
    forbidden = {
        "quality",
        "label",
        "choice",
        "reliability",
        "baselineChoice",
        "cost",
        "miss",
        "falseFlag",
        "baseCost",
    }
    assert forbidden.isdisjoint(before)
    assert forbidden <= after.keys()
    assert "benchmark" not in before and "benchmark" not in after
    for name in (
        "digest",
        "routes",
        "compare",
        "full",
        "loads",
        "training",
        "movement",
        "estimatedCurves",
        "estimatedSavings",
    ):
        assert before[name] == after[name]
    assert before["training"]["splits"]["split_sizes"] == {
        "fit": 3000,
        "calibrate": 500,
        "select": 500,
        "test": 1000,
    }
    assert before["training"]["splits"]["training_test_overlap"] == 0
    assert before["curves"] == after["estimatedCurves"]
    assert before["counts"] == after["predicted"]
    assert before["changed"] == np.count_nonzero(
        np.array(after["routes"]) != after["compare"]
    )
    assert before["shiftChanges"] == np.count_nonzero(
        np.array(after["routes"]) != after["full"]
    )
    assert before["loads"][1] == before["limits"][1] == 0
    assert sum(bin["n"] for bin in after["reliability"]) == len(after["ids"])
    assert after["quality"]["positives"] == sum(after["label"])
    assert set(before["curves"]) == set(POLICIES)
    assert before["grid"] == after["grid"] == list(range(41))
    for curves in [after["curves"], after["estimatedCurves"]]:
        assert set(curves) == set(POLICIES)
        assert all(
            len(values) == 41 and np.isfinite(values).all()
            for values in curves.values()
        )
    for data, metric in [(before, "expected"), (after, "actual")]:
        at = data["grid"].index(data["budget"])
        for policy, row in data["counts"].items():
            components = row["fn"] * 80 + row["fp"] * 9.5 + row["reviews"] * 2
            assert row[metric] == pytest.approx(components * 1000 / len(data["ids"]))
            assert data["curves"][policy][at] == pytest.approx(row[metric])
    assert sum(after["baseCost"]) - sum(after["cost"]) == pytest.approx(
        after["counts"][JOINT]["actual"] - after["counts"][RISK]["actual"]
    )
    json.dumps(after, allow_nan=False)


def test_paired_snapshot_and_routing_counts():
    replay = view(DEMO, None, show=True)
    # The independent FiFAR benchmark stays in the offline reports only.
    teams = json.loads((ROOT / "demo/benchmark.json").read_text(encoding="utf-8"))[
        "teams"
    ]
    assert len(teams) == 5
    for condition, wins in [("cap", 120), ("offline 0", 112)]:
        rows = [t["risk"][condition] for t in teams]
        assert sum(r["n"] for r in rows) == 125
        assert sum(r["wins"] for r in rows) == wins
        assert all(r["low"] <= r["median"] <= r["high"] for r in rows)
    assert replay["changed"] == 200
    assert replay["movement"][TOP] == 0
    assert replay["counts"][JOINT]["actual"] == 5150
    assert replay["counts"][TOP]["actual"] == 6450
    assert sum(replay["cost"]) == 5150
    assert sum(replay["baseCost"]) == 6450
    assert sum(replay["estimatedSavings"]) == pytest.approx(
        replay["predicted"][TOP]["expected"] - replay["predicted"][JOINT]["expected"]
    )


def test_comparison_can_be_reversed_without_changing_plans():
    data = view(DEMO, None, show=True)
    flipped = view(DEMO, None, show=True, policy=TOP, baseline=JOINT, budget=17)
    assert data["routes"] != data["compare"]
    for key, savings in [("curves", 1300), ("estimatedCurves", 1010.69434)]:
        curves = data[key]
        delta = np.subtract(curves[TOP], curves[JOINT])
        reverse = np.subtract(flipped[key][JOINT], flipped[key][TOP])
        np.testing.assert_allclose(delta, -reverse)
        assert delta[0] == pytest.approx(0)
        assert delta[10] == pytest.approx(savings)
        for policy in POLICIES:
            np.testing.assert_allclose(curves[policy], flipped[key][policy])


def test_zero_cost_curves_are_flat():
    replay = view(DEMO, None, show=True, prices=(0, 0, 0), budget=40)
    for key in ["curves", "estimatedCurves"]:
        assert all(not any(row) for row in replay[key].values())


def test_shadow_example_matches_tutorial(snapshot):
    plan = propose(snapshot)
    assert plan["mode"] == "shadow"
    assert plan["expected_total"] == 6
    assert plan["expected_model_total"] == 17.5
    assert plan["loads"] == {"R1": 1, "R2": 1}
    assert [r["analyst"] for r in plan["routes"]] == ["R2", "R1", None]
    assert plan["routes"][2]["model_action"] == "flag"
    snapshot["alerts"].reverse()
    snapshot["capacity"] = {"R2": 1, "R1": 1}
    assert propose(snapshot)["route_digest"] == plan["route_digest"]
    snapshot["capacity"]["R1"] = 0
    assert propose(snapshot)["loads"] == {"R1": 0, "R2": 1}
    snapshot["budget"] = 0
    assert propose(snapshot)["expected_total"] == 17.5


@pytest.mark.parametrize(
    "bad",
    [
        {"label": 1},
        {"decision": "flag"},
        {"risk": True},
        {"risk": 1.2},
        {"risk": float("nan")},
        {"id": "B"},
        {"id": "Jane Doe"},
        {"errors": {}},
    ],
)
def test_shadow_rejects_bad_rows(snapshot, bad):
    snapshot["alerts"][0].update(bad)
    with pytest.raises(ValueError):
        propose(snapshot)


def test_shadow_strict_contract(snapshot):
    with pytest.raises(ValueError, match="Duplicate"):
        json.loads('{"R1": 1, "R1": 2}', object_pairs_hook=_unique)
    with pytest.raises(ValueError):
        propose({**snapshot, "outcomes": []})
    with pytest.raises(ValueError):
        propose({**snapshot, "budget": 1.5})
    with pytest.raises(ValueError):
        propose({**snapshot, "capacity": {"R1": -2}})
    snapshot["alerts"][0]["errors"]["R1"]["miss"] = -0.2
    with pytest.raises(ValueError):
        propose(snapshot)


def test_local_exports(tmp_path):
    import csv

    from decisionflow.export import save_csv

    data = view(DEMO, None)
    request = {"type": "cases", "indices": [5, 1, 7]}
    result = save_csv(tmp_path, data, "Specialized", request)
    assert result == save_csv(tmp_path, data, "Specialized", request)
    assert result["rows"] == 3
    with Path(result["path"]).open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert [r["case_id"] for r in rows] == [data["ids"][i] for i in [5, 1, 7]]
    assert "label" not in rows[0] and "cost" not in rows[0]
    for indices in [[-1], [0, 0], [1000], ["1"]]:
        with pytest.raises(ValueError):
            save_csv(
                tmp_path, data, "Specialized", {"type": "cases", "indices": indices}
            )
    after = view(DEMO, None, show=True)
    observed = save_csv(tmp_path, after, "Specialized", request)
    assert observed["path"] != result["path"]
    assert "label" in observed["preview"]
    summary = save_csv(tmp_path, after, "Specialized", {"type": "strategies"})
    assert summary["rows"] == 7
    with Path(summary["path"]).open(encoding="utf-8-sig", newline="") as stream:
        joint = next(r for r in csv.DictReader(stream) if r["policy"] == JOINT)
    assert float(joint["savings_per_1000"]) == 1300
    assert float(joint["cost_per_1000"]) == 5150
    assert float(joint["predicted_savings_per_1000"]) == pytest.approx(1010.69434)
    assert float(joint["predicted_misses"]) == pytest.approx(
        after["predicted"][JOINT]["fn"]
    )
    assert float(joint["predicted_false_flags"]) == pytest.approx(
        after["predicted"][JOINT]["fp"]
    )


def test_single_queue_and_team_profiles(tmp_path):
    options = available(ROOT)
    assert list(options) == ["Specialized", "Identical", "Shifted"]
    assert all(root is None for path, root in options.values())
    paths = [p for p, root in options.values()]
    before = view(*options["Specialized"])
    after = view(*options["Specialized"], show=True)
    predicted = compare_teams(paths, before)
    checked = compare_teams(paths, after)
    assert all("actual" not in row for row in predicted.values())
    assert predicted["Specialized"] == predicted["Shifted"]
    assert checked["Specialized"]["actual"] == 5150
    assert checked["Shifted"]["actual"] == 5560
    assert checked["Identical"]["actual"] == 5340
    for name, args in options.items():
        saved = view(*args, show=True)
        assert after["label"] == saved["label"]
        assert after["ids"] == saved["ids"]
        assert after["limits"] == saved["limits"]
        assert predicted[name]["expected"] == checked[name]["expected"]
        assert saved["counts"][JOINT]["actual"] == checked[name]["actual"]
    # A partial rerun cannot silently switch one team to a different cohort.
    generated = tmp_path / "runs/demo"
    generated.mkdir(parents=True)
    (generated / "manifest.json").write_text(
        json.dumps({"status": "complete", "config": {"modes": ["Specialized"]}})
    )
    assert all(
        file.parent == tmp_path / "demo" for file, root in available(tmp_path).values()
    )


def test_refreshed_demo_must_match_the_bundled_predictions(tmp_path):
    modes = ["Specialized", "Identical", "Shifted"]
    catalog = tmp_path / "demo"
    shutil.copytree(ROOT / "demo", catalog)
    run = tmp_path / "runs/demo"
    run.mkdir(parents=True)
    manifest = run / "manifest.json"
    manifest.write_text('{"status":', encoding="utf-8")
    assert all(path.parent == catalog for path, _ in available(tmp_path).values())

    info = {
        "status": "complete",
        "run_id": "new",
        "config": {"seed": 42, "modes": modes},
    }
    manifest.write_text(json.dumps(info), encoding="utf-8")
    for mode in modes:
        folder = run / mode.lower()
        folder.mkdir()
        with np.load(catalog / f"{mode.lower()}.npz", allow_pickle=False) as stored:
            arrays = {**stored, "run_id": "new"}
        file = folder / "forecast.npz"
        np.savez(file, **arrays)
        (folder / "model.json").write_text("{}", encoding="utf-8")

    assert set(demo_models(tmp_path)) == {mode.lower() for mode in modes}
    arrays["p"][0] /= 2
    np.savez(file, **arrays)
    with pytest.raises(ValueError, match="Different forecast data"):
        demo_models(tmp_path)

    file.write_bytes(b"")
    assert all(path.parent == catalog for path, _ in available(tmp_path).values())
    with pytest.raises(ValueError, match="complete demo"):
        demo_models(tmp_path)


def test_team_comparison_respects_live_controls():
    paths = [
        ROOT / "demo" / (name + ".npz")
        for name in ("specialized", "identical", "shifted")
    ]
    settings = {
        "prices": (55, 6, 0.5),
        "budget": 17,
        "policy": RISK,
        "half": True,
        "offline": 2,
        "show": True,
    }
    active = view(paths[2], None, **settings)
    rows = compare_teams(paths, active)
    for file in paths:
        check = view(file, None, **settings)
        row = rows[check["mode"]]
        for key in ["actual", "expected", "fn", "fp", "reviews"]:
            assert row[key] == check["counts"][RISK][key]
        assert row["reviews"] <= sum(active["limits"])
