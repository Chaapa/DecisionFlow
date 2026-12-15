"""Offline figures and a plain Markdown report derived from saved results."""

import json
from pathlib import Path

import pandas as pd

from .palette import PALETTE as COLORS
from .policies import AUTO, GREEDY, JOINT, RISK, TOP


def table(frame):
    def fmt(x):
        if pd.isna(x):
            return "No observations"
        return (
            (f"{x:.5f}" if 0 < abs(x) < 1 else f"{x:,.2f}")
            if isinstance(x, float)
            else str(x)
        )

    lines = [
        "| " + " | ".join(map(str, frame.columns)) + " |",
        "|" + "---|" * len(frame.columns),
    ]
    lines += [
        "| " + " | ".join(map(fmt, row)) + " |"
        for row in frame.itertuples(index=False, name=None)
    ]
    return "\n".join(lines)


def figures(out, frame, diag, title):
    """Use the same strategy identities and operating point as the interactive desk."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.ticker import PercentFormatter, StrMethodFormatter

    ink, muted = "#1c2330", "#626b7a"
    joint = frame[frame.policy == JOINT].sort_values("percent")
    for name in ("capacity", "savings", "calibration"):
        fig, ax = plt.subplots(figsize=(10.5, 4.65))
        fig.subplots_adjust(left=0.095, bottom=0.2, top=0.75, right=0.78)
        for side in ax.spines.values():
            side.set_visible(False)
        ax.tick_params(length=0, pad=9, colors=muted, labelsize=10)
        ax.set_axisbelow(True)
        ax.grid(axis="y", color="#dce1ea", ls=(0, (3, 3)))
        if name == "calibration":
            a = pd.DataFrame(diag["calibration"])
            peak = max(a.predicted.max(), a.observed.max()) * 1.08 or 1
            ax.plot(
                [0, peak],
                [0, peak],
                ls="--",
                color=COLORS[AUTO],
                label="Perfect calibration",
            )
            ax.plot(
                a.predicted,
                a.observed,
                "o-",
                lw=2.3,
                color=COLORS[JOINT],
                markeredgecolor="white",
                ms=8,
                label="Observed groups",
            )
            ax.set(xlim=(0, peak), ylim=(0, peak))
            ax.legend(
                frameon=False, loc="upper left", bbox_to_anchor=(1, 1), fontsize=10
            )
            ax.xaxis.set_major_formatter(PercentFormatter(1, decimals=0))
            ax.yaxis.set_major_formatter(PercentFormatter(1, decimals=0))
            ax.set_xlabel("Mean predicted fraud probability", color=muted, labelpad=12)
            heading = "How closely does estimated risk match observed fraud?"
            note = "Observed fraud share by equal-count risk group"
        else:
            if name == "capacity":
                series = []
                for policy in [AUTO, TOP, RISK, JOINT]:
                    group = frame[frame.policy == policy].sort_values("percent")
                    series.append(
                        (policy, group, "actual", COLORS[policy], policy == AUTO)
                    )
                heading = "Cost by review budget"
                note = "Realized cost per 1,000 alerts · Lower is better"
            else:
                series = [
                    ("Estimated", joint, "expected_savings_vs_risk", "#64697d", True),
                    ("Realized", joint, "actual_savings_vs_risk", COLORS[JOINT], False),
                ]
                heading = "Joint assignment vs Cost at risk"
                note = (
                    "Savings per 1,000 alerts · Positive values favor joint assignment"
                )
                ax.axhline(0, color="#bcc1ca", lw=1)
            ends = []
            for label, group, metric, color, dashed in series:
                if group.empty:
                    continue
                ax.plot(
                    group.percent,
                    group[metric],
                    color=color,
                    ls="--" if dashed else "-",
                    lw=2.75 if label in {JOINT, "Realized"} else 1.9,
                    solid_capstyle="round",
                )
                focus = group[group.percent == 10]
                if not focus.empty:
                    ax.scatter(
                        focus.percent,
                        focus[metric],
                        s=80,
                        color=color,
                        edgecolor="white",
                        lw=1.5,
                        zorder=5,
                    )
                ends.append((group[metric].iloc[-1], label, color))
            xmax = max(10, frame.percent.max())
            if 10 in set(frame.percent):
                ax.axvline(10, color=ink, ls=(0, (3, 3)), lw=1)
                ax.text(
                    10,
                    1.03,
                    "10% cap",
                    transform=ax.get_xaxis_transform(),
                    va="bottom",
                    ha="center",
                    color="white",
                    fontsize=9,
                    bbox={"boxstyle": "round,pad=.35", "fc": ink, "ec": "none"},
                )
            ax.set_xlim(0, xmax)
            ax.margins(y=0.1)
            lo, hi = ax.get_ylim()
            # Separate close endpoints. Short leader lines preserve each true y value.
            gap = (hi - lo) * 0.116
            pos = []
            for value, label, color in sorted(ends):
                pos.append(max(value, pos[-1] + gap if pos else lo))
            for i in reversed(range(len(pos))):
                value, label, color = sorted(ends)[i]
                pos[i] = min(pos[i], pos[i + 1] - gap if i + 1 < len(pos) else hi)
                ax.plot(
                    [xmax * 1.004, xmax * 1.024, xmax * 1.037],
                    [value, pos[i], pos[i]],
                    color=color,
                    lw=1,
                    clip_on=False,
                )
                ax.text(
                    xmax * 1.048,
                    pos[i],
                    label,
                    ha="left",
                    va="center",
                    color=color,
                    weight="semibold",
                    fontsize=10.4,
                )
            ax.xaxis.set_major_formatter(PercentFormatter(100, decimals=0))
            ax.yaxis.set_major_formatter(StrMethodFormatter("{x:,.0f}"))
            ax.set_xlabel(
                "Maximum share of alerts sent to review", color=muted, labelpad=12
            )
        fig.text(
            0.028,
            0.905,
            heading,
            fontsize=19,
            weight="medium",
            family="DejaVu Serif",
            color=ink,
        )
        fig.text(0.028, 0.846, note, fontsize=10.5, color=muted)
        fig.text(0.977, 0.846, title, ha="right", color=muted, fontsize=9.8)
        fig.savefig(out / f"{name}.png", dpi=155)
        plt.close(fig)


def paired_costs(primary):
    """Compare realized costs on the same shift, training log and roster."""
    keys = ["scenario", "team", "training", "roster"]
    policies = [JOINT, TOP, RISK, GREEDY, AUTO]
    subset = primary[primary.policy.isin(policies)]
    # Every included policy is deterministic. A second row would be ambiguous.
    paired = subset.pivot(index=keys, columns="policy", values="actual").reindex(
        columns=policies
    )
    if paired.empty or paired.isna().any().any():
        raise ValueError("Missing policy result in the paired comparison")
    return paired


def savings_table(paired):
    rows = []
    for scenario, costs in paired.groupby(level="scenario"):
        for baseline in (TOP, RISK, GREEDY, AUTO):
            delta = costs[baseline] - costs[JOINT]
            rows.append(
                {
                    "Shift": scenario,
                    "Baseline": baseline,
                    "Lower": int((delta > 0).sum()),
                    "Equal": int((delta == 0).sum()),
                    "Higher": int((delta < 0).sum()),
                    "Median saved": delta.median(),
                }
            )
    return pd.DataFrame(rows)


def generate(out):
    out = Path(out)
    info = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    data = pd.read_parquet(out / "results.parquet")
    primary = data[(data.percent == 10) & data.scenario.isin(["cap", "offline 0"])]
    joint = primary[primary.policy == JOINT]
    paired = paired_costs(primary)
    paired.to_csv(out / "paired.csv", lineterminator="\n")
    real = info["source"] == "FiFAR v1"
    first = data.iloc[0]
    team = first.team
    folder = (
        out / f"team_{team}" / f"shuffle_{first.training}" / first.roster
        if real
        else out / team.lower()
    )
    diag = json.loads((folder / "diagnostics.json").read_text(encoding="utf-8"))
    profile = (folder.parent if real else folder) / "model.json"
    model = json.loads(profile.read_text(encoding="utf-8"))
    title = (
        f"FiFAR v1 · team {team} / {first.training} / {first.roster}"
        if real
        else f"Synthetic · {team}"
    )
    focus = data[
        (data.team == team)
        & (data.training == first.training)
        & (data.roster == first.roster)
    ]
    cap = focus[focus.scenario == "cap"]
    figures(out, cap, diag, title)
    cols = [
        "expected",
        "actual",
        "fn",
        "fp",
        "reviews",
        "actual_savings_vs_risk",
        "actual_savings_vs_top",
    ]
    policies = (
        cap[cap.percent == 10].groupby("policy", sort=False)[cols].mean().reset_index()
    )
    policies.columns = [
        "Policy",
        "Expected",
        "Realized",
        "Misses",
        "False flags",
        "Reviews",
        "vs cost",
        "vs top",
    ]
    lines = [
        f"# DecisionFlow · {info['source']}",
        f"Run `{info['run_id']}` · {info['pairs']} configurations · {info['plans']:,} plans · {info['quota_violations']} quota violations.",
        "## Primary comparison",
        info["config"]["primary"] + ".",
        "Costs and savings use arbitrary units per 1,000 selected alerts. Positive savings mean the baseline cost more. Counts refer to the full batch. Random is the average across the configured seeds.",
        "### Joint assignment across all configurations",
        "Lower, equal and higher count how often joint assignment cost less, the same or more than the baseline. Median saved is the median of baseline cost minus joint cost per 1,000 alerts. Each [CSV row](paired.csv) gives realized costs for the same shift, team, training log and roster.",
        table(savings_table(paired)),
        f"### {title} · full shift",
        table(policies),
        "![Budget and cost](capacity.png)",
        "![Estimated versus realized savings](savings.png)",
        "### Paired results by team",
        "Each difference compares policies on the same alerts, training log and capacity file. The rows share test cases and are dependent. Offline removes the first roster member's slots.",
    ]
    for name in ["risk", "top"]:
        agg = (
            joint.groupby(["scenario", "team"])[f"actual_savings_vs_{name}"]
            .agg(["min", "median", "max"])
            .reset_index()
        )
        worst = agg[agg.scenario == "cap"].sort_values("median").iloc[0]
        base = RISK if name == "risk" else TOP
        lines.extend(
            [
                f"#### Savings vs {base}",
                table(agg),
                f"Lowest full-shift median for {worst.team} at {worst['median']:,.2f} units.",
            ]
        )
    lines += [
        "### Uncertainty",
        f"{info['config']['bootstrap_repeats']} paired resamples per reference shift. Each redraw reassigns the resampled batch under new quotas. Percentile intervals are conditional on these fitted models, roster and month. They exclude future drift.",
    ]
    intervals = []
    for t in data.team.unique():
        folder_t = (
            out / f"team_{t}" / f"shuffle_{first.training}" / first.roster
            if real
            else out / t.lower()
        )
        d = json.loads((folder_t / "diagnostics.json").read_text(encoding="utf-8"))
        for case, comp in d["intervals"].items():
            for policy, r in comp.items():
                intervals.append({"Team": t, "Shift": case, "Baseline": policy, **r})
    if intervals:
        lines.append(table(pd.DataFrame(intervals)))
    lines.extend(
        [
            "## What the models saw",
            f"The validation split selected **{model['risk']['selected']}**. The calibrated score, logistic regression and histogram boosting share a fixed split.",
            table(
                pd.DataFrame(
                    [
                        {
                            "Candidate": k,
                            **{
                                s: v[s]
                                for s in (
                                    "brier",
                                    "log_loss",
                                    "pr_auc",
                                    "cost_per_alert",
                                )
                            },
                        }
                        for k, v in model["risk"]["selection"].items()
                    ]
                )
            ),
            "Held-out risk quality",
            table(pd.DataFrame([diag["heldout_risk"]])),
            "![Risk calibration](calibration.png)",
            "Observed expert errors on the selection split, conditional on the true class. Per-analyst class support, segment coverage and fallback flags are in model.json.",
            table(
                pd.DataFrame(
                    [
                        {
                            "Class": kind,
                            "Model": k,
                            "Selected": k == v["selected"],
                            **row,
                        }
                        for kind, v in model["expert_errors"].items()
                        for k, row in v["selection"].items()
                    ]
                )
            ),
            "### Split checks",
            f"Case counts by stored month are `{model['splits']['month_counts']}`. Pairwise ID intersections are `{model['splits']['intersections']}`.",
            "Audit-only age bands with at least 50 cases are in audit.csv. Rates with no denominator are blank. Age bands do not enter routing.",
        ]
    )
    volume = focus[
        (focus.percent == 10) & focus.scenario.isin(["matched", "team mean", "cap"])
    ].copy()
    volume = volume[(volume.scenario == "matched") | (volume.policy == JOINT)]
    lines.extend(
        [
            "## Matched volume and personalization",
            "Matched rules fill the number of slots used by the joint policy. The team mean replaces individual error predictions by their row mean before routing. The cap row keeps personalized estimates.",
            table(
                volume.groupby(["scenario", "policy"])[
                    ["reviews", "actual", "actual_savings_vs_risk"]
                ]
                .mean()
                .reset_index()
            ),
        ]
    )
    if real:
        paper = focus[
            focus.scenario.isin(
                ["paper reject all", "paper classifier", "published loss"]
            )
        ]
        lines.extend(
            [
                f"Difference from 4,457 published test alerts is {model['splits']['test_delta_vs_paper']}. The release contains alert months 3–7 only. The first three months belong to upstream model development.",
                "## Separate constraint replay",
                "Published quotas use each original integer capacity and force the remaining alerts to automation. This first table uses DecisionFlow prices. These figures do not reproduce the authors' benchmark scores.",
                table(
                    focus[focus.scenario == "published quotas"]
                    .groupby("policy")[["reviews", "actual", "fn", "fp"]]
                    .mean()
                    .reset_index()
                ),
            ]
        )
        lines.extend(
            [
                "### Published error weights",
                "The next table uses FN + 0.057 × FP with no review charge, scaled per 1,000. The original quotas total 4,052. Flooring the nominal 10/11 rate gives 4,051. We retain the archive capacities. The classifier and reject-all references have no manual reviews. Model fitting and the random policy differ from OpenL2D.",
                table(
                    paper.groupby(["scenario", "policy"])[
                        ["reviews", "actual", "fn", "fp"]
                    ]
                    .mean()
                    .reset_index()
                ),
            ]
        )
    lines.extend(
        [
            "## Stress tests on the reference shift",
            "All changes below are synthetic interventions. Random uses its mean realized cost across seeds. The best observed policy is descriptive. Ties use policy order.",
            f"An extra global slot alone saves {diag['extra_global']:.2f} expected units. Adding one personal slot as well gives the following savings.",
            table(pd.DataFrame([diag["extra_personal"]])),
        ]
    )
    stress = focus[
        focus.scenario.str.startswith(
            ("offline", "redistribute", "FN ", "risk logit", "error logits")
        )
    ]
    grid = stress.groupby(["scenario", "policy"], sort=False).actual.mean().unstack()
    grid["Winner"] = grid.idxmin(axis=1)
    grid["vs cost"] = grid[RISK] - grid[JOINT]
    lines.append(table(grid[[JOINT, RISK, TOP, "Winner", "vs cost"]].reset_index()))
    lost = grid.loc[grid.index.str.startswith("offline"), JOINT]
    j = int(lost.idxmax().split()[-1])
    lines.extend(
        [
            f"Highest realized joint cost after slot loss occurs without {diag['experts'][j]}. See metrics.csv for exact counts, thresholds, times and shift loads.",
            "## A decision that went wrong",
        ]
    )
    cases = pd.read_parquet(folder / "decisions.parquet")
    cases = cases[cases.scenario == "cap"]
    a = cases[cases.policy == JOINT].set_index("case_id")
    b = cases[cases.policy == RISK].set_index("case_id").loc[a.index]
    losses = a[(a.cost > b.cost) & (a.expected < b.expected) & (a.fn | a.fp)]
    if not losses.empty:
        ix = losses.index[0]
        lines.append(
            f"Case **{ix}** had predicted risk {a.loc[ix, 'risk']:.2%}. Joint chose {a.loc[ix, 'assigned']} at estimated cost {a.loc[ix, 'expected']:.2f} against {b.loc[ix, 'assigned']} at {b.loc[ix, 'expected']:.2f} under Cost at risk. The recorded label was {int(a.loc[ix, 'label'])}. The joint route returned {int(a.loc[ix, 'decision'])} and cost {a.loc[ix, 'cost']:.2f} against {b.loc[ix, 'cost']:.2f}. One error cannot establish the cause of miscalibration."
        )
    else:
        lines.append(
            "No case met the prespecified filter of lower expected cost, higher realized cost and a wrong decision."
        )
    lines.extend(
        [
            "## Scope",
            "These are synthetic, preselected alerts with eventual labels. Historical assignment frequencies may reflect case mix. Costs use illustrative units and analyst responses are simulated. See assignments.npz for locked routes, decisions.parquet for reference replays and results.parquet for all comparisons, including matched volume and team mean ablations.",
        ]
    )
    (out / "report.md").write_text("\n\n".join(lines) + "\n", encoding="utf-8")
