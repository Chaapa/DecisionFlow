"""Shared chart colors for the dashboard and the offline reports."""

from .policies import POLICIES

# Distinguish strategy identity from error type and from the three operational routes.
PALETTE = dict(
    zip(
        POLICIES,
        ("#818895", "#986126", "#d45c31", "#9b4696", "#098477", "#7353cf", "#254fec"),
    )
)
