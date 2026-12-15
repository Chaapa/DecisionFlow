from dataclasses import replace

import numpy as np
import pytest

from decisionflow.policies import example
from decisionflow.timeline import dispatch


@pytest.mark.parametrize("window", [0, 5])
def test_future_cases_cannot_change_past(window):
    c = example()
    t = np.array([1.0, 10.0, 11.0])
    duration = np.array([9.0, 6.0, 8.0])
    caps = np.array([1, 1])
    first, wait, _ = dispatch(c, t, duration, 2, caps, window)
    later = c.review.copy()
    later[1:] = 0
    second, _, _ = dispatch(replace(c, review=later), t, duration, 2, caps, window)
    assert first.route[0] == second.route[0] == 0
    assert (first.loads <= caps).all()
    assert wait.max() <= 12
    assert np.all(wait >= 0)
