"""Автотесты задачи DE-3 «Сборка витрины пользовательских признаков для ML (mart_user_features)».

Контракт: de/mart_user_features.py, функция build_mart_user_features(users_df, rtb_df, imp_df) -> DataFrame.
Одна строка на каждого пользователя из users (LEFT JOIN от users). Колонки:
  user_id            — ключ, уникален;
  колонки профиля из users (как есть);
  requests_count     — число запросов пользователя в rtb_requests;
  impressions_count  — число показов в impressions;
  clicks             — SUM(clicked) по impressions;
  ctr                — clicks / impressions_count (0, если показов нет);
  avg_clearing_price — средняя clearing_price по заполненным запросам пользователя (0, если их нет).
Счётчики и признаки без активности заполняются нулями — NaN в признаках нет.
"""
import pandas as pd
import pytest

from de.mart_user_features import build_mart_user_features

FEATURES = ["requests_count", "impressions_count", "clicks", "ctr", "avg_clearing_price"]


def _data():
    users = pd.DataFrame({"user_id": ["U1", "U2", "U3"], "age": [25, 40, 33], "region": ["Moscow", "Kazan", "Other"]})
    rtb = pd.DataFrame(
        {
            "request_id": ["R1", "R2", "R3", "R4"],
            "user_id": ["U1", "U1", "U2", "U1"],
            "was_filled": [True, True, True, False],
            "clearing_price": [4.0, 6.0, 5.0, None],
        }
    )
    imp = pd.DataFrame(
        {
            "impression_id": ["I1", "I2", "I3"],
            "request_id": ["R1", "R2", "R3"],
            "user_id": ["U1", "U1", "U2"],
            "clicked": [1, 0, 0],
        }
    )
    return users, rtb, imp


def _row(mart, uid):
    return mart.set_index("user_id").loc[uid]


def test_one_row_per_user():
    users, rtb, imp = _data()
    mart = build_mart_user_features(users, rtb, imp)
    assert len(mart) == len(users)
    assert not mart["user_id"].duplicated().any()
    assert set(mart["user_id"]) == {"U1", "U2", "U3"}


def test_feature_values():
    mart = build_mart_user_features(*_data())
    u1 = _row(mart, "U1")
    assert u1["requests_count"] == 3
    assert u1["impressions_count"] == 2
    assert u1["clicks"] == 1
    assert u1["ctr"] == pytest.approx(0.5)
    assert u1["avg_clearing_price"] == pytest.approx(5.0)
    assert _row(mart, "U2")["avg_clearing_price"] == pytest.approx(5.0)


def test_inactive_user_zeros():
    mart = build_mart_user_features(*_data())
    u3 = _row(mart, "U3")
    for col in FEATURES:
        assert u3[col] == 0, f"{col} у пользователя без активности должен быть 0"


def test_no_nan_and_profile_kept():
    mart = build_mart_user_features(*_data())
    assert mart[FEATURES].notna().all().all()
    assert {"age", "region"} <= set(mart.columns)
    users, _, _ = _data()
    pd.testing.assert_frame_equal(mart[users.columns].sort_values("user_id").reset_index(drop=True),
                                  users.sort_values("user_id").reset_index(drop=True),
                                  check_dtype=False)


def test_real_tables(tables):
    mart = build_mart_user_features(tables["users"], tables["rtb_requests"], tables["impressions"])
    assert len(mart) == len(tables["users"])
    assert not mart["user_id"].duplicated().any()
    assert mart[FEATURES].notna().all().all()
    assert mart["clicks"].sum() == tables["impressions"]["clicked"].sum()
