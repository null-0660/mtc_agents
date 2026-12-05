"""Обязательные тесты к задаче DQ-1 (их пишет ML-специалист, агент их не меняет)."""
from pathlib import Path

from analytics.dq_impressions import check_quality

DATA = Path(__file__).parent.parent / "data" / "impressions.csv"


def test_rows():
    assert check_quality(DATA)["rows"] == 502


def test_missing():
    assert check_quality(DATA)["missing"] == {"age": 6, "device": 2}


def test_duplicates():
    assert check_quality(DATA)["duplicates"] == 2


def test_invalid_clicks():
    assert check_quality(DATA)["invalid_clicks"] == 3
