"""Past-only fitting, disjoint calibration/selection and one observation per alert."""

import numpy as np
import pandas as pd
from scipy.special import logit
from sklearn.ensemble import GradientBoostingClassifier, HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, log_loss
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

from .data import validate
from .policies import Forecast

# Keep the published experiment's shortlist fixed when adding interactive benchmarks.
RISK_SHORTLIST = ("score", "logistic", "boost")
DESK_MODELS = (*RISK_SHORTLIST, "gb")


def quality(y, p):
    y, p = np.asarray(y, dtype=int), np.asarray(p, dtype=float)
    return {
        "n": len(y),
        "positives": int(y.sum()),
        "brier": float(np.mean((p - y) ** 2)) if len(y) else None,
        "log_loss": float(log_loss(y, p, labels=[0, 1])) if len(y) else None,
        "pr_auc": float(average_precision_score(y, p)) if y.any() else None,
    }


def calibration(y, p):
    out = []
    for group in np.array_split(np.argsort(p), min(10, len(y))):
        out.append(
            {
                "n": len(group),
                "predicted": float(np.mean(p[group])),
                "observed": float(np.mean(y[group])),
            }
        )
    return out


def _design(queue):
    x = queue.features
    fit = x.month < 6
    cols = x.drop(columns=["segment", "month"])
    scaler = StandardScaler().fit(cols.loc[fit])
    z = scaler.transform(cols)
    segments = (
        x.segment.to_numpy()[:, None] == np.unique(x.segment[fit])[None, :]
    ).astype(float)
    return pd.DataFrame(np.column_stack([z, segments]), index=x.index), pd.DataFrame(
        segments, index=x.index
    )


def _classifier(kind, seed):
    if kind == "gb":
        return GradientBoostingClassifier(
            n_estimators=80,
            max_depth=2,
            min_samples_leaf=35,
            learning_rate=0.05,
            random_state=seed,
        )
    if kind == "boost":
        return HistGradientBoostingClassifier(
            max_iter=70,
            max_leaf_nodes=12,
            min_samples_leaf=40,
            learning_rate=0.07,
            early_stopping=False,
            l2_regularization=3,
            random_state=seed,
        )
    return LogisticRegression(C=0.45, max_iter=400, random_state=seed)


def fit_risk_candidates(
    queue, events, seed=42, prices=(100, 10, 1), *, score_all=False, desk=False
):
    """Calibrate each score independently. Selection uses only the original shortlist."""
    split = queue.split()
    train, cal, select, test = split.values()
    targets = queue.features.index if score_all else test
    x, _ = _design(queue)
    y = events.fraud_bool
    stats = {}
    predictions = {}
    miss, flag, _ = prices
    with threadpool_limits(limits=1):
        for kind in DESK_MODELS if desk else RISK_SHORTLIST:
            if kind == "score":
                score = queue.features.model_score.to_numpy(float)
            else:
                model = _classifier(kind, seed).fit(x.loc[train].values, y.loc[train])
                score = logit(
                    np.clip(model.predict_proba(x.values)[:, 1], 1e-6, 1 - 1e-6)
                )
            score = pd.DataFrame({"score": score}, index=x.index)
            platt = LogisticRegression(C=100, max_iter=300).fit(
                score.loc[cal], y.loc[cal]
            )
            p = platt.predict_proba(score.loc[select])[:, 1]
            truth = y.loc[select].to_numpy(int)
            action = (
                p >= flag / (miss + flag) if miss + flag else np.zeros(len(p), bool)
            )
            cost = float(np.mean(np.where(action, (1 - truth) * flag, truth * miss)))
            stats[kind] = dict(
                **quality(truth, p),
                cost_per_alert=cost,
                calibration=calibration(truth, p),
            )
            predictions[kind] = platt.predict_proba(score.loc[targets])[:, 1]
    # Predeclared rule: minimum cost among candidates within 2% of best Brier.
    cutoff = min(stats[k]["brier"] for k in RISK_SHORTLIST) * 1.02
    winner = min(
        (k for k in RISK_SHORTLIST if stats[k]["brier"] <= cutoff),
        key=lambda k: (stats[k]["cost_per_alert"], stats[k]["brier"], k),
    )
    return predictions, {"selected": winner, "selection": stats}


