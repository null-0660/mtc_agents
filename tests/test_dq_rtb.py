"""Автотесты задачи «Проверка логики воронки и выбросов в RTB-запросах (rtb_requests)».

Контракт: analytics/dq_rtb.py, функция check_rtb_and_impressions(rtb_df, imp_df) -> dict с ключами:
  rtb_rows, imp_rows          — число строк в таблицах;
  duplicate_request_ids       — повторы request_id в rtb_requests (строки, чей id уже встречался выше);
  bad_timestamps              — event_timestamp в rtb_requests пустой или не разбирается как дата;
  filled_inconsistent         — was_filled == true, но winner_ad_id пустой или clearing_price пустая/отрицательная;
  unfilled_inconsistent       — was_filled == false, но winner_ad_id или clearing_price заполнены;
  invalid_flags               — строки impressions, где clicked или converted не 0/1;
  conversion_without_click    — строки impressions с converted == 1 и clicked == 0;
  negative_clearing_price     — число отрицательных clearing_price;
  clearing_price_outliers     — число выбросов среди неотрицательных непустых clearing_price по правилу IQR:
                                значение > Q3 + 1.5·IQR или < Q1 − 1.5·IQR (квартили — pandas quantile
                                по этим же ценам).
Исходные DataFrame функция не меняет.
"""
import pandas as pd

from analytics.dq_rtb import check_rtb_and_impressions

KEYS = ["rtb_rows", "imp_rows", "duplicate_request_ids", "bad_timestamps", "filled_inconsistent",
        "unfilled_inconsistent", "invalid_flags", "conversion_without_click",
        "negative_clearing_price", "clearing_price_outliers"]


def _rtb():
    n = 12
    prices = [5.0, 5.5, 6.0, 6.5, 5.2, 5.8, 6.1, 5.9, 1000.0, -1.0, None, None]
    filled = [True] * 9 + [True, True, False]
    winners = ["A1"] * 9 + ["A1", "A1", "A2"]
    return pd.DataFrame(
        {
            "request_id": [f"R{i}" for i in range(n - 1)] + ["R0"],
            "user_id": ["U1"] * n,
            "event_timestamp": ["2026-11-01 10:00:00"] * (n - 2) + ["not-a-date", None],
            "was_filled": filled,
            "winner_ad_id": winners,
            "clearing_price": prices,
        }
    )


def _imp():
    return pd.DataFrame(
        {
            "impression_id": ["I1", "I2", "I3", "I4"],
            "request_id": ["R0", "R1", "R2", "R3"],
            "clicked": [0, 1, 2, 0],
            "converted": [1, 1, 0, 0],
        }
    )


def test_report_keys():
    report = check_rtb_and_impressions(_rtb(), _imp())
    for key in KEYS:
        assert key in report, f"нет ключа {key}"


def test_rtb_rules():
    r = check_rtb_and_impressions(_rtb(), _imp())
    assert r["rtb_rows"] == 12 and r["imp_rows"] == 4
    assert r["duplicate_request_ids"] == 1
    assert r["bad_timestamps"] == 2
    assert r["filled_inconsistent"] == 2  # отрицательная цена и пустая цена при was_filled
    assert r["unfilled_inconsistent"] == 1  # was_filled == false, но есть победитель
    assert r["negative_clearing_price"] == 1


def test_funnel_rules():
    r = check_rtb_and_impressions(_rtb(), _imp())
    assert r["invalid_flags"] == 1
    assert r["conversion_without_click"] == 1


def test_outlier_found():
    r = check_rtb_and_impressions(_rtb(), _imp())
    assert r["clearing_price_outliers"] == 1


def test_inputs_not_modified():
    rtb, imp = _rtb(), _imp()
    rtb0, imp0 = rtb.copy(), imp.copy()
    check_rtb_and_impressions(rtb, imp)
    pd.testing.assert_frame_equal(rtb, rtb0)
    pd.testing.assert_frame_equal(imp, imp0)


def test_real_tables(tables):
    r = check_rtb_and_impressions(tables["rtb_requests"], tables["impressions"])
    assert r["rtb_rows"] == len(tables["rtb_requests"])
    assert r["imp_rows"] == len(tables["impressions"])
    assert all(r[k] == 0 for k in KEYS if k not in ("rtb_rows", "imp_rows"))


def test_anomaly_copy_exact(dq_demo):
    """На копии data/dq_demo/ с известными ошибками — ровно столько нарушений, сколько в expected.json."""
    data, expected, _ = dq_demo
    report = check_rtb_and_impressions(data["rtb_requests"], data["impressions"])
    for key, n in expected["rtb"].items():
        assert report[key] == n, key
