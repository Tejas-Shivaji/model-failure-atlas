import math
import pandas as pd
from scipy.stats import binomtest
from sklearn.metrics import (
    accuracy_score,
    precision_recall_fscore_support,
)


def wilson_interval(successes: int, total: int, z: float = 1.96) -> list[float] | None:
    """Two-sided Wilson score interval for a binomial proportion."""
    if total <= 0:
        return None
    proportion = successes / total
    denominator = 1 + (z * z / total)
    center = (proportion + z * z / (2 * total)) / denominator
    margin = (z * math.sqrt((proportion * (1 - proportion) / total) + (z * z / (4 * total * total)))) / denominator
    return [round(max(0.0, center - margin), 4), round(min(1.0, center + margin), 4)]


def calculate_metrics(actual, predicted):
    actual = [str(v) for v in actual]
    predicted = [str(v) for v in predicted]
    if len(actual) != len(predicted):
        raise ValueError("Actual and predicted values must have the same number of rows.")
    if not actual:
        raise ValueError("At least one labelled row is required for evaluation.")

    labels = sorted(set(actual) | set(predicted))
    if len(labels) > 50:
        raise ValueError("Choose classification columns with at most 50 labels.")
    precision, recall, f1, support = precision_recall_fscore_support(
        actual, predicted, labels=labels, average=None, zero_division=0
    )
    weighted = precision_recall_fscore_support(
        actual, predicted, labels=labels, average="weighted", zero_division=0
    )
    label_index = {label: index for index, label in enumerate(labels)}
    matrix = [[0 for _ in labels] for _ in labels]
    for truth, prediction in zip(actual, predicted):
        matrix[label_index[truth]][label_index[prediction]] += 1
    correct = sum(a == p for a, p in zip(actual, predicted))
    per_class = [
        {
            "label": label,
            "precision": round(float(precision[i]), 4),
            "recall": round(float(recall[i]), 4),
            "f1": round(float(f1[i]), 4),
            "support": int(support[i]),
        }
        for i, label in enumerate(labels)
    ]
    return {
        "sample_count": len(actual),
        "accuracy": round(float(accuracy_score(actual, predicted)), 4),
        "accuracy_ci95": wilson_interval(correct, len(actual)),
        "precision_weighted": round(float(weighted[0]), 4),
        "recall_weighted": round(float(weighted[1]), 4),
        "f1_weighted": round(float(weighted[2]), 4),
        "per_class": per_class,
        "labels": labels,
        "confusion_matrix": matrix,
    }


def exact_mcnemar(actual, primary, comparison):
    """Exact two-sided McNemar test over paired prediction correctness."""
    if not len(actual) or not len(actual) == len(primary) == len(comparison):
        raise ValueError("Provide equal nonempty paired samples.")
    a_only = b_only = 0
    for truth, pred_a, pred_b in zip(actual, primary, comparison):
        a_correct = str(truth) == str(pred_a)
        b_correct = str(truth) == str(pred_b)
        if a_correct and not b_correct:
            a_only += 1
        elif b_correct and not a_correct:
            b_only += 1
    discordant = a_only + b_only
    if discordant == 0:
        p_value = 1.0
    else:
        p_value = float(binomtest(min(a_only, b_only), discordant, p=0.5, alternative="two-sided").pvalue)
    return {
        "primary_only_correct": a_only,
        "comparison_only_correct": b_only,
        "discordant_pairs": discordant,
        "p_value": round(p_value, 6),
        "interpretation": "The paired difference is statistically detectable at the 0.05 level in this sample." if p_value < 0.05 else "This sample does not provide sufficient evidence of a paired difference at the 0.05 level.",
        "caution": "This test compares paired correctness outcomes; it does not establish causation or guarantee generalization."
    }


def calculate_slices(frame, actual_col, predicted_col, feature_col):
    if feature_col not in frame.columns:
        raise ValueError(f"Feature column '{feature_col}' was not found.")
    series = frame[feature_col]
    if series.isna().all():
        raise ValueError(f"Feature column '{feature_col}' contains no usable values.")

    working = frame.loc[series.notna()].copy()
    values = working[feature_col]
    numeric = pd.to_numeric(values, errors="coerce")
    if numeric.map(math.isfinite).all() and values.nunique() > 5:
        values = numeric.astype(float)
        bins = min(5, int(values.nunique()))
        groups_by_value = pd.qcut(values, q=bins, duplicates="drop").astype(str) if values.nunique()>1 else values.astype(str)
    else:
        if values.nunique() > 100:
            raise ValueError("Choose a feature with at most 100 categories.")
        groups_by_value = values.astype(str)

    groups = []
    for group_value, subset in working.groupby(groups_by_value, observed=True, sort=True):
        metrics = calculate_metrics(subset[actual_col], subset[predicted_col])
        groups.append({
            "slice": str(group_value),
            "sample_count": metrics["sample_count"],
            "accuracy": metrics["accuracy"],
            "accuracy_ci95": metrics["accuracy_ci95"],
            "precision_weighted": metrics["precision_weighted"],
            "recall_weighted": metrics["recall_weighted"],
            "f1_weighted": metrics["f1_weighted"],
            "error_count": int((subset[actual_col].astype(str) != subset[predicted_col].astype(str)).sum()),
        })
    return sorted(groups, key=lambda row: (row["accuracy"], -row["sample_count"]))
