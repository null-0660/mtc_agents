from __future__ import annotations

from typing import Dict, List

import pandas as pd


REQUIRED_COLUMNS = {
    "users": ["user_id", "age", "region", "device_type", "user_segment", "preferred_category", "registration_date", "is_active"],
    "ads": ["ad_id", "campaign_id", "advertiser_id", "category", "creative_format", "bid_cpm", "campaign_start_date", "campaign_end_date", "is_active"],
    "rtb_requests": ["request_id", "user_id", "event_timestamp", "device_type", "region", "placement", "floor_price", "candidates_count", "was_filled", "winner_ad_id", "clearing_price"],
    "impressions": ["impression_id", "request_id", "user_id", "ad_id", "event_timestamp", "placement", "device_type", "region", "bid_cpm", "clicked", "converted"],
}

ALLOWED = {
    "region": {"Moscow", "Saint Petersburg", "Yekaterinburg", "Kazan", "Novosibirsk", "Other"},
    "device_type": {"mobile", "desktop", "tablet"},
    "user_segment": {"new", "active", "loyal", "price_sensitive"},
    "category": {"retail", "finance", "travel", "electronics", "food", "education"},
    "preferred_category": {"retail", "finance", "travel", "electronics", "food", "education"},
    "creative_format": {"banner", "video", "native"},
    "placement": {"feed", "search", "article", "app_popup"},
}


def _add(errors: List[dict], table: str, rule: str, detail: str) -> None:
    errors.append({"table": table, "rule": rule, "detail": detail})


def _check_non_empty(errors: List[dict], table: str, frame: pd.DataFrame, columns: list[str]) -> None:
    for column in columns:
        missing = int(frame[column].isna().sum())
        if frame[column].dtype == "object" or pd.api.types.is_string_dtype(frame[column]):
            missing += int(frame[column].astype("string").str.strip().eq("").fillna(False).sum())
        if missing:
            _add(errors, table, f"not_null_{column}", f"пустых значений в {column}: {missing}")


def _check_category(errors: List[dict], table: str, frame: pd.DataFrame, column: str, allowed: set[str]) -> None:
    invalid = sorted(set(frame[column].dropna().astype(str)) - allowed)
    if invalid:
        _add(errors, table, f"allowed_values_{column}", f"недопустимые значения в {column}: {invalid[:10]}")


def _check_date(errors: List[dict], table: str, frame: pd.DataFrame, column: str) -> pd.Series:
    parsed = pd.to_datetime(frame[column], errors="coerce")
    invalid = int(parsed.isna().sum())
    if invalid:
        _add(errors, table, f"valid_date_{column}", f"не удалось разобрать дат в {column}: {invalid}")
    return parsed


def _check_binary(errors: List[dict], table: str, frame: pd.DataFrame, column: str) -> None:
    values = pd.to_numeric(frame[column], errors="coerce")
    invalid = int((~values.isin([0, 1])).sum())
    if invalid:
        _add(errors, table, f"binary_{column}", f"значений {column}, отличных от 0/1: {invalid}")


