"""Автотесты задачи «Проверка пропусков и дубликатов в таблице пользователей (users)».

Контракт: analytics/dq_users.py, функция check_users(df) -> dict с ключами:
  total_rows          — число проверенных строк;
  missing             — словарь {колонка: число пропусков} по user_id и обязательным колонкам
                        (registration_date, region, device_type, user_segment, age, is_active);
                        пропуск — NULL/NaN или пустая строка (в том числе из пробелов);
  duplicate_user_ids  — число повторов user_id (строки, у которых user_id уже встречался выше; NULL не считается);
  invalid_age         — число заполненных значений age вне диапазона 18..100 включительно;
  clean_df            — очищенный DataFrame: без пустого user_id, без повторов user_id (остаётся первая строка),
                        без строк с age вне диапазона.
Исходный DataFrame функция не меняет.
"""
import pandas as pd

from analytics.dq_users import check_users

REQUIRED = ["user_id", "registration_date", "region", "device_type", "user_segment", "age", "is_active"]


def _users():
    return pd.DataFrame(
        {
            "user_id": ["U1", "U2", "U2", None, "U4", "U5", "U6"],
            "age": [25, 30, 30, 40, 15, 101, 18],
            "region": ["Moscow", "Kazan", "Kazan", "Moscow", "", "Other", "Moscow"],
            "device_type": ["mobile", "desktop", "desktop", "mobile", "mobile", None, "tablet"],
            "user_segment": ["new", "active", "active", "new", "new", "new", "active"],
            "preferred_category": ["travel"] * 7,
            "registration_date": ["2026-01-01"] * 7,
            "is_active": [True, True, True, False, True, True, False],
        }
    )


def test_report_keys():
    report = check_users(_users())
    for key in ("total_rows", "missing", "duplicate_user_ids", "invalid_age", "clean_df"):
        assert key in report, f"нет ключа {key}"


def test_counts_on_known_anomalies():
    report = check_users(_users())
    assert report["total_rows"] == 7
    assert report["missing"]["user_id"] == 1
    assert report["missing"]["region"] == 1  # пустая строка — тоже пропуск
    assert report["missing"]["device_type"] == 1
    assert report["missing"]["age"] == 0
    assert report["duplicate_user_ids"] == 1
    assert report["invalid_age"] == 2


def test_missing_covers_required_columns():
    report = check_users(_users())
    assert set(REQUIRED) <= set(report["missing"])


def test_clean_df():
    clean = check_users(_users())["clean_df"]
    assert isinstance(clean, pd.DataFrame)
    assert clean["user_id"].notna().all()
    assert not clean["user_id"].duplicated().any()
    assert clean["age"].between(18, 100).all()
    assert sorted(clean["user_id"]) == ["U1", "U2", "U6"]


def test_input_not_modified():
    df = _users()
    before = df.copy()
    check_users(df)
    pd.testing.assert_frame_equal(df, before)


def test_real_table(tables):
    users = tables["users"]
    report = check_users(users)
    assert report["total_rows"] == len(users)
    assert all(report["missing"][c] == 0 for c in REQUIRED)
    assert report["duplicate_user_ids"] == 0
    assert report["invalid_age"] == 0
    clean = report["clean_df"]
    assert len(clean) == len(users)
    assert not clean["user_id"].duplicated().any()


def test_anomaly_copy_exact(dq_demo):
    """На копии data/dq_demo/ с известными ошибками агент находит ровно столько, сколько в expected.json."""
    data, expected, _ = dq_demo
    report = check_users(data["users"])
    exp = expected["users"]
    assert report["total_rows"] == exp["total_rows"]
    assert report["duplicate_user_ids"] == exp["duplicate_user_ids"]
    assert report["invalid_age"] == exp["invalid_age"]
    for col, n in exp["missing"].items():
        assert report["missing"][col] == n, f"пропуски в {col}"
