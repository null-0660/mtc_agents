"""Автотесты задачи DE-4 «Обработка потокового источника / батчей (инкрементальная загрузка)».

Батч — файл JSON Lines: одна строка = одно RTB-событие (JSON-объект).
Обязательные поля события: request_id, user_id, event_timestamp (не пустые).

Контракт: de/stream_loader.py, функция load_json_batches(batch_paths, target_path) -> dict:
  loaded   — сколько валидных событий дозаписано в target_path;
  rejected — сколько отбраковано (битый JSON, не объект, нет обязательного поля или оно пустое).
target_path — CSV-хранилище: если файла нет, он создаётся с заголовком; если есть — новые события
дописываются в конец, старые строки не теряются. Одна битая запись не останавливает загрузку.
Пустые строки в файле батча пропускаются и не считаются ни загруженными, ни отбракованными.
"""
import json

import pandas as pd
import pytest

from de.stream_loader import load_json_batches


def _event(i, **extra):
    e = {"request_id": f"R{i}", "user_id": f"U{i}", "event_timestamp": "2026-11-01 10:00:00",
         "was_filled": True, "winner_ad_id": "A1", "clearing_price": 5.0}
    e.update(extra)
    return json.dumps(e)


def _write(path, lines):
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def test_good_and_bad_records(tmp_path):
    batch = _write(tmp_path / "b1.json", [
        _event(1),
        _event(2),
        "{битый json",
        json.dumps({"user_id": "U3", "event_timestamp": "2026-11-01 10:00:00"}),  # нет request_id
        _event(4, user_id=""),  # пустое обязательное поле
        "[1, 2, 3]",  # не объект
        "",
        _event(5),
    ])
    target = tmp_path / "store" / "rtb_stream.csv"
    stats = load_json_batches([batch], target)
    assert stats["loaded"] == 3
    assert stats["rejected"] == 4
    df = pd.read_csv(target)
    assert list(df["request_id"]) == ["R1", "R2", "R5"]


def test_incremental_append(tmp_path):
    target = tmp_path / "rtb_stream.csv"
    b1 = _write(tmp_path / "b1.json", [_event(1), _event(2)])
    b2 = _write(tmp_path / "b2.json", [_event(3), "oops"])
    assert load_json_batches([b1], target)["loaded"] == 2
    stats = load_json_batches([str(b2)], str(target))
    assert (stats["loaded"], stats["rejected"]) == (1, 1)
    df = pd.read_csv(target)
    assert list(df["request_id"]) == ["R1", "R2", "R3"]


def test_several_batches_in_one_call(tmp_path):
    batches = [_write(tmp_path / f"b{n}.json", [_event(n * 10 + k) for k in range(3)]) for n in range(3)]
    stats = load_json_batches(batches, tmp_path / "out.csv")
    assert stats["loaded"] == 9
    assert stats["rejected"] == 0
    assert len(pd.read_csv(tmp_path / "out.csv")) == 9


def test_demo_batches(data_dir, tmp_path):
    """Батчи data/demo/batches/*.json: 30 событий, 4 битых (битый JSON, нет user_id, пустая дата, не объект)."""
    batches = sorted((data_dir / "batches").glob("*.json"))
    if not batches:
        pytest.fail("нет data/demo/batches/")
    stats = load_json_batches(batches, tmp_path / "rtb_stream.csv")
    assert (stats["loaded"], stats["rejected"]) == (26, 4)
    loaded = pd.read_csv(tmp_path / "rtb_stream.csv")
    assert len(loaded) == 26
    expected_ids = []
    for path in batches:
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                event = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(event, dict) and all(event.get(k) for k in
                    ("request_id", "user_id", "event_timestamp")):
                expected_ids.append(event["request_id"])
    assert loaded["request_id"].tolist() == expected_ids
