from mts_ml.synthetic_data import generate_dataset
from mts_ml.validation import validate_dataset


def test_generator_is_deterministic():
    first = generate_dataset(n_users=100, n_ads=20, n_impressions=300, seed=9)
    second = generate_dataset(n_users=100, n_ads=20, n_impressions=300, seed=9)
    assert first["users"].equals(second["users"])
    assert first["impressions"].equals(second["impressions"])


def test_generator_produces_expected_population_and_valid_links(dataset):
    assert len(dataset["impressions"]) == 4000
    assert len(dataset["rtb_requests"]) > len(dataset["impressions"])
    assert dataset["users"]["user_id"].is_unique
    assert dataset["ads"]["ad_id"].is_unique
    assert validate_dataset(dataset)["ok"] is True


def test_conversions_only_follow_clicks(dataset):
    impressions = dataset["impressions"]
    assert ((impressions["converted"] == 1) <= (impressions["clicked"] == 1)).all()
