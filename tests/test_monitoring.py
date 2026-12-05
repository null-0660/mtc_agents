import numpy as np
import pandas as pd
import pytest

from mts_ml.monitoring import calculate_psi, detect_drift, subgroup_metrics


def test_psi_is_low_for_similar_distributions():
    rng = np.random.default_rng(42)
    reference = rng.normal(0, 1, 2000)
    current = rng.normal(0, 1, 2000)
    assert calculate_psi(reference, current) < 0.10


def test_drift_detection_flags_shifted_feature():
    rng = np.random.default_rng(42)
    reference = pd.DataFrame({"age": rng.normal(30, 4, 1000), "device": rng.choice(["mobile", "desktop"], 1000)})
    current = pd.DataFrame({"age": rng.normal(50, 4, 1000), "device": rng.choice(["mobile", "desktop"], 1000)})
    report = detect_drift(reference, current, threshold=0.20)
    assert report["has_drift"] is True
    assert "age" in report["drifted_features"]


def test_subgroup_report_marks_small_groups():
    y = np.array([0, 1, 0, 1, 0, 1, 0, 1])
    p = np.array([0.1, 0.8, 0.2, 0.9, 0.1, 0.7, 0.4, 0.6])
    groups = np.array(["mobile"] * 6 + ["tablet"] * 2)
    report = subgroup_metrics(y, p, groups, min_group_size=4)
    assert report["groups"]["mobile"]["status"] == "ok"
    assert report["groups"]["tablet"]["status"] == "insufficient_sample"


def test_psi_rejects_empty_data():
    with pytest.raises(ValueError):
        calculate_psi([], [1, 2, 3])


def test_psi_handles_new_categorical_level():
    reference = ["mobile", "mobile", "desktop", "desktop"] * 20
    current = ["mobile", "tablet", "tablet", "tablet"] * 20
    value = calculate_psi(reference, current)
    assert value > 0.20


def test_subgroup_report_keeps_auc_undefined_for_single_class_group():
    y = np.array([1, 1, 1, 1, 0, 1, 0, 1])
    p = np.array([0.8, 0.7, 0.9, 0.6, 0.2, 0.7, 0.1, 0.8])
    groups = np.array(["loyal"] * 4 + ["new"] * 4)
    report = subgroup_metrics(y, p, groups, min_group_size=4)
    assert report["groups"]["loyal"]["roc_auc"] is None
    assert report["groups"]["loyal"]["fpr"] is None
