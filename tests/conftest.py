import pytest
from mts_ml.synthetic_data import generate_dataset


@pytest.fixture(scope="session")
def dataset():
    return generate_dataset(n_users=500, n_ads=60, n_impressions=4000, seed=42)
