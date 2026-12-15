"""Two sources with a common clock. No held-out decisions in the training API."""

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.special import expit

FIRST_TEST = 5
LAST_MONTH = 8
MODES = ("Specialized", "Identical", "Shifted")
NAMES = ("Avery", "Blake", "Cameron", "Drew", "Elliot")
FIELDS = (
    "model_score",
    "income",
    "name_email_similarity",
    "credit_risk_score",
    "current_address_months_count",
    "device_distinct_emails_8w",
    "foreign_request",
    "phone_home_valid",
    "session_length_in_minutes",
    "payment_type",
)
ARCHIVE_SHA256 = "bbd9fafb4abae6563d9d0448440b74b055c8d7945cee17822a11f9b35bf72302"


@dataclass(frozen=True)
class Queue:
    features: pd.DataFrame
    audit: pd.Series
    source: str

    def __post_init__(self):
        x = self.features
        if (
            not x.index.is_unique
            or x.index.hasnans
            or not x.index.equals(self.audit.index)
        ):
            raise ValueError("Invalid case IDs")
        months = set(x.month.unique())
        extended = self.source == "Synthetic demo" and months == set(
            range(3, LAST_MONTH + 3)
        )
        if not extended and months != {3, 4, 5, 6, 7}:
            raise ValueError("Unexpected alert months")
        if (
            "model_score" not in x
            or "segment" not in x
            or not set(x).issubset(
                {*FIELDS, "month", "segment", "velocity", "mismatch", "depth"}
            )
        ):
            raise ValueError("Invalid or forbidden features")
        if x.isna().any().any():
            raise ValueError("Missing predictors")

    @property
    def test(self):
        return self.features.loc[self.features.month >= 7]

    def split(self):
        x = self.features
        val = x.index[x.month == 6]
        # Deterministic within-month split, independent of file order and outcomes.
        val = val[np.argsort(pd.util.hash_pandas_object(val).values)]
        parts = (x.index[x.month < 6], val[::2], val[1::2], self.test.index)
        return dict(zip(("fit", "calibrate", "select", "test"), parts))


def _demo_block(seed, size, first, count):
    rng = np.random.default_rng(seed)
    n = count * size
    offset = (first - 1) * size
    velocity, mismatch, depth = rng.normal(size=(3, n))
    alerts = pd.DataFrame(
        {
            "velocity": velocity,
            "mismatch": mismatch,
            "depth": depth,
            "segment": rng.integers(0, 5, n).astype(str),
            "month": np.repeat(np.arange(first + 2, first + 2 + count), size),
            "model_score": expit(
                -2.2 + 1.1 * mismatch + 0.6 * velocity + rng.normal(0, 0.45, n)
            ),
        },
        index=pd.Index([f"DF-{offset + i + 1:05d}" for i in range(n)], name="case_id"),
    )
    audit = pd.Series(
        rng.choice(["18–29", "30–49", "50+"], n), index=alerts.index, name="age_band"
    )
    return alerts, audit


def future_block(seed, size, month):
    """Generate an independent cohort without changing any original random draw."""
    if not FIRST_TEST < month <= LAST_MONTH:
        raise ValueError("Invalid extension month")
    return _demo_block([seed, month, 810], size, month, 1)


def demo_queue(seed=42, size=1000, *, extended=False):
    """The original five periods are identical for the benchmark and the desk."""
    alerts, audit = _demo_block(seed, size, 1, FIRST_TEST)
    if extended:
        extra = [
            future_block(seed, size, m) for m in range(FIRST_TEST + 1, LAST_MONTH + 1)
        ]
        alerts = pd.concat([alerts] + [f for f, _ in extra])
        audit = pd.concat([audit] + [a for _, a in extra])
    return Queue(alerts, audit, "Synthetic demo")


def _simulate(x, seed, mode, assigned, *, complete=False):
    """Optionally draw alternatives after the exact recorded responses for each analyst."""
    if mode not in MODES:
        raise ValueError("Unknown demo mode")
    rng = np.random.default_rng([seed, int(x.month.min()), 73])
    segment = x.segment.to_numpy(int)
    shocks = rng.normal(0, 0.18, max(FIRST_TEST, int(x.month.max()) - 2))
    logits = (
        -2.65
        + 1.05 * x.mismatch
        + 0.76 * x.velocity
        - 0.48 * x.depth
        + 0.55 * ((x.velocity > 0.9) & (x.depth < 0))
        + 0.27 * (segment == 2)
        + shocks[x.month - 3]
    )
    y = (rng.random(len(x)) < expit(logits)).to_numpy(int)
    hard = rng.normal(0, 0.65, len(x)) + 0.3 * np.abs(x.depth.to_numpy())
    target = (segment + (mode == "Shifted") * (x.month.to_numpy() >= 7) * 2) % 5

    def error_for(reviewer):
        strength = (
            np.where(target == reviewer, 1.55, -0.25) if mode != "Identical" else 0
        )
        return expit(np.where(y, -1.35, -1.85) + hard - strength)

    draw = np.empty(len(x))
    if complete:
        answers = np.empty((len(x), len(NAMES)), dtype=int)
    for j in range(len(NAMES)) if complete else np.unique(assigned):
        mask = assigned == j
        stream = np.random.default_rng([seed, int(x.month.min()), 100 + int(j)])
        draw[mask] = stream.random(mask.sum())
        if complete:
            # Preserve the logged action exactly. Missing actions use new draws
            # from that reviewer's stream, with the same case difficulty and label.
            draw[~mask] = stream.random((~mask).sum())
            answers[:, j] = y ^ (draw < error_for(j))
    if complete:
        return y, answers
    return y, y ^ (draw < error_for(assigned))


