from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from .features import feature_columns, make_feature_frame
from .metrics import classification_metrics, find_best_threshold


def make_model_pipeline(engineered: bool = True) -> Pipeline:
    numeric_features, categorical_features = feature_columns(engineered=engineered)
    numeric_pipeline = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
    ])
    categorical_pipeline = Pipeline([
        ("imputer", SimpleImputer(strategy="most_frequent")),
        ("onehot", OneHotEncoder(handle_unknown="ignore")),
    ])
    preprocessor = ColumnTransformer([
        ("numeric", numeric_pipeline, numeric_features),
        ("categorical", categorical_pipeline, categorical_features),
    ])
    return Pipeline([
        ("preprocessor", preprocessor),
        ("classifier", LogisticRegression(max_iter=1_000, solver="liblinear", random_state=42)),
    ])


def temporal_indices(timestamps: pd.Series, train_fraction: float = 0.70, validation_fraction: float = 0.15):
    if not 0 < train_fraction < 1 or not 0 < validation_fraction < 1 or train_fraction + validation_fraction >= 1:
        raise ValueError("доли обучающей и валидационной выборок должны быть положительными, а их сумма — меньше 1")
    order = np.argsort(pd.to_datetime(timestamps).to_numpy(), kind="stable")
    n = len(order)
    train_end = int(n * train_fraction)
    validation_end = int(n * (train_fraction + validation_fraction))
    if train_end < 2 or validation_end <= train_end or validation_end >= n:
        raise ValueError("недостаточно строк для временного разделения на обучающую, валидационную и тестовую выборки")
    return order[:train_end], order[train_end:validation_end], order[validation_end:]


def run_experiment(dataset: dict, artifact_dir: str | Path | None = None, engineered: bool = False) -> dict:
    """Обучить CTR-модель, подобрать порог на валидационной выборке и оценить модель на отложенной тестовой выборке."""
    X, y, timestamps = make_feature_frame(dataset, engineered=engineered)
    train_idx, val_idx, test_idx = temporal_indices(timestamps)

    X_train, y_train = X.iloc[train_idx], y.iloc[train_idx]
    X_val, y_val = X.iloc[val_idx], y.iloc[val_idx]
    X_test, y_test = X.iloc[test_idx], y.iloc[test_idx]

    model = make_model_pipeline(engineered=engineered)
    model.fit(X_train, y_train)
    val_prob = model.predict_proba(X_val)[:, 1]
    threshold_info = find_best_threshold(y_val, val_prob, metric="f1")
    test_prob = model.predict_proba(X_test)[:, 1]
    model_metrics = classification_metrics(y_test, test_prob, threshold=threshold_info["threshold"])

    dummy = DummyClassifier(strategy="prior")
    dummy.fit(np.zeros((len(y_train), 1)), y_train)
    dummy_prob = dummy.predict_proba(np.zeros((len(y_test), 1)))[:, 1]
    dummy_metrics = classification_metrics(y_test, dummy_prob, threshold=0.5)

    results = {
        "model": "logistic_regression_ctr",
        "feature_set": "engineered" if engineered else "base",
        "split": "chronological 70/15/15",
        "n_total": int(len(X)),
        "n_train": int(len(train_idx)),
        "n_validation": int(len(val_idx)),
        "n_test": int(len(test_idx)),
        "positive_rate_total": float(y.mean()),
        "threshold_selection": threshold_info,
        "model_test_metrics": model_metrics,
        "dummy_test_metrics": dummy_metrics,
        "auc_lift_vs_dummy": None if model_metrics["roc_auc"] is None else float(model_metrics["roc_auc"] - (dummy_metrics["roc_auc"] or 0.5)),
    }

    if artifact_dir is not None:
        output = Path(artifact_dir)
        output.mkdir(parents=True, exist_ok=True)
        joblib.dump(model, output / "ctr_model.joblib")
        with (output / "model_metrics.json").open("w", encoding="utf-8") as handle:
            json.dump(results, handle, ensure_ascii=False, indent=2)
        feature_manifest = {
            "numeric": feature_columns(engineered)[0],
            "categorical": feature_columns(engineered)[1],
            "excluded_target_or_post_event_columns": ["clicked", "converted", "impression_id", "request_id"],
        }
        with (output / "feature_manifest.json").open("w", encoding="utf-8") as handle:
            json.dump(feature_manifest, handle, ensure_ascii=False, indent=2)
    return results
