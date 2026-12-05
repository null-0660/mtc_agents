from __future__ import annotations

from typing import Iterable

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score


def calculate_psi(reference: Iterable, current: Iterable, bins: int = 10, epsilon: float = 1e-6) -> float:
    """Рассчитать индекс стабильности распределения (PSI) для числовых или категориальных значений."""
    ref = pd.Series(reference).dropna()
    cur = pd.Series(current).dropna()
    if ref.empty or cur.empty:
        raise ValueError("эталонная и текущая выборки должны содержать непустые значения")

    if pd.api.types.is_numeric_dtype(ref) and pd.api.types.is_numeric_dtype(cur):
        quantiles = np.linspace(0, 1, max(2, bins + 1))
        edges = np.unique(ref.quantile(quantiles).to_numpy(dtype=float))
        if len(edges) < 2:
            edges = np.array([-np.inf, np.inf])
        else:
            edges[0], edges[-1] = -np.inf, np.inf
        ref_bins = pd.cut(pd.to_numeric(ref), bins=edges, include_lowest=True)
        cur_bins = pd.cut(pd.to_numeric(cur), bins=edges, include_lowest=True)
        categories = ref_bins.cat.categories
        ref_dist = ref_bins.value_counts(normalize=True).reindex(categories, fill_value=0).to_numpy(dtype=float)
        cur_dist = cur_bins.value_counts(normalize=True).reindex(categories, fill_value=0).to_numpy(dtype=float)
    else:
        ref_s = ref.astype(str)
        cur_s = cur.astype(str)
        categories = sorted(set(ref_s.unique()) | set(cur_s.unique()))
        ref_dist = ref_s.value_counts(normalize=True).reindex(categories, fill_value=0).to_numpy(dtype=float)
        cur_dist = cur_s.value_counts(normalize=True).reindex(categories, fill_value=0).to_numpy(dtype=float)

    ref_dist = np.clip(ref_dist, epsilon, None)
    cur_dist = np.clip(cur_dist, epsilon, None)
    return float(np.sum((cur_dist - ref_dist) * np.log(cur_dist / ref_dist)))


def detect_drift(reference: pd.DataFrame, current: pd.DataFrame, columns: list[str] | None = None, threshold: float = 0.20) -> dict:
    if threshold <= 0:
        raise ValueError("threshold должен быть положительным")
    selected = columns or [column for column in reference.columns if column in current.columns]
    report = {}
    for column in selected:
        if column not in reference or column not in current:
            raise KeyError(f"Колонка {column!r} должна присутствовать в обоих наборах данных")
        psi = calculate_psi(reference[column], current[column])
        report[column] = {"psi": psi, "drift_detected": bool(psi >= threshold)}
    return {
        "threshold": float(threshold),
        "features": report,
        "drifted_features": [name for name, item in report.items() if item["drift_detected"]],
        "has_drift": any(item["drift_detected"] for item in report.values()),
    }


def subgroup_metrics(y_true, probabilities, groups, threshold: float = 0.5, min_group_size: int = 30) -> dict:
    """Сформировать отчёт по метрикам классификации для групп; малые группы помечаются, а не скрываются."""
    y = np.asarray(y_true, dtype=int)
    p = np.asarray(probabilities, dtype=float)
    g = np.asarray(groups, dtype=object)
    if not (len(y) == len(p) == len(g)):
        raise ValueError("y_true, probabilities и groups должны иметь одинаковую длину")
    if len(y) == 0:
        raise ValueError("входные данные не должны быть пустыми")
    if not 0 <= threshold <= 1:
        raise ValueError("threshold должен находиться в диапазоне [0, 1]")

    output = {}
    tprs, fprs = [], []
    for group in sorted(pd.Series(g).dropna().unique().tolist(), key=str):
        mask = g == group
        count = int(mask.sum())
        if count < min_group_size:
            output[str(group)] = {"n": count, "status": "insufficient_sample"}
            continue
        truth = y[mask]
        prediction = (p[mask] >= threshold).astype(int)
        positives = int((truth == 1).sum())
        negatives = int((truth == 0).sum())
        tp = int(((truth == 1) & (prediction == 1)).sum())
        fp = int(((truth == 0) & (prediction == 1)).sum())
        tpr = tp / positives if positives else None
        fpr = fp / negatives if negatives else None
        if tpr is not None:
            tprs.append(tpr)
        if fpr is not None:
            fprs.append(fpr)
        output[str(group)] = {
            "n": count,
            "positive_rate": float(np.mean(truth)),
            "selection_rate": float(np.mean(prediction)),
            "tpr": tpr,
            "fpr": fpr,
            "roc_auc": float(roc_auc_score(truth, p[mask])) if len(np.unique(truth)) == 2 else None,
            "status": "ok",
        }
    return {
        "threshold": float(threshold),
        "min_group_size": int(min_group_size),
        "groups": output,
        "tpr_gap": float(max(tprs) - min(tprs)) if len(tprs) >= 2 else None,
        "fpr_gap": float(max(fprs) - min(fprs)) if len(fprs) >= 2 else None,
    }
