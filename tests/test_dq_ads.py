"""Автотесты задачи «Проверка валидности цен и дат в таблице рекламы (ads)».

Контракт: analytics/dq_ads.py, функция check_ads(df) -> dict с ключами:
  total_rows  — число проверенных строк;
  violations  — словарь с числом нарушений по каждому правилу:
      ad_id_missing           — пустой ad_id;
      ad_id_duplicates        — повтор ad_id (строки, чей ad_id уже встречался выше);
      bid_cpm_invalid         — bid_cpm <= 0 или NULL;
      date_order              — campaign_start_date > campaign_end_date;
      is_active_invalid       — значение не true/false (допустимы bool и строки true/false в любом регистре);
      creative_format_invalid — значение не из списка banner, video, native (в том числе NULL);
  clean_df    — DataFrame без строк, нарушающих хотя бы одно правило (при повторе ad_id остаётся первая строка).
Исходный DataFrame функция не меняет.
"""
import pandas as pd

from analytics.dq_ads import check_ads

RULES = ["ad_id_missing", "ad_id_duplicates", "bid_cpm_invalid", "date_order",
         "is_active_invalid", "creative_format_invalid"]


def _ads():
    return pd.DataFrame(
        {
            "ad_id": ["A1", "A2", "A2", None, "A5", "A6", "A7", "A8"],
            "campaign_id": ["C1"] * 8,
            "advertiser_id": ["ADV1"] * 8,
            "category": ["travel"] * 8,
            "creative_format": ["banner", "video", "video", "native", "gif", "banner", "native", "video"],
            "bid_cpm": [10.0, 5.0, 5.0, 7.0, 3.0, 0.0, -2.0, None],
            "campaign_start_date": ["2026-01-01", "2026-01-01", "2026-01-01", "2026-01-01",
                                    "2026-02-01", "2026-01-01", "2026-01-01", "2026-03-10"],
            "campaign_end_date": ["2026-02-01", "2026-02-01", "2026-02-01", "2026-02-01",
                                  "2026-01-01", "2026-02-01", "2026-02-01", "2026-03-01"],
            "is_active": ["True", "false", "false", "true", "yes", "True", "False", "TRUE"],
        }
    )


def test_report_keys():
    report = check_ads(_ads())
    assert {"total_rows", "violations", "clean_df"} <= set(report)
    assert set(RULES) <= set(report["violations"])


def test_violation_counts():
    v = check_ads(_ads())["violations"]
    assert v["ad_id_missing"] == 1
    assert v["ad_id_duplicates"] == 1
    assert v["bid_cpm_invalid"] == 3  # 0, -2 и NULL
    assert v["date_order"] == 2  # A5 и A8
    assert v["is_active_invalid"] == 1  # "yes"
    assert v["creative_format_invalid"] == 1  # "gif"


def test_clean_df():
    report = check_ads(_ads())
    assert report["total_rows"] == 8
    clean = report["clean_df"]
    assert sorted(clean["ad_id"]) == ["A1", "A2"]


def test_input_not_modified():
    df = _ads()
    before = df.copy()
    check_ads(df)
    pd.testing.assert_frame_equal(df, before)


def test_real_table(tables):
    ads = tables["ads"]
    report = check_ads(ads)
    assert report["total_rows"] == len(ads)
    assert all(int(n) >= 0 for n in report["violations"].values())
    assert len(report["clean_df"]) <= len(ads)


def test_anomaly_copy_exact(dq_demo):
    """На копии data/dq_demo/ с известными ошибками — ровно столько нарушений, сколько в expected.json."""
    data, expected, _ = dq_demo
    report = check_ads(data["ads"])
    assert report["total_rows"] == expected["ads"]["total_rows"]
    for rule, n in expected["ads"]["violations"].items():
        assert report["violations"][rule] == n, f"правило {rule}"
