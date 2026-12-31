import pandas as pd
import pytest

from app.services.metrics import calculate_metrics, calculate_slices, exact_mcnemar, wilson_interval


def test_metrics_for_perfect_predictions():
    result = calculate_metrics(["yes", "no", "yes"], ["yes", "no", "yes"])
    assert result["accuracy"] == 1.0
    assert result["f1_weighted"] == 1.0
    assert result["sample_count"] == 3
    assert result["accuracy_ci95"] is not None
    assert result["per_class"][0]["support"] + result["per_class"][1]["support"] == 3


def test_metrics_for_mixed_predictions():
    result = calculate_metrics(["A", "A", "B", "B"], ["A", "B", "B", "B"])
    assert result["accuracy"] == 0.75
    assert result["sample_count"] == 4
    assert result["confusion_matrix"] == [[1, 1], [0, 2]]


def test_zero_division_is_handled():
    result = calculate_metrics(["cat", "cat"], ["dog", "dog"])
    assert result["accuracy"] == 0.0
    assert result["precision_weighted"] == 0.0
    assert result["per_class"][0]["recall"] == 0.0


def test_metrics_reject_mismatched_or_empty_inputs():
    with pytest.raises(ValueError, match="same number"):
        calculate_metrics(["a"], [])
    with pytest.raises(ValueError, match="At least one"):
        calculate_metrics([], [])


def test_wilson_interval_bounds():
    interval = wilson_interval(8, 10)
    assert interval is not None
    assert interval[0] < 0.8 < interval[1]
    assert wilson_interval(0, 0) is None


def test_exact_mcnemar_detects_asymmetric_disagreements():
    result = exact_mcnemar([1] * 10, [1] * 10, [0] * 10)
    assert result["discordant_pairs"] == 10
    assert result["p_value"] < 0.05


def test_numeric_slices_are_quantile_buckets():
    frame = pd.DataFrame({
        "actual": [0, 1] * 15,
        "predicted": [0, 1, 1, 1, 0, 0] * 5,
        "age": list(range(21, 51)),
    })
    slices = calculate_slices(frame, "actual", "predicted", "age")
    assert len(slices) == 5
    assert sum(item["sample_count"] for item in slices) == 30
    assert all("accuracy_ci95" in item for item in slices)


def test_categorical_slices_group_values():
    frame = pd.DataFrame({"actual": [0, 1, 0, 1], "predicted": [0, 0, 0, 1], "team": ["A", "A", "B", "B"]})
    slices = calculate_slices(frame, "actual", "predicted", "team")
    assert {item["slice"] for item in slices} == {"A", "B"}
    assert sum(item["sample_count"] for item in slices) == 4


def test_slice_missing_feature_values_are_excluded():
    frame = pd.DataFrame({"actual": [0, 1, 0], "predicted": [0, 0, 1], "group": ["A", None, "B"]})
    slices = calculate_slices(frame, "actual", "predicted", "group")
    assert sum(item["sample_count"] for item in slices) == 2
