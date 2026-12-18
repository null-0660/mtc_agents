"""Автотесты задачи «Сводный пайплайн мониторинга качества данных (Data Quality Summary)».

Контракт: analytics/dq_summary.py, функция run_dq_summary(data_dir) -> dict:
  tables — словарь по таблицам users, ads, rtb_requests, impressions;
           для каждой {"rows": int, "valid_rows": int, "valid_share": float}.
           Строка валидна, если проходит проверки полноты (ключ и обязательные поля заполнены),
           уникальности ключа, допустимых значений и диапазонов из docs/data_dictionary.md
           и ссылочной целостности (ссылки на users, ads, заполненные rtb_requests);
  status — "OK", если valid_share каждой таблицы >= 0.95, иначе "WARNING".
data_dir — каталог с users.csv, ads.csv, rtb_requests.csv, impressions.csv (str или Path).
"""
import shutil

import pandas as pd
import pytest

from analytics.dq_summary import run_dq_summary

NAMES = ["users", "ads", "rtb_requests", "impressions"]


def _write_clean(d):
    pd.DataFrame(
        {
            "user_id": ["U1", "U2"], "age": [25, 40], "region": ["Moscow", "Kazan"],
            "device_type": ["mobile", "desktop"], "user_segment": ["new", "active"],
            "preferred_category": ["travel", "finance"], "registration_date": ["2026-01-01", "2026-02-01"],
            "is_active": [True, False],
        }
    ).to_csv(d / "users.csv", index=False)
    pd.DataFrame(
        {
            "ad_id": ["A1", "A2"], "campaign_id": ["C1", "C2"], "advertiser_id": ["ADV1", "ADV2"],
            "category": ["travel", "finance"], "creative_format": ["banner", "video"], "bid_cpm": [10.0, 12.5],
            "campaign_start_date": ["2026-10-01", "2026-10-01"], "campaign_end_date": ["2026-12-01", "2026-12-01"],
            "is_active": [True, True],
        }
    ).to_csv(d / "ads.csv", index=False)
    pd.DataFrame(
        {
            "request_id": ["R1", "R2", "R3"], "user_id": ["U1", "U2", "U1"],
            "event_timestamp": ["2026-11-01 10:00:00", "2026-11-01 11:00:00", "2026-11-02 09:00:00"],
            "device_type": ["mobile", "desktop", "mobile"], "region": ["Moscow", "Kazan", "Moscow"],
            "placement": ["feed", "search", "article"], "floor_price": [3.0, 4.0, 2.0],
            "candidates_count": [5, 3, 1], "was_filled": [True, True, False],
            "winner_ad_id": ["A1", "A2", None], "clearing_price": [5.0, 6.0, None],
        }
    ).to_csv(d / "rtb_requests.csv", index=False)
    pd.DataFrame(
        {
            "impression_id": ["I1", "I2"], "request_id": ["R1", "R2"], "user_id": ["U1", "U2"],
            "ad_id": ["A1", "A2"], "event_timestamp": ["2026-11-01 10:00:01", "2026-11-01 11:00:01"],
            "placement": ["feed", "search"], "device_type": ["mobile", "desktop"], "region": ["Moscow", "Kazan"],
            "bid_cpm": [10.0, 12.5], "clicked": [1, 0], "converted": [1, 0],
        }
    ).to_csv(d / "impressions.csv", index=False)


def test_clean_data_is_ok(tmp_path):
    _write_clean(tmp_path)
    summary = run_dq_summary(tmp_path)
    assert summary["status"] == "OK"
    for name in NAMES:
        t = summary["tables"][name]
        assert t["valid_rows"] == t["rows"]
        assert t["valid_share"] == pytest.approx(1.0)


def test_broken_users_give_warning(tmp_path):
    _write_clean(tmp_path)
    users = pd.read_csv(tmp_path / "users.csv")
    broken = pd.concat([users, pd.DataFrame({"user_id": [None] * 4, "age": [30] * 4})], ignore_index=True)
    broken.to_csv(tmp_path / "users.csv", index=False)
    summary = run_dq_summary(str(tmp_path))
    assert summary["status"] == "WARNING"
    assert summary["tables"]["users"]["rows"] == 6
    assert summary["tables"]["users"]["valid_rows"] == 2
    assert summary["tables"]["users"]["valid_share"] < 0.95


def test_real_data(data_dir, tmp_path):
    for name in NAMES:
        shutil.copy2(data_dir / f"{name}.csv", tmp_path / f"{name}.csv")
    summary = run_dq_summary(tmp_path)
    assert summary["status"] == "OK"
    for name in NAMES:
        t = summary["tables"][name]
        assert t["rows"] == len(pd.read_csv(tmp_path / f"{name}.csv"))
        assert t["valid_rows"] == t["rows"]
        assert t["valid_share"] == pytest.approx(t["valid_rows"] / t["rows"])


def test_anomaly_copy_detected(dq_demo, tmp_path):
    """На копии с ошибками в каждой таблице есть невалидные строки, а статус согласован с порогом 0.95."""
    _, _, d = dq_demo
    for name in NAMES:
        shutil.copy2(d / f"{name}.csv", tmp_path / f"{name}.csv")
    summary = run_dq_summary(tmp_path)
    for name in NAMES:
        t = summary["tables"][name]
        assert t["valid_rows"] < t["rows"], f"в {name} есть ошибки, но все строки признаны валидными"
        assert t["valid_share"] == pytest.approx(t["valid_rows"] / t["rows"])
    expected_status = "OK" if all(summary["tables"][n]["valid_share"] >= 0.95 for n in NAMES) else "WARNING"
    assert summary["status"] == expected_status

def test_summary_exact_one_bad_row_per_table(tmp_path):
    """Каждая ошибка локальна; несколько ошибок одной строки считаются одной строкой."""
    _write_clean(tmp_path)
    for name, changes in {
        "users": {"age": 12, "region": None},
        "ads": {"bid_cpm": -1},
        "rtb_requests": {"floor_price": -1},
        "impressions": {"clicked": 2},
    }.items():
        path = tmp_path / f"{name}.csv"
        frame = pd.read_csv(path)
        # Не ломаем ключи, чтобы не создавать каскадные ошибки ссылок.
        for col, value in changes.items():
            frame.loc[0, col] = value
        frame.to_csv(path, index=False)
    summary = run_dq_summary(tmp_path)
    assert summary["status"] == "WARNING"
    for name, size in {"users": 2, "ads": 2, "rtb_requests": 3, "impressions": 2}.items():
        actual = summary["tables"][name]
        assert actual["rows"] == size
        assert actual["valid_rows"] == size - 1
        assert actual["valid_share"] == pytest.approx((size - 1) / size)
