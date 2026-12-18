"""Локальные проверки входных файлов без запуска LLM или реализации DA/DE."""
import importlib.util
import json
from pathlib import Path

import pandas as pd

from mts_ml.validation import validate_dataset

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("make_task_data", ROOT / "scripts" / "make_task_data.py")
generator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(generator)


def test_dq_counts_match_committed_csv(tables, dq_demo):
    damaged, expected, _ = dq_demo
    assert validate_dataset(tables)["ok"] is True
    report = validate_dataset(damaged)
    assert report["ok"] is False
    assert {e["table"] for e in report["errors"]} == set(generator.NAMES)
    assert generator._expected(damaged) == expected
    # Фиксируем ключевые числа независимо от записи expected.json.
    assert expected["users"]["duplicate_user_ids"] == 4
    assert expected["users"]["invalid_age"] == 3
    assert expected["ads"]["violations"]["bid_cpm_invalid"] == 3
    assert expected["rtb"]["bad_timestamps"] == 2
    assert expected["rtb"]["clearing_price_outliers"] == 2
    assert expected["integrity"]["imp_request_id"] == 2


def test_task_data_reproducible_without_mutating_clean(tables, dq_demo, tmp_path):
    damaged, _, _ = dq_demo
    before = {name: df.copy(deep=True) for name, df in tables.items()}
    actual = generator._damage(tables)
    for name in generator.NAMES:
        pd.testing.assert_frame_equal(tables[name], before[name])
        path = tmp_path / f"{name}.csv"
        actual[name].to_csv(path, index=False)
        pd.testing.assert_frame_equal(pd.read_csv(path), damaged[name])


def test_de_new_source_contents(data_dir, tables):
    path = data_dir / "new_source.csv"
    assert path.is_file()
    frame = pd.read_csv(path)
    frame.columns = frame.columns.str.strip().str.lower().str.replace(" ", "_")
    assert len(frame) == 40
    assert frame["impression_id"].isna().sum() == 5
    assert frame["impression_id"].dropna().isin(tables["impressions"]["impression_id"]).all()
    assert path.read_text(encoding="utf-8") == generator._new_source(tables["impressions"])


def test_de_batches_contents(data_dir, tables):
    paths = sorted((data_dir / "batches").glob("*.json"))
    assert [p.name for p in paths] == ["batch_01.json", "batch_02.json", "batch_03.json"]
    lines = [p.read_text(encoding="utf-8").splitlines() for p in paths]
    assert [len(batch) for batch in lines] == [10, 10, 10]
    assert lines == generator._batches(tables["rtb_requests"])
    valid, rejected = [], 0
    for line in (line for batch in lines for line in batch):
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            rejected += 1
            continue
        if not isinstance(event, dict) or not all(
            isinstance(event.get(key), str) and event[key].strip()
            for key in ("request_id", "user_id", "event_timestamp")
        ):
            rejected += 1
            continue
        valid.append(event["request_id"])
    assert (len(valid), rejected) == (26, 4)
    assert len(set(valid)) == 26
    assert set(valid) <= set(tables["rtb_requests"]["request_id"])