def fit_risk(queue, events, seed=42, prices=(100, 10, 1), *, score_all=False):
    candidates, report = fit_risk_candidates(
        queue, events, seed, prices, score_all=score_all
    )
    return candidates[report["selected"]], report


def _rates(j, err, m, alpha):
    num = np.bincount(j, weights=err, minlength=m)
    count = np.bincount(j, minlength=m)
    prior = (err.sum() + 0.5) / (len(err) + 1)
    return (num + alpha * prior) / (count + alpha)


def _smoothing(month, j, err, m):
    scores = {}
    for alpha in (10, 50, 200):
        losses = []
        for t in (4, 5):
            earlier = month < t
            if earlier.any() and (month == t).any():
                q = _rates(j[earlier], err[earlier], m, alpha)
                losses.extend((q[j[month == t]] - err[month == t]) ** 2)
        scores[alpha] = np.mean(losses) if losses else np.inf
    return min(scores, key=scores.get)


def fit_experts(queue, events, experts, seed=42, *, score_all=False):
    x, segment = _design(queue)
    train, _, select, test = queue.split().values()
    targets = queue.features.index if score_all else test
    m = len(experts)
    which = pd.Series(
        pd.Categorical(events.assignment, categories=experts).codes, index=events.index
    )
    outputs, report = [], {}
    for label, metric in ((1, "fn"), (0, "fp")):
        fit = train[events.loc[train, "fraud_bool"] == label]
        val = select[events.loc[select, "fraud_bool"] == label]
        err = (events.loc[fit, "decision"].to_numpy() != label).astype(int)
        observed = (events.loc[val, "decision"].to_numpy() != label).astype(int)
        j = which.loc[fit].values
        v = which.loc[val].values
        counts = np.bincount(j, minlength=m)
        alpha = _smoothing(queue.features.loc[fit, "month"].values, j, err, m)
        rates = _rates(j, err, m, alpha)
        candidates = {"smoothed": rates[v]}
        models = {}

        def design(idx, analyst):
            onehot = np.eye(m)[analyst]
            interactions = onehot[:, :, None] * segment.loc[idx].values[:, None, :]
            return np.column_stack(
                [x.loc[idx].values, onehot, interactions.reshape(len(idx), -1)]
            )

        if len(np.unique(err)) == 2 and len(val):
            for kind in ["logistic", "boost"] if len(err) >= 2000 else ["logistic"]:
                model = _classifier(kind, seed).fit(design(fit, j), err)
                candidates[kind] = model.predict_proba(design(val, v))[:, 1]
                models[kind] = model
        stats = {k: quality(observed, p) for k, p in candidates.items()}
        best = min(stats, key=lambda k: stats[k]["brier"] if len(val) else 0)
        pred = np.tile(rates, (len(targets), 1))
        if best != "smoothed":
            for col in range(m):
                pred[:, col] = models[best].predict_proba(
                    design(targets, np.full(len(targets), col))
                )[:, 1]
        new = counts == 0
        if new.any():
            pred[:, new] = (
                pred[:, ~new].mean(axis=1, keepdims=True) if (~new).any() else 0.5
            )
        report[metric] = {
            "selected": best,
            "selection": stats,
            "smoothing": alpha,
            "per_expert": {
                name: {
                    "train_n": int(counts[col]),
                    "fallback": bool(new[col]),
                    "distinct_segments": int(
                        queue.features.loc[fit[j == col], "segment"].nunique()
                    ),
                    "observed_selection": quality(
                        observed[v == col], candidates[best][v == col]
                    ),
                }
                for col, name in enumerate(experts)
            },
        }
        outputs.append(pred)
    return *outputs, report


def fit(
    queue, events, experts, seed=42, prices=(100, 10, 1), risk=None, *, score_all=False
):
    """Optionally score all available months with the same fit, calibration and selection splits."""
    splits = validate(queue, events, experts)
    p, risk_stats = (
        fit_risk(queue, events, seed, prices, score_all=score_all)
        if risk is None
        else risk
    )
    with threadpool_limits(limits=1):
        fn, fp, stats = fit_experts(queue, events, experts, seed, score_all=score_all)
    targets = queue.features.index if score_all else queue.test.index
    forecast = Forecast(targets.to_numpy(str), tuple(experts), p, fn, fp)
    return forecast, {"splits": splits, "risk": risk_stats, "expert_errors": stats}
