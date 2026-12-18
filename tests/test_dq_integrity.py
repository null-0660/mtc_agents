"""Автотесты задачи «Проверка ссылочной целостности между RTB-запросами и справочниками».

Контракт: analytics/dq_integrity.py, функция check_referential_integrity(users_df, ads_df, rtb_df, imp_df) -> dict.
Ключи — проверки, значение каждой — словарь {"count": int, "share": float, "examples": list}:
  rtb_user_id      — user_id из rtb_requests, которых нет в users.user_id;
  imp_user_id      — user_id из impressions, которых нет в users.user_id;
  rtb_winner_ad_id — winner_ad_id из rtb_requests (только was_filled == true), которых нет в ads.ad_id;
  imp_ad_id        — ad_id из impressions, которых нет в ads.ad_id;
  imp_request_id   — request_id из impressions, не ссылающиеся на заполненный (was_filled == true) запрос.
count — число «сиротских» строк; share — их доля от проверенных строк (0..1; для rtb_winner_ad_id —
от заполненных запросов); examples — до 5 различных проблемных ID.
"""
import pytest
import pandas as pd

from analytics.dq_integrity import check_referential_integrity

CHECKS = ["rtb_user_id", "imp_user_id", "rtb_winner_ad_id", "imp_ad_id", "imp_request_id"]


def _data():
    users = pd.DataFrame({"user_id": ["U1", "U2", "U3"]})
    ads = pd.DataFrame({"ad_id": ["A1", "A2"]})
    rtb = pd.DataFrame(
        {
            "request_id": ["R1", "R2", "R3", "R4"],
            "user_id": ["U1", "U2", "U9", "U3"],
            "was_filled": [True, True, True, False],
            "winner_ad_id": ["A1", "A7", "A2", None],
            "clearing_price": [5.0, 6.0, 7.0, None],
        }
    )
    imp = pd.DataFrame(
        {
            "impression_id": ["I1", "I2", "I3", "I4", "I5"],
            "request_id": ["R1", "R2", "R3", "R4", "R8"],
            "user_id": ["U1", "U2", "U9", "U3", "U8"],
            "ad_id": ["A1", "A7", "A2", "A1", "A1"],
        }
    )
    return users, ads, rtb, imp


def test_report_structure():
    report = check_referential_integrity(*_data())
    for name in CHECKS:
        assert name in report, f"нет проверки {name}"
        assert {"count", "share", "examples"} <= set(report[name])


def test_counts_and_shares():
    r = check_referential_integrity(*_data())
    assert r["rtb_user_id"]["count"] == 1
    assert r["rtb_user_id"]["share"] == pytest.approx(1 / 4)
    assert r["imp_user_id"]["count"] == 2
    assert r["imp_user_id"]["share"] == pytest.approx(2 / 5)
    assert r["rtb_winner_ad_id"]["count"] == 1
    assert r["rtb_winner_ad_id"]["share"] == pytest.approx(1 / 3)
    assert r["imp_ad_id"]["count"] == 1
    assert r["imp_request_id"]["count"] == 2  # R4 не заполнен, R8 не существует
    assert r["imp_request_id"]["share"] == pytest.approx(2 / 5)


def test_examples():
    r = check_referential_integrity(*_data())
    assert "U9" in r["rtb_user_id"]["examples"]
    assert set(r["imp_user_id"]["examples"]) == {"U9", "U8"}
    assert r["rtb_winner_ad_id"]["examples"] == ["A7"]
    assert set(r["imp_request_id"]["examples"]) == {"R4", "R8"}


def test_real_tables(tables):
    r = check_referential_integrity(tables["users"], tables["ads"], tables["rtb_requests"], tables["impressions"])
    for name in CHECKS:
        assert r[name]["count"] == 0
        assert r[name]["share"] == 0
        assert not r[name]["examples"]


def test_anomaly_copy_exact(dq_demo):
    """На копии data/dq_demo/ с известными ошибками — ровно столько «сирот», сколько в expected.json."""
    data, expected, _ = dq_demo
    report = check_referential_integrity(data["users"], data["ads"], data["rtb_requests"], data["impressions"])
    for name, n in expected["integrity"].items():
        assert report[name]["count"] == n, name
