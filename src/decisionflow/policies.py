"""Routing sees predictions, identifiers, costs and limits only."""

import json
from dataclasses import dataclass
from hashlib import sha256
from time import perf_counter

import numpy as np
from ortools.graph.python import min_cost_flow

AUTO, RANDOM, TOP, UNCERTAIN, RISK, GREEDY, JOINT = POLICIES = (
    "Auto only",
    "Random",
    "Top risk",
    "Uncertainty",
    "Cost at risk",
    "Greedy gain",
    "Joint assignment",
)
SCALE = 100_000
COLORS = {
    JOINT: "#007e70",
    TOP: "#d16a28",
    RISK: "#5264ca",
    AUTO: "#8291a3",
    GREEDY: "#a23c80",
    RANDOM: "#ab8438",
    UNCERTAIN: "#407994",
}


def limits(capacity, k):
    """Hamilton apportionment, breaking remainder ties in roster order."""
    b = np.asarray(capacity)
    if b.ndim != 1 or np.any(b < 0) or not np.issubdtype(b.dtype, np.integer) or k < 0:
        raise ValueError("Non-negative integer capacities required")
    total = int(b.sum())
    if not total or k >= total:
        return b.copy()
    whole, r = np.divmod(b.astype(np.int64) * int(k), total)
    whole[np.argsort(-r, kind="stable")[: int(k - whole.sum())]] += 1
    return whole


@dataclass(frozen=True)
class Forecast:
    ids: np.ndarray
    experts: tuple
    p: np.ndarray
    fn: np.ndarray
    fp: np.ndarray

    def __post_init__(self):
        n, m = len(self.ids), len(self.experts)
        if not n or len(set(self.ids)) != n or len(set(self.experts)) != m:
            raise ValueError("A nonempty queue with unique IDs is required")
        for a, shape in ((self.p, (n,)), (self.fn, (n, m)), (self.fp, (n, m))):
            if a.shape != shape or not ((a >= 0) & (a <= 1)).all():
                raise ValueError("Invalid probability array")

    def price(self, prices=(100.0, 10.0, 1.0)):
        miss, flag, fee = prices
        fee = np.broadcast_to(np.asarray(fee, float), (len(self.experts),))
        if not np.all(np.isfinite([miss, flag, *fee])) or min(miss, flag, *fee) < 0:
            raise ValueError("Costs must be finite and non-negative")
        p = self.p
        threshold = flag / (miss + flag) if miss + flag else 1.0
        auto = np.minimum(p * miss, (1 - p) * flag)
        decision = (p >= threshold) & (miss + flag > 0)
        review = (
            fee + (p * miss)[:, None] * self.fn + ((1 - p) * flag)[:, None] * self.fp
        )
        return Costs(
            self.ids,
            self.experts,
            p,
            decision,
            auto,
            review,
            miss,
            flag,
            fee,
            threshold,
        )


@dataclass(frozen=True)
class Costs:
    ids: np.ndarray
    experts: tuple
    p: np.ndarray
    decision: np.ndarray
    auto: np.ndarray
    review: np.ndarray
    miss: float
    flag: float
    fee: np.ndarray
    threshold: float


@dataclass(frozen=True)
class Plan:
    policy: str
    route: np.ndarray  # -1 is the saved automatic decision
    expected: np.ndarray
    loads: np.ndarray
    ms: float

    def digest(self, c):
        rows = np.argsort(c.ids)
        payload = [
            c.ids[rows].astype(str).tolist(),
            list(c.experts),
            self.route[rows].tolist(),
            c.decision[rows].astype(int).tolist(),
        ]
        return sha256(json.dumps(payload, separators=(",", ":")).encode()).hexdigest()


