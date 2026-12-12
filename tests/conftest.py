from pathlib import Path

import pandas as pd
import pytest

try:
    from mts_ml.synthetic_data import generate_dataset
except ImportError:  # в рабочей папке задач quality/de пакета mts_ml нет — нужны только CSV
    generate_dataset = None


@pytest.fixture(scope="session")
def dataset():
    if generate_dataset is None:
        pytest.skip("пакет mts_ml недоступен")
    return generate_dataset(n_users=500, n_ads=60, n_impressions=4000, seed=42)


def _data_dir() -> Path:
    """Каталог с CSV: data/demo/ в репозитории ML или data/ в рабочей папке задачи."""
    root = Path(__file__).resolve().parents[1]
    for d in (root / "data" / "demo", root / "data"):
        if (d / "users.csv").is_file():
            return d
    pytest.skip("CSV-таблицы не найдены")


@pytest.fixture(scope="session")
def data_dir() -> Path:
    return _data_dir()


@pytest.fixture(scope="session")
def dq_demo():
    """Копия данных с известным числом ошибок (data/dq_demo/) и ожидаемые цифры из expected.json."""
    import json

    d = Path(__file__).resolve().parents[1] / "data" / "dq_demo"
    if not (d / "expected.json").is_file():
        pytest.skip("нет data/dq_demo — запустите python scripts/make_task_data.py")
    data = {n: pd.read_csv(d / f"{n}.csv") for n in ("users", "ads", "rtb_requests", "impressions")}
    return data, json.loads((d / "expected.json").read_text(encoding="utf-8")), d


@pytest.fixture(scope="session")
def tables(data_dir):
    """Четыре таблицы набора данных как DataFrame."""
    return {name: pd.read_csv(data_dir / f"{name}.csv") for name in ("users", "ads", "rtb_requests", "impressions")}


# Тесты задач quality/de (test_dq_*, test_de_*) проверяют код, который пишет агент в рабочей папке задачи
# (analytics/, de/). В самом репозитории ML этого кода нет, поэтому здесь они не собираются.
_ROOT = Path(__file__).resolve().parents[1]
collect_ignore_glob = (
    ["test_dq_*.py", "test_de_*.py"]
    if (_ROOT / "src" / "mts_ml").is_dir() and not (_ROOT / "analytics").is_dir() and not (_ROOT / "de").is_dir()
    else []
)
