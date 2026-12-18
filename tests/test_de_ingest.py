"""Автотесты задачи DE-1 «Подключение нового источника данных (CSV/Parquet) и базовая валидация схемы».

Новый источник — выгрузка показов (как impressions в docs/data_dictionary.md), но с «грязными» заголовками:
регистр, пробелы по краям, пробелы внутри имени («Event Timestamp»).

Контракт: de/ingest_source.py, функция ingest_new_source(input_path, output_path) -> dict:
  rows_read    — сколько строк данных прочитано;
  rows_loaded  — сколько строк сохранено;
  rows_dropped — сколько отброшено (rows_read = rows_loaded + rows_dropped).
Что делает:
  * читает CSV или Parquet (по расширению входного файла);
  * приводит имена колонок к стандарту: нижний регистр, без пробелов по краям, внутренние пробелы → «_»;
  * отбрасывает строки без ключа impression_id (NULL или пустая строка);
  * приводит типы: event_timestamp → datetime, clicked и converted → целые 0/1, bid_cpm → число;
  * сохраняет очищенные данные в output_path (CSV или Parquet по расширению), создавая папки при необходимости.
Если входного файла нет — FileNotFoundError. Пустой файл (0 байт) — не ошибка: вернуть нули, файл не создавать.
"""
import pandas as pd
import pytest

from de.ingest_source import ingest_new_source

RAW = """ Impression_ID ,Request_ID,USER_ID,Ad_ID,Event Timestamp,Bid_CPM,Clicked,Converted
IMP1,R1,U1,A1,2026-11-01 10:00:00,10.5,1,0
IMP2,R2,U2,A2,2026-11-01 11:00:00,8.0,0,0
,R3,U3,A1,2026-11-01 12:00:00,9.0,0,0
IMP4,R4,U1,A2,2026-11-02 09:30:00,7.25,1,1
"""


@pytest.fixture
def source(tmp_path):
    path = tmp_path / "new_source.csv"
    path.write_text(RAW, encoding="utf-8")
    return path


def test_stats(source, tmp_path):
    stats = ingest_new_source(source, tmp_path / "out" / "clean.csv")
    assert stats["rows_read"] == 4
    assert stats["rows_loaded"] == 3
    assert stats["rows_dropped"] == 1


def test_output_schema(source, tmp_path):
    out = tmp_path / "out" / "clean.csv"
    ingest_new_source(str(source), str(out))
    df = pd.read_csv(out)
    for col in ("impression_id", "request_id", "user_id", "ad_id", "event_timestamp", "bid_cpm", "clicked", "converted"):
        assert col in df.columns, f"нет колонки {col}"
    assert len(df) == 3
    assert df["impression_id"].notna().all()
    assert set(df["clicked"]) <= {0, 1}
    assert pd.to_datetime(df["event_timestamp"]).notna().all()


def test_missing_file(tmp_path):
    with pytest.raises(FileNotFoundError):
        ingest_new_source(tmp_path / "nope.csv", tmp_path / "out.csv")


def test_empty_file(tmp_path):
    empty = tmp_path / "empty.csv"
    empty.write_text("", encoding="utf-8")
    stats = ingest_new_source(empty, tmp_path / "out.csv")
    assert stats == {"rows_read": 0, "rows_loaded": 0, "rows_dropped": 0}
    assert not (tmp_path / "out.csv").exists()


def test_parquet_roundtrip(source, tmp_path):
    import pyarrow  # обязательная зависимость для CSV/Parquet
    out = tmp_path / "clean.parquet"
    stats = ingest_new_source(source, out)
    assert stats["rows_loaded"] == 3
    assert len(pd.read_parquet(out)) == 3


def test_demo_new_source(data_dir, tmp_path):
    """Пример новой выгрузки data/demo/new_source.csv: 40 строк, у 5 нет impression_id."""
    src = data_dir / "new_source.csv"
    if not src.is_file():
        pytest.fail("нет data/demo/new_source.csv")
    stats = ingest_new_source(src, tmp_path / "clean.csv")
    assert stats == {"rows_read": 40, "rows_loaded": 35, "rows_dropped": 5}
    raw = pd.read_csv(src)
    raw.columns = raw.columns.str.strip().str.lower().str.replace(" ", "_")
    expected = raw.dropna(subset=["impression_id"]).reset_index(drop=True)
    actual = pd.read_csv(tmp_path / "clean.csv")
    assert set(expected.columns) <= set(actual.columns)
    actual = actual[expected.columns].sort_values("impression_id").reset_index(drop=True)
    expected = expected.sort_values("impression_id").reset_index(drop=True)
    actual["event_timestamp"] = pd.to_datetime(actual["event_timestamp"])
    expected["event_timestamp"] = pd.to_datetime(expected["event_timestamp"])
    pd.testing.assert_frame_equal(actual, expected, check_dtype=False)

def test_parquet_input(source, tmp_path):
    raw = pd.read_csv(source)
    parquet = tmp_path / "source.parquet"
    raw.to_parquet(parquet, index=False)
    out = tmp_path / "clean.csv"
    assert ingest_new_source(parquet, out) == {
        "rows_read": 4, "rows_loaded": 3, "rows_dropped": 1
    }
    clean = pd.read_csv(out)
    assert clean["impression_id"].tolist() == ["IMP1", "IMP2", "IMP4"]
    assert clean["bid_cpm"].tolist() == [10.5, 8.0, 7.25]
