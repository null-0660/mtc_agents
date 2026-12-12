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


# ---------- ML-03: выбор порога для несбалансированной целевой переменной ----------
import pytest  # noqa: E402

import mts_ml.modeling as modeling  # noqa: E402


def _imbalanced():
    """5% положительного класса: 190 отрицательных с вероятностями 0.00–0.30 и 10 положительных 0.62–0.90."""
    y = np.array([0] * 190 + [1] * 10)
    p = np.concatenate([np.linspace(0.0, 0.30, 190), np.linspace(0.62, 0.90, 10)])
    return y, p


def test_threshold_report_keys():
    result = find_best_threshold(*_imbalanced())
    for key in ("threshold", "precision", "recall", "f1"):
        assert key in result, f"в отчёте нет {key}"
    assert 0 <= result["threshold"] <= 1


def test_imbalanced_f1_beats_default_threshold():
    """На несбалансированных классах подобранный по F1 порог отделяет классы, а не стоит на 0.5 «по умолчанию»."""
    y, p = _imbalanced()
    result = find_best_threshold(y, p, metric="f1")
    assert result["f1"] == pytest.approx(1.0)
    assert result["precision"] == pytest.approx(1.0)
    assert result["recall"] == pytest.approx(1.0)
    assert 0.30 < result["threshold"] <= 0.62


def test_precision_at_recall_half():
    """Режим «precision при recall ≥ 0.5»: максимальная precision среди порогов, где recall не ниже 0.5."""
    y = np.array([1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0])
    p = np.array([0.93, 0.83, 0.73, 0.63, 0.23, 0.17, 0.87, 0.67, 0.43, 0.33, 0.13, 0.07, 0.03, 0.02])
    result = find_best_threshold(y, p, metric="precision_at_recall_0_5")
    assert result["recall"] >= 0.5
    assert result["precision"] == pytest.approx(0.75)
    assert 0.67 < result["threshold"] <= 0.73


@pytest.mark.parametrize(
    "y, p, metric",
    [
        ([0, 1], [0.2, 0.8], "accuracy"),  # неизвестная метрика
        ([0, 1, 1], [0.2, 0.8], "f1"),  # разная длина
        ([], [], "f1"),  # пустые данные
    ],
)
def test_threshold_bad_input(y, p, metric):
    with pytest.raises(ValueError):
        find_best_threshold(np.array(y), np.array(p), metric=metric)


def test_threshold_selected_on_validation_only(dataset, monkeypatch):
    """run_experiment подбирает порог только на валидационной выборке, тестовая не участвует."""
    seen = []
    real = modeling.find_best_threshold

    def spy(y_true, probabilities, metric="f1"):
        seen.append(len(y_true))
        return real(y_true, probabilities, metric=metric)

    monkeypatch.setattr(modeling, "find_best_threshold", spy)
    result = modeling.run_experiment(dataset, engineered=False)
    assert seen == [result["n_validation"]]
    assert result["model_test_metrics"]["threshold"] == result["threshold_selection"]["threshold"]
