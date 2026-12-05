from __future__ import annotations

from typing import Dict, Tuple

import numpy as np
import pandas as pd


BASE_NUMERIC_FEATURES = ["age", "bid_cpm"]
BASE_CATEGORICAL_FEATURES = ["region", "device_type", "user_segment", "ad_category", "creative_format", "placement"]
ENGINEERED_NUMERIC_FEATURES = ["event_hour", "day_of_week", "category_match", "bid_log"]


def make_feature_frame(dataset: Dict[str, pd.DataFrame], engineered: bool = True) -> Tuple[pd.DataFrame, pd.Series, pd.Series]:
    """Соединить факты о показах со справочниками пользователей и объявлений и
    сформировать признаки без утечки целевой переменной.

    Возвращает X, y и временные метки событий. `clicked` и `converted`
    не включаются в X. `converted` исключён, поскольку возникает после клика.
    """
    impressions = dataset["impressions"].copy()
    users = dataset["users"][["user_id", "age", "user_segment", "preferred_category"]].copy()
    ads = dataset["ads"][["ad_id", "category", "creative_format"]].copy()

    frame = impressions.merge(users, on="user_id", how="left", validate="many_to_one")
    frame = frame.merge(ads, on="ad_id", how="left", validate="many_to_one")
    timestamps = pd.to_datetime(frame["event_timestamp"], errors="raise")

    X = pd.DataFrame(index=frame.index)
    X["age"] = pd.to_numeric(frame["age"], errors="coerce")
    X["bid_cpm"] = pd.to_numeric(frame["bid_cpm"], errors="coerce")
    X["region"] = frame["region"].astype("string")
    X["device_type"] = frame["device_type"].astype("string")
    X["user_segment"] = frame["user_segment"].astype("string")
    X["ad_category"] = frame["category"].astype("string")
    X["creative_format"] = frame["creative_format"].astype("string")
    X["placement"] = frame["placement"].astype("string")

    if engineered:
        X["event_hour"] = timestamps.dt.hour.astype(int)
        X["day_of_week"] = timestamps.dt.dayofweek.astype(int)
        X["category_match"] = (frame["preferred_category"] == frame["category"]).astype(int)
        X["bid_log"] = np.log1p(X["bid_cpm"].clip(lower=0))

    y = pd.to_numeric(frame["clicked"], errors="raise").astype(int)
    return X, y, timestamps


def feature_columns(engineered: bool = True) -> tuple[list[str], list[str]]:
    numeric = BASE_NUMERIC_FEATURES + (ENGINEERED_NUMERIC_FEATURES if engineered else [])
    return numeric, BASE_CATEGORICAL_FEATURES.copy()
