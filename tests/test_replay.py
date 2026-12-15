"""Tests for the information boundary and the saved numbers shown in the UI."""

from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from decisionflow.data import (
    NAMES,
    demo_events,
    demo_queue,
    fifar_events,
    fifar_queue,
    fifar_roster,
    validate,
)
from decisionflow.desk import view
from decisionflow.evaluation import (
    Outcomes,
    metrics,
    paired_bootstrap,
    realized,
    reveal,
)
from decisionflow.experiment import DEFAULTS, load_forecast, run_pair
from decisionflow.models import fit
from decisionflow.policies import AUTO, JOINT, Forecast, limits, solve

ROOT = Path(__file__).parents[1]
DEMO = ROOT / "demo/specialized.npz"


def test_feature_and_history_boundary():
    q = demo_queue(42, 200)
    events = demo_events(q)
    assert len(events) == 800 and len(q.test) == 200
    assert not any(validate(q, events, NAMES)["intersections"].values())
    for name in [
        "case_id",
        "fraud_bool",
        "decision",
        "assignment",
        "prob_of_error",
        "customer_age",
    ]:
        with pytest.raises(ValueError):
            replace(q, features=q.features.assign(**{name: 0}))
    with pytest.raises(ValueError):
        validate(q, pd.concat([events, events.iloc[:1]]), NAMES)
    with pytest.raises(ValueError):
        validate(q, events.iloc[1:], NAMES)
    with pytest.raises(ValueError):
        validate(q, events, NAMES[:-1])


def test_expert_fallback_and_time_split():
    q = demo_queue(42, 200)
    f, info = fit(q, demo_events(q), (*NAMES, "New"))
    assert info["expert_errors"]["fn"]["per_expert"]["New"]["fallback"]
    assert np.allclose(f.fn[:, -1], f.fn[:, :-1].mean(axis=1))
    assert f.p.shape == (200,)
    assert set(info["risk"]["selection"]) == {"score", "logistic", "boost"}


def test_permuted_answers_do_not_drive_the_solver():
    f, b, *_ = load_forecast(DEMO)
    c = f.price()
    quotas = limits(b, 100)
    p = solve(c, JOINT, 100, quotas)
    lock = p.digest(c)
    with pytest.raises(ValueError):
        reveal(f, None)
    out = reveal(f, lock)
    ix = np.random.default_rng(42).permutation(len(f.ids))
    shuffled = replace(out, y=out.y[ix], decisions=out.decisions[ix])
    assert realized(c, p, shuffled)[3].sum() != realized(c, p, out)[3].sum()
    assert solve(c, JOINT, 100, quotas).digest(c) == lock
    perm = replace(f, ids=f.ids[ix], p=f.p[ix], fn=f.fn[ix], fp=f.fp[ix])
    shuffled_cases = reveal(perm, lock)
    assert np.array_equal(shuffled_cases.decisions, out.decisions[ix])
    with pytest.raises(ValueError):
        realized(c, p, shuffled_cases)
    with pytest.raises(ValueError):
        replace(out, decisions=out.decisions[:, :-1])


def test_numerical_edges_and_assigned_answer():
    ids = np.array(["case"])
    f = Forecast(
        ids, ("Expert",), np.array([0.1]), np.array([[0.01]]), np.array([[0.01]])
    )
    assert not f.price((0, 0, 0)).decision.any()
    c = f.price((100, 10, [1.5]))
    p = solve(c, JOINT, 1, [1])
    out = Outcomes(ids, ("Expert",), np.ones(1), np.zeros((1, 1)))
    row = metrics(c, p, out, 1, np.array([1]))
    assert row["fn"] == 1 and row["total"] == 101.5 and row["fpr"] is None
    empty = metrics(c, solve(c, AUTO, 0, [0]), out, 0, np.array([0]))
    assert empty["total"] == 0 and empty["utilization"] is None
    assert solve(f.price((100, 10, 20)), JOINT, 1, [1]).route.tolist() == [-1]
    with pytest.raises(ValueError):
        f.price((-1, 1, 1))


def test_desk_equals_saved_decisions(tmp_path):
    f, b, groups, mode, _seed, run = load_forecast(DEMO)
    cfg = dict(DEFAULTS, bootstrap_repeats=2, budgets=[0, 10])
    df = run_pair(tmp_path, f, b, groups, cfg, mode, None, True, run)
    assert not df.violations.any()
    assert df[df.scenario == "matched"].groupby("percent").reviews.nunique().max() == 1
    decisions = pd.read_parquet(tmp_path / "decisions.parquet")
    for j, key in ((-1, "cap"), (0, "offline 0")):
        hidden = view(DEMO, None, offline=j)
        shown = view(DEMO, None, offline=j, show=True)
        assert not {"label", "choice", "cost", "miss", "falseFlag"}.intersection(hidden)
        assert hidden["digest"] == shown["digest"]
        assert hidden["routes"] == shown["routes"]
        frame = decisions[(decisions.policy == JOINT) & (decisions.scenario == key)]
        cost = (
            100 * frame.fn.sum()
            + 10 * frame.fp.sum()
            + (frame.assigned != "Auto").sum()
        )
        assert shown["counts"][JOINT]["actual"] == cost == frame.cost.sum()
        row = df[(df.policy == JOINT) & (df.percent == 10) & (df.scenario == key)].iloc[
            0
        ]
        with np.load(tmp_path / "assignments.npz") as saved:
            assert saved["hashes"][row["index"]] == row.sha256 == shown["digest"]
            assert saved["routes"][row["index"]].tolist() == shown["routes"]
        assert cost == (5150 if j == -1 else 5265)
    assert np.all(np.asarray(view(DEMO, None, budget=0)["routes"]) == -1)
    assert sum(view(DEMO, None, half=True)["loads"]) == 50


def test_duplicate_ids_rejected_and_bootstrap_repeatable():
    f, b, *_ = load_forecast(DEMO)
    with pytest.raises(ValueError):
        replace(f, ids=np.full(len(f.ids), "same"))
    c = f.price()
    out = reveal(f, solve(c, JOINT, 100, b).digest(c))
    assert paired_bootstrap(f, out, (100, 10, 1), b, 4) == paired_bootstrap(
        f, out, (100, 10, 1), b, 4
    )


@pytest.mark.skipif(not (ROOT / "data/FiFAR").is_dir(), reason="Optional FiFAR release")
def test_real_schema_does_not_read_predictions(monkeypatch):
    root = ROOT / "data/FiFAR"
    orig = pd.read_parquet

    def guard(path, *args, **kwargs):
        assert "synthetic_experts" not in str(path)
        if Path(path).name == "alerts.parquet":
            assert "fraud_bool" not in kwargs["columns"]
        return orig(path, *args, **kwargs)

    monkeypatch.setattr(pd, "read_parquet", guard)
    q = fifar_queue(root)
    experts, b = fifar_roster(root, 1, "hom", q)
    ev = fifar_events(root, 1, 1, q, experts)
    report = validate(q, ev, experts)
    assert report["test_delta_vs_paper"] == 0 and report["training_id_match"] == 26165
    assert not any(report["intersections"].values())
    assert b.sum() == 4052 and len(experts) == 10 and len(q.test) == 4457
