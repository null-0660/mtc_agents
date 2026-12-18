"""Автотесты задачи DE-5 «Идемпотентность пайплайна загрузки и дедупликация при повторном запуске».

Контракт: de/idempotent_load.py, функция upsert_records(existing_df, new_df, key_cols) -> DataFrame:
  * объединяет уже загруженные и новые записи;
  * по ключу key_cols (список колонок) остаётся одна строка; при совпадении ключа побеждает запись из new_df;
  * дубли ключа внутри new_df схлопываются (остаётся последняя);
  * существующие записи с другими ключами сохраняются;
  * повторный вызов с теми же new_df даёт тот же результат (то же число строк и суммы метрик);
  * existing_df может быть пустым; входные DataFrame не изменяются.
"""
import pandas as pd
import pytest

from de.idempotent_load import upsert_records


def _existing():
    return pd.DataFrame({"request_id": ["R1", "R2"], "clearing_price": [5.0, 6.0]})


def _new():
    return pd.DataFrame({"request_id": ["R2", "R3", "R3"], "clearing_price": [7.0, 8.0, 9.0]})


def test_upsert_overrides_and_adds():
    out = upsert_records(_existing(), _new(), ["request_id"])
    assert sorted(out["request_id"]) == ["R1", "R2", "R3"]
    prices = out.set_index("request_id")["clearing_price"]
    assert prices["R1"] == pytest.approx(5.0)
    assert prices["R2"] == pytest.approx(7.0)
    assert prices["R3"] == pytest.approx(9.0)


def test_idempotent_rerun():
    once = upsert_records(_existing(), _new(), ["request_id"])
    twice = upsert_records(once, _new(), ["request_id"])
    assert len(once) == len(twice)
    pd.testing.assert_frame_equal(once.sort_values("request_id").reset_index(drop=True),
                                  twice.sort_values("request_id").reset_index(drop=True),
                                  check_dtype=False)
    assert once["clearing_price"].sum() == pytest.approx(twice["clearing_price"].sum())


def test_composite_key():
    existing = pd.DataFrame({"date": ["2026-11-01", "2026-11-01"], "ad_id": ["A1", "A2"], "clicks": [1, 2]})
    new = pd.DataFrame({"date": ["2026-11-01", "2026-11-02"], "ad_id": ["A1", "A1"], "clicks": [5, 3]})
    out = upsert_records(existing, new, ["date", "ad_id"])
    assert len(out) == 3
    assert not out.duplicated(subset=["date", "ad_id"]).any()
    assert out["clicks"].sum() == 2 + 5 + 3


def test_empty_existing():
    empty = pd.DataFrame(columns=["request_id", "clearing_price"])
    out = upsert_records(empty, _new(), ["request_id"])
    assert sorted(out["request_id"]) == ["R2", "R3"]


def test_inputs_not_modified():
    existing, new = _existing(), _new()
    e0, n0 = existing.copy(), new.copy()
    upsert_records(existing, new, ["request_id"])
    pd.testing.assert_frame_equal(existing, e0)
    pd.testing.assert_frame_equal(new, n0)


def test_real_double_load(tables):
    rtb = tables["rtb_requests"]
    first = upsert_records(rtb.iloc[:0], rtb, ["request_id"])
    second = upsert_records(first, rtb, ["request_id"])
    assert len(first) == len(second) == rtb["request_id"].nunique()
    assert first["clearing_price"].sum() == pytest.approx(second["clearing_price"].sum())
