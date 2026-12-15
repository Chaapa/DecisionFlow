"""Independently replay locked routes. No fitting or optimization is performed."""

import json
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path

import numpy as np
import pandas as pd

from decisionflow.evaluation import reveal
from decisionflow.experiment import load_forecast


def verify(home, info):
    f, b, _, mode, seed, run = load_forecast(home / "forecast.npz")
    if run != info["run_id"]:
        raise ValueError("Mixed run IDs")
    with np.load(home / "assignments.npz", allow_pickle=False) as archive:
        saved = {key: archive[key] for key in archive.files}
    rows = pd.read_csv(home / "metrics.csv")
    assert np.array_equal(f.ids, saved["case_id"])
    assert np.array_equal(f.experts, saved["experts"])
    assert np.array_equal(rows.sha256, saved["hashes"])
    assert np.array_equal(rows.policy, saved["policy"])
    assert np.array_equal(rows.scenario, saved["scenario"])
    assert np.array_equal(rows.seed, saved["seed"])
    assert np.array_equal(rows.budget, saved["budget"])
    assert np.allclose(rows.percent, saved["percent"])
    assert sha256(saved["hashes"].tobytes()).hexdigest() == str(saved["lock"])
    routes = saved["routes"]
    assert np.all((routes >= -1) & (routes < len(f.experts)))
    assert np.all(saved["limits"] <= b)
    automatic = saved["automatic"]
    order = np.argsort(f.ids)
    header = json.dumps(
        [f.ids[order].astype(str).tolist(), list(f.experts)], separators=(",", ":")
    )[:-1]
    h = sha256(header.encode())
    for i, route in enumerate(routes):
        tail = json.dumps(
            [route[order].tolist(), automatic[i, order].astype(int).tolist()],
            separators=(",", ":"),
        )
        test = h.copy()
        test.update(("," + tail[1:]).encode())
        assert test.hexdigest() == saved["hashes"][i], (home, i)
    truth = reveal(
        f, str(saved["lock"]), root=info.get("data_root"), mode=mode, seed=seed
    )
    review = routes >= 0
    used = review.sum(axis=1)
    assert np.array_equal(used, rows.reviews)
    assert np.all(used <= rows.budget)
    for j in range(len(f.experts)):
        assert np.all((routes == j).sum(axis=1) <= saved["limits"][:, j])
    decision = automatic.copy()
    i, j = np.where(review)
    decision[i, j] = truth.decisions[j, routes[i, j]]
    miss = ((truth.y == 1) & ~decision).sum(axis=1)
    flag = ((truth.y == 0) & decision).sum(axis=1)
    assert np.array_equal(miss, rows.fn)
    assert np.array_equal(flag, rows.fp)
    total = miss * rows.miss_price + flag * rows.flag_price + used * rows.review_price
    assert np.allclose(total, rows.total) and np.allclose(
        total * 1000 / len(f.ids), rows.actual
    )
    return len(rows)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    folder = parser.parse_args().out
    info = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    data = pd.read_parquet(folder / "results.parquet")
    pairs = data[["team", "training", "roster"]].drop_duplicates()
    assert info["status"] == "complete" and len(pairs) == info["pairs"]
    count = 0
    for team, training, roster in pairs.itertuples(index=False, name=None):
        path = (
            folder / str(team).lower()
            if info["source"] == "Synthetic demo"
            else folder / f"team_{team}" / f"shuffle_{training}" / roster
        )
        count += verify(path, info)
    assert count == info["plans"] == len(data)
    print(
        f"{info['source']} {info['run_id']} · {count} hashes, quotas, outcomes and costs verified"
    )


if __name__ == "__main__":
    main()
