from mts_ml.synthetic_data import inject_anomalies
from mts_ml.validation import validate_dataset


def test_validator_detects_invalid_age_bid_and_foreign_key(dataset):
    damaged = inject_anomalies(dataset, rate=0.02, seed=2)
    report = validate_dataset(damaged)
    assert report["ok"] is False
    rules = {error["rule"] for error in report["errors"]}
    assert "age_range" in rules
    assert "positive_bid_cpm" in rules
    assert "fk_user_id_users" in rules


def test_validator_returns_clear_errors_for_missing_table(dataset):
    partial = dict(dataset)
    partial.pop("ads")
    report = validate_dataset(partial)
    assert report["ok"] is False
    assert any(error["rule"] == "table_exists" for error in report["errors"])


def test_validator_detects_duplicate_primary_key(dataset):
    damaged = {name: frame.copy(deep=True) for name, frame in dataset.items()}
    damaged["users"].loc[1, "user_id"] = damaged["users"].loc[0, "user_id"]
    report = validate_dataset(damaged)
    assert report["ok"] is False
    assert any(error["rule"] == "primary_key_unique" for error in report["errors"])


def test_validator_detects_invalid_category(dataset):
    damaged = {name: frame.copy(deep=True) for name, frame in dataset.items()}
    damaged["users"].loc[0, "device_type"] = "smart_toaster"
    report = validate_dataset(damaged)
    assert report["ok"] is False
    assert any(error["rule"] == "allowed_values_device_type" for error in report["errors"])


def test_validator_detects_null_required_value(dataset):
    damaged = {name: frame.copy(deep=True) for name, frame in dataset.items()}
    damaged["users"].loc[0, "region"] = None
    report = validate_dataset(damaged)
    assert report["ok"] is False
    assert any(error["rule"] == "not_null_region" for error in report["errors"])


def test_validator_detects_inconsistent_campaign_dates(dataset):
    damaged = {name: frame.copy(deep=True) for name, frame in dataset.items()}
    damaged["ads"].loc[0, "campaign_end_date"] = "2020-01-01"
    report = validate_dataset(damaged)
    assert report["ok"] is False
    assert any(error["rule"] == "campaign_dates_order" for error in report["errors"])


def test_validator_detects_request_impression_mismatch(dataset):
    damaged = {name: frame.copy(deep=True) for name, frame in dataset.items()}
    row = damaged["impressions"].iloc[0]
    request = damaged["rtb_requests"].set_index("request_id").loc[row["request_id"]]
    valid_alternative = damaged["ads"].loc[damaged["ads"]["ad_id"] != request["winner_ad_id"], "ad_id"].iloc[0]
    damaged["impressions"].loc[0, "ad_id"] = valid_alternative
    report = validate_dataset(damaged)
    assert report["ok"] is False
    assert any(error["rule"] == "impression_ad_matches_winner" for error in report["errors"])


def test_validator_handles_duplicate_rtb_requests(dataset):
    import pandas as pd

    damaged = {name: frame.copy(deep=True) for name, frame in dataset.items()}
    row = damaged["rtb_requests"].loc[damaged["rtb_requests"]["was_filled"]].iloc[[0]]
    damaged["rtb_requests"] = pd.concat([damaged["rtb_requests"], row], ignore_index=True)
    report = validate_dataset(damaged)
    assert report["ok"] is False
    assert any(e["table"] == "rtb_requests" and e["rule"] == "primary_key_unique"
               for e in report["errors"])