def demo_history(queue, seed):
    x = queue.features.loc[queue.features.month < 7].sort_index()
    j = np.random.default_rng(seed + 11).integers(0, len(NAMES), len(x))
    return x, j


def demo_events(queue, seed=42, mode=MODES[0]):
    x, j = demo_history(queue, seed)
    y, d = _simulate(x, seed, mode, j)
    return pd.DataFrame(
        {"fraud_bool": y, "assignment": np.array(NAMES)[j], "decision": d},
        index=x.index,
    )


def fifar_queue(root):
    path = Path(root) / "alert_data/processed_data/alerts.parquet"
    x = pd.read_parquet(path, columns=[*FIELDS, "customer_age", "month"]).sort_index()
    x.index = x.index.astype(str)
    age = pd.cut(
        x.pop("customer_age"),
        [-np.inf, 29, 49, np.inf],
        labels=["18–29", "30–49", "50+"],
    )
    x["segment"] = x.pop("payment_type").astype(str)
    return Queue(x, age.rename("age_band"), "FiFAR v1")


def _batch(path):
    b = pd.read_csv(path / "batches.csv", index_col="case_id", dtype={"case_id": str})
    if not b.index.is_unique or b.batch.isna().any():
        raise ValueError(f"Invalid batches in {path}")
    file = path / "capacity.csv"
    cap = pd.read_csv(file if file.is_file() else path / "capacities.csv", index_col=0)
    if not cap.index.is_unique or set(cap.index) != set(b.batch):
        raise ValueError("Batch IDs disagree")
    return b, cap


def fifar_roster(root, team, scenario, queue):
    p = Path(root) / "testbed/test" / f"testsize#team_{team}-{scenario}"
    b, cap = _batch(p)
    if (
        len(cap) != 1
        or cap.batch_size.iloc[0] != len(b)
        or set(b.index) != set(queue.test.index)
    ):
        raise ValueError(f"Unexpected test batch or unmatched test IDs: {p}")
    cols = [s for s in cap if s.startswith("standard#")]
    if scenario == "hom":
        experts = tuple(s for s in cols if cap[s].iloc[0] > 0)
    else:
        experts, _ = fifar_roster(root, team, "hom", queue)
    if (
        len(experts) != 10
        or cap[[s for s in cols if s not in experts]].to_numpy().any()
    ):
        raise ValueError("Roster changed across scenarios")
    limits = cap.loc[:, list(experts)].to_numpy()[0]
    if (
        (limits < 0).any()
        or not np.issubdtype(limits.dtype, np.integer)
        or limits.sum() > len(b)
    ):
        raise ValueError("Invalid shift capacity")
    return experts, limits


def fifar_events(root, team, shuffle, queue, experts):
    p = Path(root) / "testbed/train_alert" / f"shuffle_{shuffle}#team_{team}"
    events = pd.read_parquet(
        p / "train.parquet",
        columns=["assignment", "decision", "fraud_bool", "batch", "month"],
    )
    events.index = events.index.astype(str)
    b, cap = _batch(p)
    if not events.index.is_unique or set(events.index) != set(b.index):
        raise ValueError("Training IDs disagree")
    if (
        not (events.batch == b.loc[events.index, "batch"]).all()
        or not (events.month == queue.features.loc[events.index, "month"]).all()
    ):
        raise ValueError("Training split or batches disagree")
    used = pd.crosstab(events.batch, events.assignment).reindex(
        index=cap.index, columns=list(experts), fill_value=0
    )
    if (used.to_numpy() > cap[list(experts)].to_numpy()).any():
        raise ValueError("Logged assignments exceed training capacity")
    return events[["fraud_bool", "assignment", "decision"]]


def validate(queue, events, experts):
    parts = queue.split()
    history = queue.features.index[queue.features.month < 7]
    if not events.index.is_unique or set(events.index) != set(history):
        raise ValueError("Expected exactly one event per historical alert")
    if (
        not set(events.assignment).issubset(experts)
        or not events[["fraud_bool", "decision"]].isin([0, 1]).all().all()
    ):
        raise ValueError("Unknown expert or non-binary event")
    return {
        "month_counts": queue.features.month.value_counts().sort_index().to_dict(),
        "split_sizes": {k: len(v) for k, v in parts.items()},
        "intersections": {
            f"{a}/{b}": len(x.intersection(y))
            for a, x in parts.items()
            for b, y in parts.items()
            if a < b
        },
        "training_id_match": len(history.intersection(events.index)),
        "training_test_overlap": len(events.index.intersection(queue.test.index)),
        "test_id_match": len(queue.test) if queue.source.startswith("FiFAR") else None,
        "test_delta_vs_paper": len(queue.test) - 4457
        if queue.source.startswith("FiFAR")
        else None,
    }
