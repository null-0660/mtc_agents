"""Данные для контрольных задач quality (#1–#5) и de (#6, #9).

1. data/dq_demo/ — копия data/demo/ с ИЗВЕСТНЫМ числом ошибок: inject_anomalies + контролируемые дефекты
   по правилам задач. Ожидаемые цифры — в data/dq_demo/expected.json; тесты задач сверяют, что агент
   нашёл ровно столько.
2. data/demo/new_source.csv — пример новой выгрузки для DE-1 (#6): «грязные» заголовки и строки без ключа.
3. data/demo/batches/*.json — батчи JSON Lines для DE-4 (#9) с битыми записями.

Запуск из корня репозитория: python scripts/make_task_data.py
Результат детерминирован (фиксированный seed), поэтому файлы можно хранить в git.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from mts_ml.synthetic_data import inject_anomalies  # noqa: E402

DEMO = ROOT / "data" / "demo"
DQ = ROOT / "data" / "dq_demo"
NAMES = ["users", "ads", "rtb_requests", "impressions"]
FORMATS = {"banner", "video", "native"}


def _load() -> dict[str, pd.DataFrame]:
    return {n: pd.read_csv(DEMO / f"{n}.csv") for n in NAMES}


def _damage(data: dict[str, pd.DataFrame]) -> dict[str, pd.DataFrame]:
    """Контролируемые дефекты. Строки выбираются фиксированно и не пересекаются между правилами."""
    rng = np.random.default_rng(2026)
    d = inject_anomalies(data, rate=0.01, seed=7)  # age=12, bid_cpm=-1, impressions.user_id=U_UNKNOWN
    u, a, r, i = (d[n] for n in NAMES)

    # users: пропуски, пустые строки, возраст вне диапазона, дубли user_id
    free = [x for x in u.index if u.at[x, "age"] != 12]
    pick = rng.choice(free, size=12, replace=False)
    u.loc[pick[0:3], "user_id"] = None
    u.loc[pick[3:8], "region"] = ""
    u.loc[pick[8:10], "device_type"] = None
    u.loc[pick[10], "age"] = 150
    u.loc[pick[11], "age"] = 5
    dup_src = [x for x in u.index if x not in set(pick) and u.at[x, "age"] != 12][:4]
    u = pd.concat([u, u.loc[dup_src]], ignore_index=True)

    # ads: ставки, даты, is_active, формат, дубль ad_id
    rows = list(a.index[1:9])  # строка 0 уже испорчена inject_anomalies (bid_cpm=-1)
    a["bid_cpm"] = a["bid_cpm"].astype(float)
    a.loc[rows[0], "bid_cpm"] = 0.0
    a.loc[rows[1], "bid_cpm"] = np.nan
    for x in rows[2:4]:
        a.loc[x, ["campaign_start_date", "campaign_end_date"]] = [a.at[x, "campaign_end_date"], a.at[x, "campaign_start_date"]]
    a["is_active"] = a["is_active"].astype(object)
    a.loc[rows[4], "is_active"] = "yes"
    a.loc[rows[5:7], "creative_format"] = "gif"
    a = pd.concat([a, a.loc[[a.index[20]]]], ignore_index=True)

    # rtb_requests: дубли, битые даты, противоречия was_filled, отрицательная цена, выбросы
    filled = r.index[r["was_filled"]].to_numpy()
    unfilled = r.index[~r["was_filled"]].to_numpy()
    fp = rng.choice(filled, size=6, replace=False)
    up = rng.choice(unfilled, size=2, replace=False)
    r["winner_ad_id"] = r["winner_ad_id"].astype(object)
    r.loc[fp[0:3], "winner_ad_id"] = None
    r.loc[fp[3], "clearing_price"] = -3.5
    r.loc[fp[4:6], "clearing_price"] = 500.0
    r.loc[up, "clearing_price"] = 4.2
    bad_ts = rng.choice([x for x in r.index if x not in set(fp) | set(up)], size=2, replace=False)
    r["event_timestamp"] = r["event_timestamp"].astype(object)
    r.loc[bad_ts[0], "event_timestamp"] = "not-a-date"
    r.loc[bad_ts[1], "event_timestamp"] = None
    r = pd.concat([r, r.loc[[r.index[100], r.index[200]]]], ignore_index=True)

    # impressions: воронка, флаги, ссылки на несуществующие объявления и запросы
    ip = rng.choice(i.index[i.index > 0].to_numpy(), size=7, replace=False)
    i.loc[ip[0:3], ["clicked", "converted"]] = [0, 1]
    i.loc[ip[3], "clicked"] = 2
    i.loc[ip[4], "ad_id"] = "A_UNKNOWN"
    i.loc[ip[5], "request_id"] = "R_MISSING"
    i.loc[ip[6], "request_id"] = r.at[up[0], "request_id"]  # ссылка на незаполненный запрос
    return {"users": u, "ads": a, "rtb_requests": r, "impressions": i}


def _blank(s: pd.Series) -> pd.Series:
    return s.isna() | s.astype(str).str.strip().eq("")


def _flag(s: pd.Series) -> pd.Series:
    return s.map(lambda v: str(v).strip().lower() == "true")


def _expected(d: dict[str, pd.DataFrame]) -> dict:
    """Ожидаемые цифры — по контрактам из docstring тестов tests/test_dq_*.py."""
    u, a, r, i = (d[n] for n in NAMES)
    required = ["user_id", "registration_date", "region", "device_type", "user_segment", "age", "is_active"]
    age = pd.to_numeric(u["age"], errors="coerce")
    users = {
        "total_rows": len(u),
        "missing": {c: int(_blank(u[c]).sum()) for c in required},
        "duplicate_user_ids": int(u.loc[~_blank(u["user_id"]), "user_id"].duplicated().sum()),
        "invalid_age": int((age.notna() & ~age.between(18, 100)).sum()),
    }

    bid = pd.to_numeric(a["bid_cpm"], errors="coerce")
    act_ok = a["is_active"].map(lambda v: isinstance(v, bool) or str(v).strip().lower() in ("true", "false"))
    ads = {
        "total_rows": len(a),
        "violations": {
            "ad_id_missing": int(_blank(a["ad_id"]).sum()),
            "ad_id_duplicates": int(a.loc[~_blank(a["ad_id"]), "ad_id"].duplicated().sum()),
            "bid_cpm_invalid": int((bid.isna() | (bid <= 0)).sum()),
            "date_order": int((pd.to_datetime(a["campaign_start_date"]) > pd.to_datetime(a["campaign_end_date"])).sum()),
            "is_active_invalid": int((~act_ok.astype(bool)).sum()),
            "creative_format_invalid": int((~a["creative_format"].isin(FORMATS)).sum()),
        },
    }

    filled = _flag(r["was_filled"])
    price = pd.to_numeric(r["clearing_price"], errors="coerce")
    win = ~_blank(r["winner_ad_id"])
    ok = price[price >= 0]
    q1, q3 = ok.quantile(0.25), ok.quantile(0.75)
    iqr = q3 - q1
    ts = pd.to_datetime(r["event_timestamp"], errors="coerce", format="mixed")
    rtb = {
        "rtb_rows": len(r),
        "imp_rows": len(i),
        "duplicate_request_ids": int(r["request_id"].duplicated().sum()),
        "bad_timestamps": int(ts.isna().sum()),
        "filled_inconsistent": int((filled & (~win | price.isna() | (price < 0))).sum()),
        "unfilled_inconsistent": int((~filled & (win | price.notna())).sum()),
        "invalid_flags": int((~(i["clicked"].isin([0, 1]) & i["converted"].isin([0, 1]))).sum()),
        "conversion_without_click": int(((i["converted"] == 1) & (i["clicked"] == 0)).sum()),
        "negative_clearing_price": int((price < 0).sum()),
        "clearing_price_outliers": int(((ok > q3 + 1.5 * iqr) | (ok < q1 - 1.5 * iqr)).sum()),
    }

    user_ids = set(u["user_id"].dropna())
    ad_ids = set(a["ad_id"].dropna())
    fr = r[filled]
    filled_ids = set(fr["request_id"])
    integrity = {
        "rtb_user_id": int((~r["user_id"].isin(user_ids)).sum()),
        "imp_user_id": int((~i["user_id"].isin(user_ids)).sum()),
        "rtb_winner_ad_id": int((~fr["winner_ad_id"].isin(ad_ids)).sum()),
        "imp_ad_id": int((~i["ad_id"].isin(ad_ids)).sum()),
        "imp_request_id": int((~i["request_id"].isin(filled_ids)).sum()),
    }
    return {"users": users, "ads": ads, "rtb": rtb, "integrity": integrity}


NEW_SOURCE = """ Impression_ID ,Request_ID,USER_ID,Ad_ID,Event Timestamp,Bid_CPM,Clicked,Converted
"""


def _new_source(i: pd.DataFrame) -> str:
    """Выгрузка 40 показов с «грязными» заголовками; у 5 строк нет impression_id."""
    rows = i.head(40).copy()
    rows.loc[rows.index[[3, 11, 19, 27, 35]], "impression_id"] = ""
    lines = [NEW_SOURCE.rstrip("\n")]
    for _, x in rows.iterrows():
        lines.append(",".join(str(v) for v in [x.impression_id, x.request_id, x.user_id, x.ad_id,
                                               x.event_timestamp, x.bid_cpm, x.clicked, x.converted]))
    return "\n".join(lines) + "\n"


def _batches(r: pd.DataFrame) -> list[list[str]]:
    """3 батча JSON Lines по 10 строк: валидные события, битый JSON, пропуски обязательных полей."""
    cols = ["request_id", "user_id", "event_timestamp", "device_type", "region", "placement",
            "floor_price", "candidates_count", "was_filled", "winner_ad_id", "clearing_price"]
    events = r[cols].iloc[:30].astype(object).where(r[cols].iloc[:30].notna(), None).to_dict("records")
    for e in events:
        e["was_filled"] = bool(e["was_filled"])
    batches = [[json.dumps(e, ensure_ascii=False, default=str) for e in events[k:k + 10]] for k in (0, 10, 20)]
    batches[1][2] = '{"request_id": "R_BROKEN", "user_id": '  # битый JSON
    batches[1][5] = json.dumps({k: v for k, v in events[15].items() if k != "user_id"}, default=str)
    batches[2][0] = json.dumps({**events[20], "event_timestamp": ""}, default=str)
    batches[2][7] = "[1, 2, 3]"
    return batches


def main() -> None:
    data = _load()
    damaged = _damage(data)
    DQ.mkdir(parents=True, exist_ok=True)
    for name, frame in damaged.items():
        frame.to_csv(DQ / f"{name}.csv", index=False)
    # Считаем ожидаемые значения по фактически записанным CSV, а не
    # по объектам до сериализации (пустые строки становятся NaN).
    expected = _expected({name: pd.read_csv(DQ / f"{name}.csv") for name in NAMES})
    (DQ / "expected.json").write_text(json.dumps(expected, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    (DEMO / "new_source.csv").write_text(_new_source(data["impressions"]), encoding="utf-8")
    bdir = DEMO / "batches"
    bdir.mkdir(exist_ok=True)
    for n, lines in enumerate(_batches(data["rtb_requests"]), 1):
        (bdir / f"batch_{n:02d}.json").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps(expected, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
