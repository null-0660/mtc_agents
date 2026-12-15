"""Reproduce the ML-01 acceptance check without editing the test suite."""
import json
import os
from pathlib import Path

from mts_ml.features import feature_columns
from mts_ml.modeling import run_experiment
from mts_ml.synthetic_data import generate_dataset


if __name__ == "__main__":
    dest = Path(os.environ["TRINITY_AUDIT_DIR"])
    for extended in (False, True):
        output = dest / ("extended" if extended else "base")
        output.mkdir(parents=True, exist_ok=False)
        dataset = generate_dataset(n_users=500, n_ads=60, n_impressions=4000, seed=42)
        result = run_experiment(dataset, artifact_dir=output, engineered=extended)
        assert (output / "ctr_model.joblib").stat().st_size
        metrics = json.loads((output / "model_metrics.json").read_text(encoding="utf-8"))
        assert metrics["model_test_metrics"] == result["model_test_metrics"]
        manifest = json.loads((output / "feature_manifest.json").read_text(encoding="utf-8"))
        numeric, categorical = feature_columns(engineered=extended)
        assert set(manifest["numeric"]) == set(numeric)
        assert set(manifest["categorical"]) == set(categorical)
        assert not set(numeric + categorical).intersection({"clicked", "converted", "impression_id", "request_id"})
        print(output.name, "OK", metrics["model_test_metrics"]["roc_auc"])
