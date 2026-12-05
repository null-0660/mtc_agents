from __future__ import annotations

import argparse
import json
from pathlib import Path

import joblib
import pandas as pd

from .features import make_feature_frame
from .modeling import run_experiment, temporal_indices
from .monitoring import detect_drift, subgroup_metrics
from .synthetic_data import generate_dataset, load_dataset, save_dataset
from .validation import validate_dataset


def main() -> None:
    parser = argparse.ArgumentParser(description="Референсный ML-проект для кейса МТС")
    commands = parser.add_subparsers(dest="command", required=True)

    gen = commands.add_parser("generate", help="сгенерировать синтетические данные о пользователях, рекламе, RTB-запросах и показах")
    gen.add_argument("--output", default="data/generated")
    gen.add_argument("--users", type=int, default=1500)
    gen.add_argument("--ads", type=int, default=120)
    gen.add_argument("--impressions", type=int, default=12000)
    gen.add_argument("--seed", type=int, default=42)

    val = commands.add_parser("validate", help="проверить CSV-таблицы")
    val.add_argument("--data", default="data/generated")

    train = commands.add_parser("train", help="обучить и оценить CTR-модель")
    train.add_argument("--data", default="data/generated")
    train.add_argument("--artifacts", default="artifacts")

    compare = commands.add_parser("compare-features", help="сравнить baseline без производных признаков и модель с ними")
    compare.add_argument("--data", default="data/generated")
    compare.add_argument("--output", default="results/feature_comparison.json")

    drift = commands.add_parser("drift", help="сравнить распределения эталонной и текущей выборок")
    drift.add_argument("--reference", required=True, help="CSV с эталонными данными")
    drift.add_argument("--current", required=True, help="CSV с текущими данными")
    drift.add_argument("--columns", default="", help="список колонок через запятую; по умолчанию общие колонки")
    drift.add_argument("--threshold", type=float, default=0.20)
    drift.add_argument("--output", default="results/drift_report.json")

    segments = commands.add_parser("segments", help="оценить качество модели по группам пользователей на test")
    segments.add_argument("--data", default="data/demo")
    segments.add_argument("--artifacts", default="artifacts")
    segments.add_argument("--group-by", choices=["device_type", "region"], default="device_type")
    segments.add_argument("--min-group-size", type=int, default=30)
    segments.add_argument("--output", default="results/segment_report.json")

    args = parser.parse_args()
    if args.command == "generate":
        dataset = generate_dataset(args.users, args.ads, args.impressions, args.seed)
        save_dataset(dataset, args.output)
        print(json.dumps({name: len(frame) for name, frame in dataset.items()}, ensure_ascii=False, indent=2))
    elif args.command == "validate":
        report = validate_dataset(load_dataset(args.data))
        print(json.dumps(report, ensure_ascii=False, indent=2))
        if not report["ok"]:
            raise SystemExit(1)
    elif args.command == "train":
        result = run_experiment(load_dataset(args.data), args.artifacts)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    elif args.command == "compare-features":
        dataset = load_dataset(args.data)
        base = run_experiment(dataset, engineered=False)
        engineered = run_experiment(dataset, engineered=True)
        base_metrics = base["model_test_metrics"]
        engineered_metrics = engineered["model_test_metrics"]
        result = {
            "dataset_seed": "фиксированный seed исходного набора",
            "base_model": base_metrics,
            "engineered_model": engineered_metrics,
            "roc_auc_uplift": (engineered_metrics["roc_auc"] - base_metrics["roc_auc"])
            if base_metrics["roc_auc"] is not None and engineered_metrics["roc_auc"] is not None else None,
            "average_precision_uplift": (engineered_metrics["average_precision"] - base_metrics["average_precision"])
            if base_metrics["average_precision"] is not None and engineered_metrics["average_precision"] is not None else None,
            "note": "сравнение выполнено на одном и том же хронологическом разбиении; тестовая выборка используется только для итоговой оценки",
        }
        output = Path(args.output)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(result, ensure_ascii=False, indent=2))
    elif args.command == "drift":
        reference = pd.read_csv(args.reference)
        current = pd.read_csv(args.current)
        columns = [item.strip() for item in args.columns.split(",") if item.strip()] or None
        result = detect_drift(reference, current, columns=columns, threshold=args.threshold)
        output = Path(args.output)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(result, ensure_ascii=False, indent=2))
    elif args.command == "segments":
        dataset = load_dataset(args.data)
        X, y, timestamps = make_feature_frame(dataset, engineered=False)
        _, _, test_idx = temporal_indices(timestamps)
        model_path = Path(args.artifacts) / "ctr_model.joblib"
        metrics_path = Path(args.artifacts) / "model_metrics.json"
        if not model_path.exists() or not metrics_path.exists():
            raise FileNotFoundError("Сначала обучите модель командой train, чтобы появились ctr_model.joblib и model_metrics.json")
        model = joblib.load(model_path)
        saved_metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
        threshold = float(saved_metrics["threshold_selection"]["threshold"])
        probabilities = model.predict_proba(X.iloc[test_idx])[:, 1]
        result = subgroup_metrics(
            y.iloc[test_idx].to_numpy(),
            probabilities,
            X.iloc[test_idx][args.group_by].to_numpy(),
            threshold=threshold,
            min_group_size=args.min_group_size,
        )
        result["group_by"] = args.group_by
        result["evaluation_split"] = "chronological holdout test"
        result["note"] = "диагностические метрики на синтетических данных; не являются юридической сертификацией справедливости модели"
        output = Path(args.output)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
