from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Dict

import numpy as np
import pandas as pd


TABLE_FILES = {
    "users": "users.csv",
    "ads": "ads.csv",
    "rtb_requests": "rtb_requests.csv",
    "impressions": "impressions.csv",
}


@dataclass(frozen=True)
class DatasetConfig:
    n_users: int = 1_500
    n_ads: int = 120
    n_impressions: int = 12_000
    seed: int = 42
    start_date: str = "2026-11-01"
    period_days: int = 30


def _choice(rng: np.random.Generator, values: list[str], size: int, p=None) -> np.ndarray:
    return rng.choice(values, size=size, p=p)


def generate_dataset(
    n_users: int = 1_500,
    n_ads: int = 120,
    n_impressions: int = 12_000,
    seed: int = 42,
    start_date: str = "2026-11-01",
    period_days: int = 30,
) -> Dict[str, pd.DataFrame]:
    """Создать воспроизводимый набор рекламных/RTB-данных с согласованными связями.

    Для каждого заполненного RTB-запроса создаётся один показ. Незаполненные
    запросы остаются в `rtb_requests` без соответствующей записи в `impressions`.
    Целевые поля (`clicked`, `converted`) хранятся только в `impressions`.
    """
    if n_users < 20:
        raise ValueError("n_users должно быть не меньше 20")
    if n_ads < 5:
        raise ValueError("n_ads должно быть не меньше 5")
    if n_impressions < 100:
        raise ValueError("n_impressions должно быть не меньше 100")
    if period_days < 2:
        raise ValueError("period_days должно быть не меньше 2")

    rng = np.random.default_rng(seed)
    start = pd.Timestamp(start_date)
    end = start + pd.Timedelta(days=period_days)

    regions = ["Moscow", "Saint Petersburg", "Yekaterinburg", "Kazan", "Novosibirsk", "Other"]
    devices = ["mobile", "desktop", "tablet"]
    segments = ["new", "active", "loyal", "price_sensitive"]
    categories = ["retail", "finance", "travel", "electronics", "food", "education"]
    formats = ["banner", "video", "native"]
    placements = ["feed", "search", "article", "app_popup"]

    # Справочник пользователей.
    user_ids = [f"U{i:06d}" for i in range(1, n_users + 1)]
    registration_offsets = rng.integers(1, 365, size=n_users)
    users = pd.DataFrame({
        "user_id": user_ids,
        "age": rng.integers(18, 71, size=n_users),
        "region": _choice(rng, regions, n_users, [0.30, 0.18, 0.12, 0.12, 0.10, 0.18]),
        "device_type": _choice(rng, devices, n_users, [0.70, 0.25, 0.05]),
        "user_segment": _choice(rng, segments, n_users, [0.22, 0.40, 0.23, 0.15]),
        "preferred_category": _choice(rng, categories, n_users),
        "registration_date": [(start - pd.Timedelta(days=int(x))).date().isoformat() for x in registration_offsets],
        "is_active": rng.choice([True, False], size=n_users, p=[0.92, 0.08]),
    })

    # Справочник объявлений и кампаний.
    ad_ids = [f"A{i:05d}" for i in range(1, n_ads + 1)]
    campaign_ids = [f"C{i:04d}" for i in rng.integers(1, max(3, n_ads // 4) + 1, size=n_ads)]
    ads = pd.DataFrame({
        "ad_id": ad_ids,
        "campaign_id": campaign_ids,
        "advertiser_id": [f"ADV{i:03d}" for i in rng.integers(1, max(4, n_ads // 8) + 1, size=n_ads)],
        "category": _choice(rng, categories, n_ads),
        "creative_format": _choice(rng, formats, n_ads, [0.55, 0.25, 0.20]),
        "bid_cpm": np.round(rng.uniform(1.0, 25.0, size=n_ads), 2),
        "campaign_start_date": [(start - pd.Timedelta(days=10)).date().isoformat()] * n_ads,
        "campaign_end_date": [(end + pd.Timedelta(days=10)).date().isoformat()] * n_ads,
        "is_active": rng.choice([True, False], size=n_ads, p=[0.96, 0.04]),
    })

    # Факты RTB-запросов. Ровно n_impressions запросов завершаются показом.
    n_requests = int(np.ceil(n_impressions / 0.85))
    request_ids = [f"R{i:07d}" for i in range(1, n_requests + 1)]
    request_users = rng.integers(0, n_users, size=n_requests)
    offsets_seconds = rng.integers(0, period_days * 24 * 60 * 60, size=n_requests)
    timestamps = pd.to_datetime(start + pd.to_timedelta(offsets_seconds, unit="s"))
    fill_flags = np.zeros(n_requests, dtype=bool)
    fill_flags[:n_impressions] = True
    rng.shuffle(fill_flags)
    winner_indices = rng.integers(0, n_ads, size=n_requests)
    floor_prices = np.round(rng.uniform(0.5, 8.0, size=n_requests), 2)
    candidate_counts = rng.integers(1, 15, size=n_requests)

    request_user_frame = users.iloc[request_users].reset_index(drop=True)
    request_ads = ads.iloc[winner_indices].reset_index(drop=True)
    clearing_prices = np.round(
        np.minimum(request_ads["bid_cpm"].to_numpy(), floor_prices + rng.uniform(0.1, 5.0, size=n_requests)), 2
    )
    rtb_requests = pd.DataFrame({
        "request_id": request_ids,
        "user_id": request_user_frame["user_id"].to_numpy(),
        "event_timestamp": timestamps.astype(str),
        "device_type": request_user_frame["device_type"].to_numpy(),
        "region": request_user_frame["region"].to_numpy(),
        "placement": _choice(rng, placements, n_requests, [0.42, 0.22, 0.26, 0.10]),
        "floor_price": floor_prices,
        "candidates_count": candidate_counts,
        "was_filled": fill_flags,
        "winner_ad_id": np.where(fill_flags, request_ads["ad_id"].to_numpy(), None),
        "clearing_price": np.where(fill_flags, clearing_prices, np.nan),
    })

    # Факты состоявшихся показов. На этой выборке обучается модель с учителем.
    filled_positions = np.flatnonzero(fill_flags)
    filled_users = request_users[filled_positions]
    filled_ads = winner_indices[filled_positions]
    user_rows = users.iloc[filled_users].reset_index(drop=True)
    ad_rows = ads.iloc[filled_ads].reset_index(drop=True)
    imp_timestamps = timestamps[filled_positions]
    imp_placements = rtb_requests.iloc[filled_positions]["placement"].to_numpy()

    category_match = (user_rows["preferred_category"].to_numpy() == ad_rows["category"].to_numpy()).astype(int)
    hours = pd.Series(imp_timestamps).dt.hour.to_numpy()
    evening = ((hours >= 18) & (hours <= 22)).astype(int)
    bid = ad_rows["bid_cpm"].to_numpy(dtype=float)
    segment_bonus = user_rows["user_segment"].map({"new": -0.10, "active": 0.10, "loyal": 0.35, "price_sensitive": -0.18}).to_numpy()
    format_bonus = ad_rows["creative_format"].map({"banner": 0.0, "video": 0.22, "native": 0.12}).to_numpy()
    placement_bonus = pd.Series(imp_placements).map({"feed": 0.16, "search": 0.25, "article": 0.05, "app_popup": -0.08}).to_numpy()

    logits = (
        -3.55
        + 1.05 * category_match
        + segment_bonus
        + format_bonus
        + placement_bonus
        + 0.035 * (bid - 8.0)
        + 0.18 * evening
        + 0.10 * (user_rows["device_type"].to_numpy() == "desktop").astype(int)
    )
    click_probability = 1.0 / (1.0 + np.exp(-logits))
    clicked = rng.binomial(1, click_probability)
    conversion_probability = np.clip(0.055 + 0.025 * category_match + 0.015 * (user_rows["user_segment"].to_numpy() == "loyal"), 0.0, 0.20)
    converted = clicked * rng.binomial(1, conversion_probability)

    impressions = pd.DataFrame({
        "impression_id": [f"IMP{i:07d}" for i in range(1, n_impressions + 1)],
        "request_id": rtb_requests.iloc[filled_positions]["request_id"].to_numpy(),
        "user_id": user_rows["user_id"].to_numpy(),
        "ad_id": ad_rows["ad_id"].to_numpy(),
        "event_timestamp": imp_timestamps.astype(str),
        "placement": imp_placements,
        "device_type": user_rows["device_type"].to_numpy(),
        "region": user_rows["region"].to_numpy(),
        "bid_cpm": bid,
        "clicked": clicked.astype(int),
        "converted": converted.astype(int),
    })

    # Перемешать строки таблиц фактов, чтобы код не зависел от их исходного порядка.
    impressions = impressions.sample(frac=1, random_state=seed).reset_index(drop=True)
    rtb_requests = rtb_requests.sample(frac=1, random_state=seed + 1).reset_index(drop=True)

    return {
        "users": users,
        "ads": ads,
        "rtb_requests": rtb_requests,
        "impressions": impressions,
    }


def save_dataset(dataset: Dict[str, pd.DataFrame], output_dir: str | Path) -> None:
    output = Path(output_dir)
    output.mkdir(parents=True, exist_ok=True)
    for table, filename in TABLE_FILES.items():
        if table not in dataset:
            raise KeyError(f"Отсутствует таблица: {table}")
        dataset[table].to_csv(output / filename, index=False)


def load_dataset(input_dir: str | Path) -> Dict[str, pd.DataFrame]:
    source = Path(input_dir)
    return {table: pd.read_csv(source / filename) for table, filename in TABLE_FILES.items()}


def inject_anomalies(dataset: Dict[str, pd.DataFrame], rate: float = 0.01, seed: int = 7) -> Dict[str, pd.DataFrame]:
    """Вернуть копию набора данных с контролируемыми дефектами качества для негативных тестов.

    Добавляет некорректный возраст, неположительную ставку и неизвестную ссылку
    на пользователя, если размер таблицы это позволяет. Исходный набор не изменяется.
    """
    if not 0 < rate <= 0.25:
        raise ValueError("rate должен находиться в диапазоне (0, 0.25]")
    damaged = {name: frame.copy(deep=True) for name, frame in dataset.items()}
    rng = np.random.default_rng(seed)
    users = damaged["users"]
    ads = damaged["ads"]
    impressions = damaged["impressions"]
    count = max(1, int(len(users) * rate))
    user_rows = rng.choice(users.index.to_numpy(), size=min(count, len(users)), replace=False)
    users.loc[user_rows[0], "age"] = 12
    ads.loc[ads.index[0], "bid_cpm"] = -1.0
    impressions.loc[impressions.index[0], "user_id"] = "U_UNKNOWN"
    return damaged
