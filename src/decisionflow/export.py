"""Write only server-computed desk data to a local, content-addressed CSV."""

import csv
from hashlib import sha256
from io import StringIO
from pathlib import Path

from .data import FIRST_TEST
from .policies import AUTO

INDICATORS = (
    "cost_per_case",
    "review_spend",
    "net_vs_auto",
    "net_per_review",
    "roi",
    "precision",
    "recall",
    "f1",
    "false_positive_rate",
)


# Rates and their gaps stay in fractional units in CSV. The UI converts them to percent.
FORECAST_INDICATORS = ("accuracy", *(k for k in INDICATORS if k != "review_spend"))
FORECAST_COLUMNS = (
    "predicted_period_cost",
    "period_cost_gap",
    "predicted_period_savings",
    "period_savings_gap",
    "misses_gap",
    "false_flags_gap",
    *(column for k in FORECAST_INDICATORS for column in (f"predicted_{k}", f"{k}_gap")),
)


def forecast_columns(scope, name, baseline, n):
    """Report observed minus expected on the same applications and routes."""
    p, a = scope["predicted"][name], scope["counts"][name]
    cost = p["expected"] * n / 1000
    savings = (scope["predicted"][baseline]["expected"] - p["expected"]) * n / 1000
    actual_savings = (scope["counts"][baseline]["actual"] - a["actual"]) * n / 1000
    yield from (
        cost,
        a["actual"] * n / 1000 - cost,
        savings,
        actual_savings - savings,
        a["fn"] - p["fn"],
        a["fp"] - p["fp"],
    )
    for k in FORECAST_INDICATORS:
        yield p[k]
        yield None if p[k] is None or a[k] is None else a[k] - p[k]


