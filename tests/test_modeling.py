import numpy as np
import pytest
import mts_ml.modeling as modeling
from sklearn.metrics import f1_score, precision_score, recall_score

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


def _imbalanced(shift=0.0):
    """5% положительного класса; оптимальный порог зависит от данных."""
    y = np.array([0] * 190 + [1] * 10)
    p = np.concatenate([np.linspace(0.01, 0.20, 190),
                        np.linspace(0.31, 0.40, 10)]) + shift
    return y, p


def _check_report(y, p, result):
    for key in ("threshold", "precision", "recall", "f1"):
        assert key in result, f"в отчёте нет {key}"
    threshold = result["threshold"]
    assert 0 <= threshold <= 1
    pred = p >= threshold
    actual = {
        "precision": precision_score(y, pred, zero_division=0),
        "recall": recall_score(y, pred, zero_division=0),
        "f1": f1_score(y, pred, zero_division=0),
    }
    for key, value in actual.items():
        assert result[key] == pytest.approx(value), key
    return actual


def test_threshold_report_keys():
    y, p = _imbalanced()
    _check_report(y, p, find_best_threshold(y, p))


@pytest.mark.parametrize("shift", [0.0, 0.55])
def test_imbalanced_f1_beats_default_threshold(shift):
    y, p = _imbalanced(shift)
    result = find_best_threshold(y, p, metric="f1")
    actual = _check_report(y, p, result)
    default = f1_score(y, p >= 0.5, zero_division=0)
    assert actual["f1"] > default
    assert actual["f1"] == pytest.approx(1.0)
    assert 0.20 + shift < result["threshold"] <= 0.31 + shift


@pytest.mark.parametrize("shift", [0.0, -0.10])
def test_precision_at_recall_half(shift):
    """Несбалансированный пример: максимум precision != максимум F1."""
    y = np.array([1] * 6 + [0] * 94)
    p = np.array([0.93, 0.83, 0.73, 0.63, 0.43, 0.33,
                  0.87, 0.67, 0.53, 0.46] + [0.12] * 90) + shift
    result = find_best_threshold(y, p, metric="precision_at_recall_0_5")
    actual = _check_report(y, p, result)
    assert actual["recall"] >= 0.5
    # Независимый oracle: все различные варианты прогнозов возникают
    # на уникальных значениях вероятностей (и границах диапазона).
    candidates = np.unique(np.r_[0, p, 1])
    feasible = [precision_score(y, p >= t, zero_division=0)
                for t in candidates
                if recall_score(y, p >= t, zero_division=0) >= 0.5]
    assert actual["precision"] == pytest.approx(max(feasible))
    assert actual["precision"] == pytest.approx(0.75)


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
        seen.append(np.asarray(y_true).copy())
        return real(y_true, probabilities, metric=metric)

    monkeypatch.setattr(modeling, "find_best_threshold", spy)
    result = modeling.run_experiment(dataset, engineered=False)
    _, labels, timestamps = make_feature_frame(dataset, engineered=False)
    _, validation, _ = temporal_indices(timestamps)
    assert len(seen) == 1
    assert len(seen[0]) == result["n_validation"]
    np.testing.assert_array_equal(seen[0], labels.iloc[validation].to_numpy())
    assert result["model_test_metrics"]["threshold"] == result["threshold_selection"]["threshold"]
