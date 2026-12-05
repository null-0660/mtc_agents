from __future__ import annotations

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)


def classification_metrics(y_true, probabilities, threshold: float = 0.5) -> dict:
    y = np.asarray(y_true, dtype=int)
    p = np.asarray(probabilities, dtype=float)
    if y.ndim != 1 or p.ndim != 1 or len(y) != len(p):
        raise ValueError("y_true и probabilities должны быть одномерными массивами одинаковой длины")
    if len(y) == 0:
        raise ValueError("нельзя рассчитать метрики на пустой выборке")
    if not np.isin(y, [0, 1]).all():
        raise ValueError("y_true должен содержать только метки 0/1")
    if not np.isfinite(p).all() or ((p < 0) | (p > 1)).any():
        raise ValueError("probabilities должны содержать конечные значения в диапазоне [0, 1]")
    if not 0 <= threshold <= 1:
        raise ValueError("threshold должен находиться в диапазоне [0, 1]")

    predicted = (p >= threshold).astype(int)
    result = {
        "n": int(len(y)),
        "positive_rate": float(np.mean(y)),
        "threshold": float(threshold),
        "accuracy": float(accuracy_score(y, predicted)),
        "precision": float(precision_score(y, predicted, zero_division=0)),
        "recall": float(recall_score(y, predicted, zero_division=0)),
        "f1": float(f1_score(y, predicted, zero_division=0)),
        "log_loss": float(log_loss(y, np.clip(p, 1e-7, 1 - 1e-7), labels=[0, 1])),
    }
    if len(np.unique(y)) == 2:
        result["roc_auc"] = float(roc_auc_score(y, p))
        result["average_precision"] = float(average_precision_score(y, p))
    else:
        result["roc_auc"] = None
        result["average_precision"] = None
    return result


def find_best_threshold(y_true, probabilities, metric: str = "f1") -> dict:
    """Выбрать порог на валидационной выборке; не вызывать эту функцию на тестовой выборке."""
    if metric not in {"f1", "precision_at_recall_0_5"}:
        raise ValueError("metric должен иметь значение 'f1' или 'precision_at_recall_0_5'")
    y = np.asarray(y_true, dtype=int)
    p = np.asarray(probabilities, dtype=float)
    if len(y) != len(p) or len(y) == 0:
        raise ValueError("y_true и probabilities должны быть непустыми массивами одинаковой длины")
    candidates = np.linspace(0.05, 0.95, 91)
    scored = []
    for threshold in candidates:
        predicted = (p >= threshold).astype(int)
        precision = precision_score(y, predicted, zero_division=0)
        recall = recall_score(y, predicted, zero_division=0)
        f1 = f1_score(y, predicted, zero_division=0)
        score = f1 if metric == "f1" else (precision if recall >= 0.5 else -1.0)
        scored.append((float(score), float(threshold), float(precision), float(recall), float(f1)))
    best = max(scored, key=lambda row: (row[0], row[1]))
    return {
        "metric": metric,
        "score": best[0],
        "threshold": best[1],
        "precision": best[2],
        "recall": best[3],
        "f1": best[4],
    }