def save_csv(directory: Path, data: dict, team: str, selection: dict) -> dict:
    kind = selection["type"]
    count = len(data["ids"])
    shown = data["shown"]
    metric = "actual" if shown else "expected"
    phase = "Realized" if shown else "Expected"
    policy, baseline = data["policy"], data["baseline"]

    def expert(j):
        return data["experts"][j].replace("standard#", "Analyst ")

    def route(j, i):
        if j >= 0:
            return expert(j)
        return "Auto flag" if data["decision"][i] else "Auto clear"

    context = {
        "run": data["run"],
        "phase": phase,
        "month": data["month"]
        if data["endMonth"] == data["month"]
        else f"{data['month']}-{data['endMonth']}",
        "start_month": data["month"],
        "end_month": data["endMonth"],
        "stage": data["stage"],
        "team": team,
        "risk_model": data["riskModel"],
        "model_choice": data["modelChoice"],
        "source": "FiFAR v1" if data["mode"] == "FiFAR" else "Synthetic demo",
        "seed": data["seed"],
        "budget_percent": data["budget"],
        "budget_slots": data["k"],
        "available_slots": sum(data["limits"]),
        "offline": expert(data["offline"]) if data["offline"] >= 0 else "",
        "half_capacity": data["half"],
        "miss_price": data["prices"][0],
        "false_flag_price": data["prices"][1],
        "review_fee": data["prices"][2],
    }
    output = StringIO(newline="")
    writer = csv.writer(output)
    if kind == "cases":
        indices = selection["indices"]
        if (
            not isinstance(indices, list)
            or len(indices) > count
            or any(type(i) is not int or not 0 <= i < count for i in indices)
            or len(set(indices)) != len(indices)
        ):
            raise ValueError("Invalid alert selection")
        observed = (
            ["label", "action", "baseline_action", "cost", "baseline_cost"]
            if shown
            else []
        )
        writer.writerow(
            [
                "case_id",
                "week_in_month",
                "risk",
                "policy",
                "baseline",
                "policy_route",
                "baseline_route",
                "expected_cost",
                "estimated_savings",
                "savings",
                *observed,
                "route_digest",
                *context,
            ]
        )
        for i in indices:
            pos, local = divmod(i, data["monthSize"])
            week = 1 + sum(
                local >= k * (data["monthSize"] // 4) + min(k, data["monthSize"] % 4)
                for k in (1, 2, 3)
            )
            ctx = dict(context, month=data["month"] + pos)
            if "months" in data:
                ctx["stage"] = data["months"][ctx["month"] - 1]["stage"]
            saved = data["estimatedSavings"][i]
            realized = data["baseCost"][i] - data["cost"][i] if shown else saved
            actual = (
                [
                    data[k][i]
                    for k in ("label", "choice", "baselineChoice", "cost", "baseCost")
                ]
                if shown
                else []
            )
            writer.writerow(
                [
                    data["ids"][i],
                    week,
                    data["risk"][i],
                    policy,
                    baseline,
                    route(data["routes"][i], i),
                    route(data["compare"][i], i),
                    data["planned"][i],
                    saved,
                    realized,
                    *actual,
                    data["digest"],
                    *ctx.values(),
                ]
            )
    elif kind in ("months", "periods", "weeks"):
        if not shown or "months" not in data:
            raise ValueError("This view has no monthly replay")
        writer.writerow(
            [
                "policy",
                "baseline",
                "week_in_month",
                "applications",
                "period_cost",
                "fraud",
                "correct",
                "accuracy",
                "caught_fraud",
                "misses",
                "false_flags",
                "reviews",
                "predicted_misses",
                "predicted_false_flags",
                "predicted_cost_per_1000",
                "cost_per_1000",
                "savings_per_1000",
                "baseline_cost_per_1000",
                "auto_cost_per_1000",
                "cohort",
                *INDICATORS,
                "brier",
                "pr_auc",
                "selected_route_digest",
                "period_savings",
                *FORECAST_COLUMNS,
                *context,
            ]
        )
        for block in data["months"]:
            if (
                kind != "months"
                and not data["month"] <= block["month"] <= data["endMonth"]
            ):
                continue
            for item in block["weeks"] if kind == "weeks" else [block]:
                q = item["quality"]
                ctx = dict(
                    context,
                    month=item["month"],
                    stage=item["stage"],
                    budget_slots=data["monthlyK"],
                    available_slots=sum(data["limits"])
                    // (data["endMonth"] - data["month"] + 1),
                )
                if kind == "months":
                    ctx.update(start_month=1, end_month=len(data["months"]))
                for name in data["policies"]:
                    values = item["counts"][name]
                    correct = q["n"] - values["fn"] - values["fp"]
                    writer.writerow(
                        [
                            name,
                            baseline,
                            item.get("week", ""),
                            q["n"],
                            values["actual"] * q["n"] / 1000,
                            q["positives"],
                            correct,
                            correct / q["n"],
                            q["positives"] - values["fn"],
                            values["fn"],
                            values["fp"],
                            values["reviews"],
                            item["predicted"][name]["fn"],
                            item["predicted"][name]["fp"],
                            values["expected"],
                            values["actual"],
                            item["counts"][baseline]["actual"] - values["actual"],
                            item["counts"][baseline]["actual"],
                            item["counts"][AUTO]["actual"],
                            "extension" if item["month"] > FIRST_TEST else "original",
                            *(values[k] for k in INDICATORS),
                            q["brier"],
                            q["pr_auc"],
                            block["digest"],
                            (item["counts"][baseline]["actual"] - values["actual"])
                            * q["n"]
                            / 1000,
                            *forecast_columns(item, name, baseline, q["n"]),
                            *ctx.values(),
                        ]
                    )
    elif kind == "models":
        if not shown or "modelComparison" not in data:
            raise ValueError("This view has no model comparison")
        writer.writerow(
            [
                "policy",
                "active",
                "validation_winner",
                "validation_n",
                "validation_brier",
                "validation_ap",
                "validation_auto_cost_per_case",
                "applications",
                "brier",
                "average_precision",
                "log_loss",
                "predicted_fraud",
                "fraud",
                "predicted_cost",
                "period_cost",
                "cost_minus_prediction",
                "reviews",
                "misses",
                "false_flags",
                *context,
            ]
        )
        for name, row in data["modelComparison"].items():
            val, q = row["validation"], row["quality"]
            ctx = dict(context, risk_model=name)
            writer.writerow(
                [
                    policy,
                    name == data["riskModel"],
                    name == data["validationWinner"],
                    val["n"],
                    val["brier"],
                    val["pr_auc"],
                    val["cost_per_alert"],
                    q["n"],
                    q["brier"],
                    q["pr_auc"],
                    q["log_loss"],
                    row["predictedFraud"],
                    q["positives"],
                    row["predictedCost"],
                    row["total"],
                    row["total"] - row["predictedCost"],
                    row["reviews"],
                    row["fn"],
                    row["fp"],
                    *ctx.values(),
                ]
            )
    elif kind == "strategies":
        writer.writerow(
            [
                "policy",
                "baseline",
                "reviews",
                "misses",
                "false_flags",
                "expected_cost_per_1000",
                "predicted_savings_per_1000",
                "predicted_misses",
                "predicted_false_flags",
                "cost_per_1000",
                "savings_per_1000",
                "baseline_cost_per_1000",
                "auto_cost_per_1000",
                "changed_routes",
                "applications",
                "period_cost",
                "period_savings",
                *(["accuracy", *INDICATORS, *FORECAST_COLUMNS] if shown else []),
                *context,
            ]
        )
        for name in data["policies"]:
            row = data["counts"][name]
            writer.writerow(
                [
                    name,
                    baseline,
                    row["reviews"],
                    row["fn"],
                    row["fp"],
                    data["predicted"][name]["expected"],
                    data["predicted"][baseline]["expected"]
                    - data["predicted"][name]["expected"],
                    data["predicted"][name]["fn"],
                    data["predicted"][name]["fp"],
                    row[metric],
                    data["counts"][baseline][metric] - row[metric],
                    data["counts"][baseline][metric],
                    data["counts"][AUTO][metric],
                    data["movement"][name],
                    count,
                    row[metric] * count / 1000,
                    (data["counts"][baseline][metric] - row[metric]) * count / 1000,
                    *(
                        [
                            row["accuracy"],
                            *(row[k] for k in INDICATORS),
                            *forecast_columns(data, name, baseline, count),
                        ]
                        if shown
                        else []
                    ),
                    *context.values(),
                ]
            )
    else:
        raise ValueError("Invalid export type")
    body = output.getvalue()
    digest = sha256(body.encode()).hexdigest()[:16]
    directory.mkdir(parents=True, exist_ok=True)
    file = directory / f"decisionflow-{kind}-{phase.lower()}-{digest}.csv"
    try:
        with file.open("x", encoding="utf-8-sig", newline="") as stream:
            stream.write(body)
    except FileExistsError:
        if file.read_bytes() != body.encode("utf-8-sig"):
            raise ValueError(
                "A different file already exists at the export path"
            ) from None
    lines = body.splitlines()
    return {
        "path": str(file.resolve()),
        "kind": kind,
        "rows": len(lines) - 1,
        "preview": "\n".join(lines[:7]),
    }