def validate_dataset(dataset: Dict[str, pd.DataFrame]) -> dict:
    """Проверить структуру, обязательные значения, категории, ключи и связи таблиц.

    Функция возвращает полный список найденных ошибок, а не останавливается на первой.
    Это удобно для демонстрации и диагностики синтетического набора данных.
    """
    errors: List[dict] = []

    # Сначала проверяем состав таблиц и колонок. При неполной схеме дальнейшие
    # проверки этой таблицы пропускаются, чтобы не получить KeyError.
    for table, columns in REQUIRED_COLUMNS.items():
        if table not in dataset:
            _add(errors, table, "table_exists", "отсутствует обязательная таблица")
            continue
        missing = [column for column in columns if column not in dataset[table].columns]
        if missing:
            _add(errors, table, "required_columns", f"отсутствуют обязательные колонки: {missing}")

    if errors:
        return {"ok": False, "errors": errors, "error_count": len(errors)}

    users = dataset["users"]
    ads = dataset["ads"]
    requests = dataset["rtb_requests"]
    impressions = dataset["impressions"]

    # Обязательные поля. У RTB-полей winner_ad_id и clearing_price NULL
    # допускается только для незаполненных запросов.
    _check_non_empty(errors, "users", users, REQUIRED_COLUMNS["users"])
    _check_non_empty(errors, "ads", ads, REQUIRED_COLUMNS["ads"])
    _check_non_empty(errors, "rtb_requests", requests, [c for c in REQUIRED_COLUMNS["rtb_requests"] if c not in {"winner_ad_id", "clearing_price"}])
    _check_non_empty(errors, "impressions", impressions, REQUIRED_COLUMNS["impressions"])

    # Первичные ключи.
    for table, frame, key in [
        ("users", users, "user_id"),
        ("ads", ads, "ad_id"),
        ("rtb_requests", requests, "request_id"),
        ("impressions", impressions, "impression_id"),
    ]:
        duplicates = int(frame[key].duplicated().sum())
        if duplicates:
            _add(errors, table, "primary_key_unique", f"найдено повторяющихся значений ключа {key}: {duplicates}")

    # Категориальные значения.
    for table, frame, mapping in [
        ("users", users, ["region", "device_type", "user_segment", "preferred_category"]),
        ("ads", ads, ["category", "creative_format"]),
        ("rtb_requests", requests, ["device_type", "region", "placement"]),
        ("impressions", impressions, ["device_type", "region", "placement"]),
    ]:
        for column in mapping:
            _check_category(errors, table, frame, column, ALLOWED[column])

    # Числовые ограничения.
    age = pd.to_numeric(users["age"], errors="coerce")
    invalid_age = int((~age.between(18, 100) | (age % 1 != 0)).sum())
    if invalid_age:
        _add(errors, "users", "age_range", f"значений возраста вне целочисленного диапазона [18, 100]: {invalid_age}")

    for table, frame, column in [("ads", ads, "bid_cpm"), ("impressions", impressions, "bid_cpm")]:
        values = pd.to_numeric(frame[column], errors="coerce")
        invalid = int((values.isna() | (values <= 0)).sum())
        if invalid:
            _add(errors, table, "positive_bid_cpm", f"некорректных или неположительных ставок в {column}: {invalid}")

    floor_price = pd.to_numeric(requests["floor_price"], errors="coerce")
    invalid_floor = int((floor_price.isna() | (floor_price < 0)).sum())
    if invalid_floor:
        _add(errors, "rtb_requests", "non_negative_floor_price", f"отрицательных или некорректных floor_price: {invalid_floor}")

    candidates = pd.to_numeric(requests["candidates_count"], errors="coerce")
    invalid_candidates = int((candidates.isna() | (candidates < 1) | (candidates % 1 != 0)).sum())
    if invalid_candidates:
        _add(errors, "rtb_requests", "positive_integer_candidates_count", f"некорректных candidates_count: {invalid_candidates}")

    # Булевы поля должны содержать только true/false или 0/1.
    for table, frame, column in [
        ("users", users, "is_active"),
        ("ads", ads, "is_active"),
        ("rtb_requests", requests, "was_filled"),
    ]:
        normalized = frame[column].astype("string").str.lower()
        allowed_bool = {"true", "false", "1", "0"}
        invalid = int((~normalized.isin(allowed_bool)).sum())
        if invalid:
            _add(errors, table, f"boolean_{column}", f"значений {column}, отличных от true/false или 0/1: {invalid}")

    # Даты и хронология рекламных кампаний.
    campaign_start = _check_date(errors, "ads", ads, "campaign_start_date")
    campaign_end = _check_date(errors, "ads", ads, "campaign_end_date")
    invalid_campaign_dates = int((campaign_end < campaign_start).fillna(False).sum())
    if invalid_campaign_dates:
        _add(errors, "ads", "campaign_dates_order", f"кампаний с датой окончания раньше начала: {invalid_campaign_dates}")
    _check_date(errors, "users", users, "registration_date")
    _check_date(errors, "rtb_requests", requests, "event_timestamp")
    _check_date(errors, "impressions", impressions, "event_timestamp")

    # Бинарные метки и зависимость конверсии от клика.
    _check_binary(errors, "impressions", impressions, "clicked")
    _check_binary(errors, "impressions", impressions, "converted")
    clicked = pd.to_numeric(impressions["clicked"], errors="coerce")
    converted = pd.to_numeric(impressions["converted"], errors="coerce")
    conversion_without_click = int(((converted == 1) & (clicked != 1)).sum())
    if conversion_without_click:
        _add(errors, "impressions", "conversion_requires_click", f"конверсий без предшествующего клика: {conversion_without_click}")

    # Внешние ключи.
    def check_fk(table: str, frame: pd.DataFrame, column: str, parent: pd.DataFrame, parent_key: str, parent_table: str) -> None:
        invalid = int((~frame[column].isin(set(parent[parent_key]))).sum())
        if invalid:
            _add(errors, table, f"fk_{column}_{parent_table}", f"строк со ссылкой на отсутствующий {parent_key}: {invalid}")

    check_fk("rtb_requests", requests, "user_id", users, "user_id", "users")
    check_fk("rtb_requests", requests.loc[requests["was_filled"].astype(str).str.lower().isin(["true", "1"])], "winner_ad_id", ads, "ad_id", "ads")
    check_fk("impressions", impressions, "user_id", users, "user_id", "users")
    check_fk("impressions", impressions, "ad_id", ads, "ad_id", "ads")
    check_fk("impressions", impressions, "request_id", requests, "request_id", "rtb_requests")

    # Для заполненных RTB-запросов победитель и цена обязательны; для незаполненных — NULL.
    filled = requests["was_filled"].astype(str).str.lower().isin(["true", "1"])
    winner_missing = int((filled & requests["winner_ad_id"].isna()).sum())
    price_missing = int((filled & pd.to_numeric(requests["clearing_price"], errors="coerce").isna()).sum())
    unexpected_winner = int((~filled & requests["winner_ad_id"].notna()).sum())
    unexpected_price = int((~filled & requests["clearing_price"].notna()).sum())
    if winner_missing:
        _add(errors, "rtb_requests", "filled_request_has_winner", f"заполненных запросов без winner_ad_id: {winner_missing}")
    if price_missing:
        _add(errors, "rtb_requests", "filled_request_has_clearing_price", f"заполненных запросов без clearing_price: {price_missing}")
    if unexpected_winner:
        _add(errors, "rtb_requests", "unfilled_request_no_winner", f"незаполненных запросов с winner_ad_id: {unexpected_winner}")
    if unexpected_price:
        _add(errors, "rtb_requests", "unfilled_request_no_price", f"незаполненных запросов с clearing_price: {unexpected_price}")

    clearing_price = pd.to_numeric(requests.loc[filled, "clearing_price"], errors="coerce")
    invalid_price = int((clearing_price.isna() | (clearing_price <= 0)).sum())
    if invalid_price:
        _add(errors, "rtb_requests", "positive_clearing_price", f"некорректных clearing_price у заполненных запросов: {invalid_price}")

    # На один запрос допускается максимум один показ.
    duplicate_request_impressions = int(impressions["request_id"].duplicated().sum())
    if duplicate_request_impressions:
        _add(errors, "impressions", "one_impression_per_request", f"RTB-запросов с несколькими показами: {duplicate_request_impressions}")

    # Каждый показ должен быть связан с запросом, который действительно завершился показом.
    filled_ids = set(requests.loc[filled, "request_id"].dropna())
    not_filled = int((~impressions["request_id"].isin(filled_ids)).sum())
    if not_filled:
        _add(errors, "impressions", "impression_requires_filled_request", f"показов связаны с незаполненными или отсутствующими запросами: {not_filled}")

    # Проверяем, что факт показа соответствует победителю и пользователю исходного запроса.
    # Дубликаты RTB уже зарегистрированы как нарушение PK. Для неоднозначного
    # ключа нельзя сопоставить показ с единственным исходным запросом.
    # Проверяем совпадение пользователя/победителя только для уникальных ключей.
    request_lookup = requests.loc[~requests["request_id"].duplicated(keep=False)].set_index("request_id")
    matched = impressions["request_id"].isin(request_lookup.index)
    valid_impressions = impressions.loc[matched]
    if len(valid_impressions):
        req = request_lookup.loc[valid_impressions["request_id"]]
        mismatch_user = int((valid_impressions["user_id"].to_numpy() != req["user_id"].to_numpy()).sum())
        mismatch_ad = int((valid_impressions["ad_id"].to_numpy() != req["winner_ad_id"].to_numpy()).sum())
        if mismatch_user:
            _add(errors, "impressions", "impression_user_matches_request", f"показов с пользователем, не совпадающим с запросом: {mismatch_user}")
        if mismatch_ad:
            _add(errors, "impressions", "impression_ad_matches_winner", f"показов с объявлением, не совпадающим с победителем: {mismatch_ad}")

    return {"ok": len(errors) == 0, "errors": errors, "error_count": len(errors)}


def assert_dataset_valid(dataset: Dict[str, pd.DataFrame]) -> None:
    report = validate_dataset(dataset)
    if not report["ok"]:
        details = "; ".join(f"{e['table']}.{e['rule']}: {e['detail']}" for e in report["errors"])
        raise ValueError(f"Проверка набора данных не пройдена: {details}")
