"""Independently replay locked routes. No fitting or optimization is performed."""

import json
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path

import numpy as np
import pandas as pd

from decisionflow.evaluation import reveal
from decisionflow.experiment import load_forecast
from decisionflow.report import paired_costs


def check_table(path, expected):
    """Compare the exported CSV with the exact values used to build the report."""
    rows = pd.read_csv(path, dtype={"run_id": str}, float_precision="round_trip")
    try:
        pd.testing.assert_frame_equal(
            rows, expected.reset_index(drop=True), check_dtype=False, check_exact=True
        )
    except AssertionError as exc:
        raise ValueError(f"{path} disagrees with results.parquet") from exc
    return rows


def verify(home, info, expected):
    def check(condition, field):
        if not condition:
            raise ValueError(f"{home} failed verification for {field}")

    f, b, _, mode, seed, run = load_forecast(home / "forecast.npz")
    if run != info["run_id"]:
        raise ValueError("Mixed run IDs")
    with np.load(home / "assignments.npz", allow_pickle=False) as archive:
        saved = {key: archive[key] for key in archive.files}
    rows = check_table(home / "metrics.csv", expected)
    check(rows.run_id.eq(run).all(), "run ID")
    check(np.array_equal(f.ids, saved["case_id"]), "case IDs")
    check(np.array_equal(f.experts, saved["experts"]), "analysts")
    check(np.array_equal(rows.sha256, saved["hashes"]), "hashes")
    for field in ("policy", "scenario", "seed", "budget", "percent"):
        check(np.array_equal(rows[field], saved[field]), field)
    check(sha256(saved["hashes"].tobytes()).hexdigest() == str(saved["lock"]), "lock")
    routes = saved["routes"]
    automatic = saved["automatic"]
    check(routes.shape == automatic.shape == (len(rows), len(f.ids)), "route shape")
    check(np.all((routes >= -1) & (routes < len(f.experts))), "route indices")
    limits = saved["limits"]
    check(limits.shape == (len(rows), len(b)), "quota shape")
    check(np.all((limits >= 0) & (limits <= b)), "quota ceilings")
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
        check(test.hexdigest() == saved["hashes"][i], f"route hash {i}")
    truth = reveal(
        f, str(saved["lock"]), root=info.get("data_root"), mode=mode, seed=seed
    )
    review = routes >= 0
    used = review.sum(axis=1)
    check(np.array_equal(used, rows.reviews), "reviews")
    check(np.all(used <= rows.budget), "budget")
    loads = np.column_stack([(routes == j).sum(axis=1) for j in range(len(b))])
    check(np.all(loads <= limits), "individual quotas")
    for field, values in (("loads", loads), ("limits", limits)):
        check(rows[field].tolist() == [",".join(map(str, v)) for v in values], field)
    decision = automatic.copy()
    i, j = np.where(review)
    decision[i, j] = truth.decisions[j, routes[i, j]]
    miss = ((truth.y == 1) & ~decision).sum(axis=1)
    flag = ((truth.y == 0) & decision).sum(axis=1)
    check(np.array_equal(miss, rows.fn), "misses")
    check(np.array_equal(flag, rows.fp), "false flags")
    total = miss * rows.miss_price + flag * rows.flag_price + used * rows.review_price
    check(np.allclose(total, rows.total, rtol=1e-12), "total cost")
    check(
        np.allclose(total * 1000 / len(f.ids), rows.actual, rtol=1e-12),
        "cost per 1,000",
    )
    return len(rows)


def verify_run(folder):
    info = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    data = pd.read_parquet(folder / "results.parquet")
    keys = ["team", "training", "roster"]
    pairs = data.groupby(keys, sort=False)
    if info["status"] != "complete" or len(pairs) != info["pairs"]:
        raise ValueError("Incomplete run or inconsistent pair count")
    primary = data[(data.percent == 10) & data.scenario.isin(["cap", "offline 0"])]
    check_table(folder / "primary.csv", primary)
    paired = paired_costs(primary).rename_axis(columns=None).reset_index()
    check_table(folder / "paired.csv", paired)
    count = 0
    for (team, training, roster), rows in pairs:
        path = (
            folder / str(team).lower()
            if info["source"] == "Synthetic demo"
            else folder / f"team_{team}" / f"shuffle_{training}" / roster
        )
        count += verify(path, info, rows.drop(columns=keys))
    if not count == info["plans"] == len(data):
        raise ValueError("Inconsistent plan count")
    print(
        f"{info['source']} {info['run_id']} · {count} hashes, quotas, outcomes and costs verified"
    )


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    verify_run(parser.parse_args().out)