def _flow(gain, b, k, exact):
    # Subtract the all-automatic constant. Unsent reviews travel on a free bypass.
    n, m = gain.shape
    src, sink = n + m, n + m + 1
    unit = np.rint(gain * SCALE)
    if (
        not np.isfinite(unit).all()
        or np.max(np.abs(unit)) * (k + 1) * (sink + 2) > 2**59
    ):
        raise OverflowError("Costs exceed the safe range for min-cost flow")
    # One extra unit per review minimizes usage at equal rounded total gain.
    rows, cols = np.nonzero(((unit > 0) | exact) & (b[None, :] > 0))
    solver = min_cost_flow.SimpleMinCostFlow()
    nodes = np.arange(n, dtype=np.int32)
    solver.add_arcs_with_capacity_and_unit_cost(
        np.full(n, src, np.int32), nodes, np.ones(n, np.int64), np.zeros(n, np.int64)
    )
    arcs = solver.add_arcs_with_capacity_and_unit_cost(
        rows.astype(np.int32),
        (cols + n).astype(np.int32),
        np.ones(len(rows), np.int64),
        1 - unit[rows, cols].astype(np.int64) * (k + 1),
    )
    for j, cap in enumerate(b):
        solver.add_arc_with_capacity_and_unit_cost(n + j, sink, int(cap), 0)
    if not exact:
        solver.add_arc_with_capacity_and_unit_cost(src, sink, k, 0)
    solver.set_node_supply(src, k)
    solver.set_node_supply(sink, -k)
    status = solver.solve()
    if status != solver.OPTIMAL:
        raise RuntimeError(f"Flow failed: {status}")
    route = np.full(n, -1, dtype=np.int16)
    picked = solver.flows(arcs).astype(bool)
    route[rows[picked]] = cols[picked]
    return route


def solve(c, policy, budget, caps, seed=42, *, exact=False):
    started = perf_counter()
    n, m = c.review.shape
    b = np.asarray(caps)
    if (
        policy not in POLICIES
        or not isinstance(budget, (int, np.integer))
        or budget < 0
    ):
        raise ValueError("Invalid policy or review count")
    if b.shape != (m,) or (b < 0).any() or not np.issubdtype(b.dtype, np.integer):
        raise ValueError("Invalid roster limits")
    k = min(n, int(budget), int(b.sum()))
    if exact and (k != budget or (policy == AUTO and k)):
        raise ValueError("Cannot fill the requested slots")
    order = np.argsort(c.ids, kind="stable")
    dest = np.full(n, -1, dtype=np.int16)
    if k and policy != AUTO:
        if policy == JOINT:
            dest[order] = _flow(c.auto[order, None] - c.review[order], b, k, exact)
        elif policy == GREEDY:
            gain = (c.auto[order, None] - c.review[order]).ravel()
            left = b.copy()
            count = 0
            for index in np.argsort(-gain, kind="stable"):
                if not exact and gain[index] <= 0:
                    break
                i, j = divmod(int(index), m)
                if left[j] and dest[order[i]] == -1:
                    dest[order[i]] = j
                    count += 1
                    left[j] -= 1
                    if count == k:
                        break
        elif policy == RANDOM:
            rng = np.random.default_rng(seed)
            slots = np.repeat(np.arange(m), b)
            dest[rng.permutation(order)[:k]] = rng.permutation(slots)[:k]
        else:
            score = {TOP: -c.p, UNCERTAIN: np.abs(c.p - 0.5), RISK: -c.auto}[policy]
            cases = order[np.argsort(score[order], kind="stable")[:k]]
            # Enumerate slot one for each analyst, then slot two, and so on.
            slots = np.nonzero(np.arange(min(k, int(b.max())))[:, None] < b)[1][:k]
            dest[cases] = slots
    ix = np.flatnonzero(dest >= 0)
    loads = np.bincount(dest[ix], minlength=m)
    if (loads > b).any() or len(ix) > k or (exact and len(ix) != k):
        raise RuntimeError("Quota violation")
    cost = c.auto.copy()
    cost[ix] = c.review[ix, dest[ix]]
    dest.setflags(write=False)
    return Plan(policy, dest, cost, loads, (perf_counter() - started) * 1000)


def example():
    return Costs(
        np.array(list("ABC")),
        ("Analyst 1", "Analyst 2"),
        np.array([0.09, 0.08, 0.95]),
        np.array([False, False, True]),
        np.array([9.0, 8.0, 0.5]),
        np.array([[2.0, 3.0], [2.5, 8.5], [1.2, 1.3]]),
        100.0,
        10.0,
        np.ones(2),
        10 / 110,
    )


def next_slot(c, k, caps, ceiling):
    """Marginal savings in raw units. Separate relaxing K from adding staff."""
    base = solve(c, JOINT, k, caps).expected.sum()
    general = base - solve(c, JOINT, k + 1, caps).expected.sum()
    by_person = {}
    for j, name in enumerate(c.experts):
        if caps[j] < ceiling[j]:
            extra = np.array(caps)
            extra[j] += 1
            by_person[name] = float(base - solve(c, JOINT, k + 1, extra).expected.sum())
    return float(general), by_person
