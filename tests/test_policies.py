from dataclasses import replace
from itertools import product

import numpy as np
import pytest

from decisionflow.policies import (
    AUTO,
    GREEDY,
    JOINT,
    POLICIES,
    SCALE,
    Forecast,
    example,
    limits,
    next_slot,
    solve,
)


def test_control():
    c = example()
    for rule, k, b, assignment, total in [
        (AUTO, 0, [1, 1], [-1, -1, -1], 17.5),
        (JOINT, 1, [1, 1], [0, -1, -1], 10.5),
        (GREEDY, 2, [1, 1], [0, -1, -1], 10.5),
        (JOINT, 2, [1, 1], [1, 0, -1], 6.0),
        (JOINT, 2, [0, 1], [1, -1, -1], 11.5),
    ]:
        plan = solve(c, rule, k, b)
        assert plan.route.tolist() == assignment
        assert plan.expected.sum() == total
    assert next_slot(c, 1, [1, 1], [1, 1]) == (4.5, {})


@pytest.mark.parametrize("seed", range(30))
def test_enumeration(seed):
    rng = np.random.default_rng(seed)
    n, m = 5, 3
    c = Forecast(
        np.arange(n).astype(str),
        tuple("XYZ"),
        rng.random(n) ** 3,
        rng.random((n, m)) * 0.5,
        rng.random((n, m)) * 0.5,
    ).price()
    b = rng.integers(0, 3, size=m)
    last = np.inf
    for k in range(n + 1):
        possible = [
            sum(c.auto[i] if j < 0 else c.review[i, j] for i, j in enumerate(a))
            for a in product(range(-1, m), repeat=n)
            if n - a.count(-1) <= k and all(a.count(j) <= b[j] for j in range(m))
        ]
        p = solve(c, JOINT, k, b)
        assert abs(p.expected.sum() - min(possible)) <= n / SCALE
        assert p.expected.sum() <= last + n / SCALE
        last = p.expected.sum()


@pytest.mark.parametrize("rule", POLICIES)
def test_invariant(rule):
    c = example()
    assert solve(c, rule, 2, [0, 0]).expected.sum() == 17.5
    assert solve(c, rule, 0, [2, 2]).loads.sum() == 0
    q = replace(
        c,
        **{f: getattr(c, f)[::-1] for f in ("ids", "auto", "p", "decision", "review")},
    )
    p = solve(c, rule, 2, [1, 1])
    assert p.digest(c) == solve(q, rule, 2, [1, 1]).digest(q)
    assert p.loads.max() <= 1 and p.loads.sum() <= 2


def test_ties_negative_exact_and_overflow():
    c = example()
    q = replace(c, review=np.column_stack([c.auto, c.auto + 1]))
    assert solve(q, JOINT, 2, [1, 1]).loads.sum() == 0
    assert solve(q, JOINT, 2, [1, 1], exact=True).loads.sum() == 2
    with pytest.raises(OverflowError):
        solve(replace(c, review=c.review * 1e20), JOINT, 2, [1, 1])
    with pytest.raises(ValueError):
        solve(c, JOINT, 2, [1])
    assert limits([0, 5, 3, 2], 4).tolist() == [0, 2, 1, 1]
    assert limits([0, 1, 1], 4).tolist() == [0, 1, 1]
