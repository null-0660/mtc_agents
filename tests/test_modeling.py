import numpy as np

from mts_ml.metrics import find_best_threshold
from mts_ml.modeling import run_experiment, temporal_indices
from mts_ml.features import make_feature_frame


def test_temporal_split_is_ordered(dataset):
    _, _, timestamps = make_feature_frame(dataset)
    train, validation, test = temporal_indices(timestamps)
    assert timestamps.iloc[train].max() <= timestamps.iloc[validation].min()
    assert timestamps.iloc[validation].max() <= timestamps.iloc[test].min()


def test_threshold_search_returns_valid_threshold():
    y = np.array([0, 0, 1, 0, 1, 1, 0, 1])
    p = np.array([0.1, 0.2, 0.8, 0.3, 0.7, 0.6, 0.4, 0.9])
    result = find_best_threshold(y, p)
    assert 0.05 <= result["threshold"] <= 0.95
    assert result["f1"] > 0.7


def test_ctr_model_beats_random_ranker(dataset, tmp_path):
    result = run_experiment(dataset, artifact_dir=tmp_path, engineered=True)
    metrics = result["model_test_metrics"]
    assert metrics["roc_auc"] is not None
    assert metrics["roc_auc"] > 0.55
    assert result["auc_lift_vs_dummy"] > 0.05
    assert (tmp_path / "ctr_model.joblib").exists()
    assert (tmp_path / "model_metrics.json").exists()
