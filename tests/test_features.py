from mts_ml.features import make_feature_frame


def test_feature_engineering_is_leakage_safe(dataset):
    X, y, timestamps = make_feature_frame(dataset, engineered=True)
    assert len(X) == len(y) == len(timestamps)
    assert "clicked" not in X.columns
    assert "converted" not in X.columns
    assert {"category_match", "event_hour", "day_of_week", "bid_log"}.issubset(X.columns)
    assert set(y.unique()).issubset({0, 1})


def test_base_and_engineered_feature_sets_differ(dataset):
    base, _, _ = make_feature_frame(dataset, engineered=False)
    advanced, _, _ = make_feature_frame(dataset, engineered=True)
    assert len(advanced.columns) > len(base.columns)


def test_engineered_features_do_not_reduce_auc_on_fixed_demo_seed(dataset):
    from mts_ml.modeling import run_experiment

    base = run_experiment(dataset, engineered=False)
    engineered = run_experiment(dataset, engineered=True)
    base_auc = base["model_test_metrics"]["roc_auc"]
    engineered_auc = engineered["model_test_metrics"]["roc_auc"]
    assert engineered_auc >= base_auc - 0.01
