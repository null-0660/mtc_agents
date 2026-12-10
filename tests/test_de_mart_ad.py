"""Автотесты задачи DE-2 «Сборка аналитической витрины эффективности рекламы (mart_ad_performance)».

Контракт: de/mart_ad_performance.py, функция build_mart_ad_performance(impressions_df, ads_df) -> DataFrame.
impressions_df содержит колонку clearing_price — цену показа (в выгрузке её подтягивают из rtb_requests
по request_id; в тестах она уже есть).
Одна строка витрины — один день (date из event_timestamp) и одно объявление. Колонки:
  date               — дата (строка YYYY-MM-DD или date);
  ad_id, campaign_id — из ads (объединение по ad_id);
  impressions        — число показов;
  clicks             — SUM(clicked);
  ctr                — clicks / impressions (0, если показов нет);
  total_spend        — SUM(clearing_price);
  avg_clearing_price — средняя clearing_price.
"""
import pandas as pd
import pytest

from de.mart_ad_performance import build_mart_ad_performance

COLUMNS = ["date", "ad_id", "campaign_id", "impressions", "clicks", "ctr", "total_spend", "avg_clearing_price"]


def _impressions():
    return pd.DataFrame(
        {
            "impression_id": ["I1", "I2", "I3", "I4", "I5"],
            "request_id": ["R1", "R2", "R3", "R4", "R5"],
            "ad_id": ["A1", "A1", "A2", "A1", "A2"],
            "event_timestamp": ["2026-11-01 10:00:00", "2026-11-01 18:30:00", "2026-11-01 12:00:00",
                                "2026-11-02 09:00:00", "2026-11-02 23:59:59"],
            "clicked": [1, 0, 0, 1, 1],
            "converted": [0, 0, 0, 1, 0],
            "clearing_price": [4.0, 6.0, 3.0, 5.0, 7.0],
        }
    )


def _ads():
    return pd.DataFrame({"ad_id": ["A1", "A2"], "campaign_id": ["C1", "C2"], "creative_format": ["banner", "video"]})


def _row(mart, day, ad):
    m = mart.assign(date=pd.to_datetime(mart["date"]).dt.strftime("%Y-%m-%d"))
    rows = m[(m["date"] == day) & (m["ad_id"] == ad)]
    assert len(rows) == 1, f"нет строки {day} / {ad}"
    return rows.iloc[0]


def test_columns_and_grain():
    mart = build_mart_ad_performance(_impressions(), _ads())
    for col in COLUMNS:
        assert col in mart.columns, f"нет колонки {col}"
    assert len(mart) == 4  # (01.11, A1), (01.11, A2), (02.11, A1), (02.11, A2)


def test_aggregates():
    mart = build_mart_ad_performance(_impressions(), _ads())
    r = _row(mart, "2026-11-01", "A1")
    assert r["campaign_id"] == "C1"
    assert r["impressions"] == 2
    assert r["clicks"] == 1
    assert r["ctr"] == pytest.approx(0.5)
    assert r["total_spend"] == pytest.approx(10.0)
    assert r["avg_clearing_price"] == pytest.approx(5.0)
    r = _row(mart, "2026-11-02", "A2")
    assert r["ctr"] == pytest.approx(1.0)
    assert r["total_spend"] == pytest.approx(7.0)


def test_totals_preserved():
    imp = _impressions()
    mart = build_mart_ad_performance(imp, _ads())
    assert mart["impressions"].sum() == len(imp)
    assert mart["clicks"].sum() == imp["clicked"].sum()
    assert mart["total_spend"].sum() == pytest.approx(imp["clearing_price"].sum())


def test_ctr_never_nan():
    mart = build_mart_ad_performance(_impressions(), _ads())
    assert mart["ctr"].notna().all()
    assert mart["ctr"].between(0, 1).all()


def test_real_tables(tables):
    rtb = tables["rtb_requests"][["request_id", "clearing_price"]]
    imp = tables["impressions"].merge(rtb, on="request_id", how="left")
    mart = build_mart_ad_performance(imp, tables["ads"])
    assert mart["impressions"].sum() == len(imp)
    assert not mart.duplicated(subset=["date", "ad_id"]).any()
