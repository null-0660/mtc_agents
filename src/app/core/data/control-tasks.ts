import { AgentType } from '../models';

/**
 * 15 контрольных задач команды (по 5 на агента) — тексты как в источниках, без правок:
 * quality и de — GitHub Issues #1–#10 репозитория null-0660/mtc_agents,
 * ml — карточки docs/task_cards/ML-0*.md ветки ML (они же Issues #11–#15).
 * Тесты ML — функции из tests/ ветки ML; для quality/de — файл из строки «Проверка».
 */
export interface ControlTask {
  id: string;
  /** Номер Issue в репозитории TEAM_REPO. */
  issue: number;
  agent: AgentType;
  title: string;
  /** «Описание задачи» (quality/de) или «Контекст» (ml). */
  about: string;
  inputs: string;
  /** Строка «Результат» из Issue (для ml — пусто). */
  result: string;
  resultFile: string;
  testCommand: string;
  /** «Что нужно сделать». */
  plan: string[];
  /** «Ожидаемый результат» (quality/de) или «Критерии приёмки» (ml). */
  acceptance: string[];
  tests: string[];
  dataset: string;
  target?: string;
  card?: string;
}

export const TEAM_REPO = 'null-0660/mtc_agents';
export const TEAM_REPO_URL = `https://github.com/${TEAM_REPO}`;

export const CONTROL_TASKS: ControlTask[] = [
  {
    id: "TRI-001",
    issue: 1,
    agent: "analyst",
    title: "Проверка пропусков и дубликатов в таблице пользователей (users)",
    about: "Необходимо провести базовый аудит качества данных в таблице пользователей users. В выгрузке могут встречаться пропуски в ключевых полях и повторяющиеся записи пользователей.",
    inputs: "data/demo/users.csv (или копия с аномалиями для тестов качества)",
    result: "файл analytics/dq_users.py, функция check_users(df) — возвращает словарь/отчёт с количеством пропусков по колонкам, числом дубликатов user_id и очищенный DataFrame (или список нарушений согласно тестам).",
    resultFile: "analytics/dq_users.py",
    testCommand: "pytest tests/test_dq_users.py",
    plan: [
      "Проверить колонку user_id на наличие пропусков (NULL / пустых значений) и дубликатов.",
      "Проверить долю пропусков по остальным обязательным колонкам таблицы users (registration_date, region, device_type, user_segment, age, is_active).",
      "Проверить диапазон возраста age (от 18 до 100 включительно).",
      "Реализовать функцию проверки/очистки check_users(df) и убедиться, что все автотесты проходят успешно."
    ],
    acceptance: [
      "Сохранённый код в analytics/dq_users.py.",
      "Пройденные автотесты (pytest tests/test_dq_users.py).",
      "Итоговый отчёт с цифрами: сколько всего строк проверено, сколько найдено пропусков и дубликатов."
    ],
    tests: [
      "tests/test_dq_users.py"
    ],
    dataset: "users"
  },
  {
    id: "TRI-002",
    issue: 2,
    agent: "analyst",
    title: "Проверка валидности цен и дат в таблице рекламы (ads)",
    about: "В данных о рекламных объявлениях (ads) могут встречаться подозрительные записи: отрицательные или нулевые ставки bid_cpm, некорректные интервалы дат кампании и невалидные значения is_active.",
    inputs: "data/demo/ads.csv",
    result: "файл analytics/dq_ads.py, функция check_ads(df) — возвращает словарь/отчёт с количеством нарушений по каждому правилу и очищенный DataFrame.",
    resultFile: "analytics/dq_ads.py",
    testCommand: "pytest tests/test_dq_ads.py",
    plan: [
      "Проверить ad_id на уникальность и отсутствие пропусков.",
      "Найти записи, где ставка bid_cpm меньше или равна 0 либо равна NULL.",
      "Найти записи, где дата начала кампании больше даты окончания (campaign_start_date > campaign_end_date).",
      "Проверить поле is_active на допустимые логические значения (true / false), а creative_format — на допустимый список (banner, video, native).",
      "Реализовать check_ads(df) и пройти автотесты."
    ],
    acceptance: [
      "Рабочий код в analytics/dq_ads.py.",
      "Пройденные автотесты (pytest tests/test_dq_ads.py).",
      "Отчёт с разбивкой количества ошибок по каждому правилу."
    ],
    tests: [
      "tests/test_dq_ads.py"
    ],
    dataset: "ads"
  },
  {
    id: "TRI-003",
    issue: 3,
    agent: "analyst",
    title: "Проверка логики воронки и выбросов в RTB-запросах (rtb_requests)",
    about: "В потоке RTB-аукционов (rtb_requests) и показах (impressions) возможны логические противоречия: например, у заполненного запроса (was_filled == true) отсутствует победитель или цена, либо в impressions зафиксирована конверсия без клика (converted == 1 при clicked == 0).",
    inputs: "data/demo/rtb_requests.csv, data/demo/impressions.csv",
    result: "файл analytics/dq_rtb.py, функция check_rtb_and_impressions(rtb_df, imp_df) — возвращает словарь/отчёт с количеством логических нарушений и выбросов по clearing_price.",
    resultFile: "analytics/dq_rtb.py",
    testCommand: "pytest tests/test_dq_rtb.py",
    plan: [
      "Проверить уникальность request_id и корректность event_timestamp (нет NULL и битых дат).",
      "Проверить логику rtb_requests: при was_filled == true должны быть заполнены winner_ad_id и clearing_price >= 0; при was_filled == false они должны быть пустыми.",
      "Проверить логику воронки в impressions: clicked и converted содержат только 0 или 1, и если converted == 1, то clicked обязан быть равен 1.",
      "Выявить отрицательные значения и резкие выбросы по clearing_price.",
      "Реализовать модуль проверки и пройти автотесты."
    ],
    acceptance: [
      "Код проверки в analytics/dq_rtb.py.",
      "Пройденные автотесты (pytest tests/test_dq_rtb.py).",
      "Отчёт с количеством противоречивых событий и описанием выбросов по clearing_price."
    ],
    tests: [
      "tests/test_dq_rtb.py"
    ],
    dataset: "rtb_requests"
  },
  {
    id: "TRI-004",
    issue: 4,
    agent: "analyst",
    title: "Проверка ссылочной целостности между RTB-запросами и справочниками",
    about: "При соединении таблиц rtb_requests и impressions со справочниками users и ads часть записей может теряться из-за «сиротских» идентификаторов, которых нет в справочниках.",
    inputs: "data/demo/users.csv, data/demo/ads.csv, data/demo/rtb_requests.csv, data/demo/impressions.csv",
    result: "файл analytics/dq_integrity.py, функция check_referential_integrity(users_df, ads_df, rtb_df, imp_df) — возвращает словарь/отчёт с количеством и долей «сиротских» записей и примерами проблемных ID.",
    resultFile: "analytics/dq_integrity.py",
    testCommand: "pytest tests/test_dq_integrity.py",
    plan: [
      "Проверить, все ли user_id из rtb_requests и impressions присутствуют в users.user_id.",
      "Проверить, все ли winner_ad_id из rtb_requests (где was_filled == true) и ad_id из impressions присутствуют в ads.ad_id.",
      "Проверить, что каждый request_id из impressions ссылается на заполненный запрос в rtb_requests.",
      "Подсчитать долю «сиротских» записей (в штуках и процентах) и реализовать функцию проверки."
    ],
    acceptance: [
      "Код проверки в analytics/dq_integrity.py.",
      "Пройденные автотесты (pytest tests/test_dq_integrity.py).",
      "Отчёт с точным процентом несвязанных user_id, winner_ad_id / ad_id и request_id."
    ],
    tests: [
      "tests/test_dq_integrity.py"
    ],
    dataset: "rtb_requests"
  },
  {
    id: "TRI-005",
    issue: 5,
    agent: "analyst",
    title: "Сводный пайплайн мониторинга качества данных (Data Quality Summary)",
    about: "Команде нужен единый модуль, который прогоняет базовые проверки сразу по всем четырём таблицам (users, ads, rtb_requests, impressions) и формирует сводную метрику здоровья данных.",
    inputs: "data/demo/users.csv, data/demo/ads.csv, data/demo/rtb_requests.csv, data/demo/impressions.csv",
    result: "файл analytics/dq_summary.py, функция run_dq_summary(data_dir) — возвращает сводный словарь с долей валидных строк по каждой таблице и общим статусом (OK / WARNING).",
    resultFile: "analytics/dq_summary.py",
    testCommand: "pytest tests/test_dq_summary.py",
    plan: [
      "Объединить проверки полноты, уникальности, диапазонов и ссылочной целостности для всех четырёх таблиц.",
      "Рассчитать итоговый процент корректных записей по каждой таблице и общий статус.",
      "Сохранить код и пройти полный набор автотестов."
    ],
    acceptance: [
      "Готовый модуль в analytics/dq_summary.py.",
      "Пройденные автотесты (pytest tests/test_dq_summary.py).",
      "Сводный отчёт по всем четырём таблицам."
    ],
    tests: [
      "tests/test_dq_summary.py"
    ],
    dataset: "users, ads, rtb_requests, impressions"
  },
  {
    id: "TRI-006",
    issue: 6,
    agent: "data_engineer",
    title: "Задача DE-1: Подключение нового источника данных (CSV/Parquet) и базовая валидация схемы",
    about: "Необходимо реализовать модуль загрузки данных из нового внешнего источника (выгрузка событий/справочника в формате CSV или Parquet) в целевую директорию проекта с проверкой обязательных колонок и типов данных.",
    inputs: "data/demo/new_source.csv (пример новой выгрузки от ML-специалиста)",
    result: "файл de/ingest_source.py, функция ingest_new_source(input_path, output_path) — читает, валидирует, очищает и сохраняет данные, возвращая статистику загрузки (словарь).",
    resultFile: "de/ingest_source.py",
    testCommand: "pytest tests/test_de_ingest.py",
    plan: [
      "Реализовать чтение нового источника с обработкой отсутствующих или пустых файлов.",
      "Привести названия колонок и типы данных к единому стандарту (02_tables.md).",
      "Отфильтровать битые строки без ключевого идентификатора и сохранить очищенный результат.",
      "Пройти автотесты."
    ],
    acceptance: [
      "Рабочий код в de/ingest_source.py.",
      "Пройденные автотесты (pytest tests/test_de_ingest.py).",
      "Отчёт с количеством загруженных, очищенных и отброшенных строк."
    ],
    tests: [
      "tests/test_de_ingest.py"
    ],
    dataset: "new_source"
  },
  {
    id: "TRI-007",
    issue: 7,
    agent: "data_engineer",
    title: "Задача DE-2: Сборка аналитической витрины эффективности рекламы (mart_ad_performance)",
    about: "Для аналитиков и дашборда требуется автоматическая сборка витрины mart_ad_performance по дням и рекламным объявлениям на основе таблиц impressions и ads.",
    inputs: "data/demo/impressions.csv, data/demo/ads.csv",
    result: "файл de/mart_ad_performance.py, функция build_mart_ad_performance(impressions_df, ads_df) — возвращает итоговый DataFrame витрины.",
    resultFile: "de/mart_ad_performance.py",
    testCommand: "pytest tests/test_de_mart_ad.py",
    plan: [
      "Объединить impressions и ads по ad_id.",
      "Рассчитать по каждому дню (из event_timestamp) и ad_id / campaign_id: impressions (число показов), clicks (SUM(clicked) из impressions), ctr (с защитой от деления на ноль), total_spend (SUM(clearing_price)) и avg_clearing_price.",
      "Сохранить витрину в целевой формат и пройти автотесты."
    ],
    acceptance: [
      "Скрипт сборки витрины в de/mart_ad_performance.py.",
      "Пройденные автотесты (pytest tests/test_de_mart_ad.py).",
      "Отчёт с примером агрегатов и итоговым числом строк витрины."
    ],
    tests: [
      "tests/test_de_mart_ad.py"
    ],
    dataset: "mart_ad_performance"
  },
  {
    id: "TRI-008",
    issue: 8,
    agent: "data_engineer",
    title: "Задача DE-3: Сборка витрины пользовательских признаков для ML (mart_user_features)",
    about: "Для обучения ML-модели предсказания клика (clicked) нужна витрина признаков пользователей mart_user_features, объединяющая профиль из users и историю активности из rtb_requests и impressions.",
    inputs: "data/demo/users.csv, data/demo/rtb_requests.csv, data/demo/impressions.csv",
    result: "файл de/mart_user_features.py, функция build_mart_user_features(users_df, rtb_df, imp_df) — возвращает итоговый DataFrame витрины по уникальным user_id.",
    resultFile: "de/mart_user_features.py",
    testCommand: "pytest tests/test_de_mart_users.py",
    plan: [
      "Агрегировать по user_id статистику: число запросов из rtb_requests, число показов и кликов (SUM(clicked)) из impressions, исторический CTR и среднюю clearing_price.",
      "Соединить агрегаты с таблицей users (LEFT JOIN от users, чтобы не терять пользователей без показов; пропуски в счётчиках заполнить нулями).",
      "Проверить уникальность user_id и отсутствие NaN в ключевых фичах.",
      "Пройти автотесты."
    ],
    acceptance: [
      "Модуль сборки витрины в de/mart_user_features.py.",
      "Пройденные автотесты (pytest tests/test_de_mart_users.py).",
      "Отчёт по полноте витрины и распределению основных признаков."
    ],
    tests: [
      "tests/test_de_mart_users.py"
    ],
    dataset: "mart_user_features"
  },
  {
    id: "TRI-009",
    issue: 9,
    agent: "data_engineer",
    title: "Задача DE-4: Обработка потокового источника / батчей (Kafka / инкрементальная загрузка)",
    about: "Новые RTB-события поступают порциями (батчами JSON). Необходимо реализовать инкрементальный загрузчик, который корректно дозаписывает валидные события и изолирует битые записи.",
    inputs: "батчи JSON с битыми записями (например, data/demo/batches/*.json)",
    result: "файл de/stream_loader.py, функция load_json_batches(batch_paths, target_path) — возвращает словарь с числом успешно загруженных и отбракованных записей.",
    resultFile: "de/stream_loader.py",
    testCommand: "pytest tests/test_de_stream.py",
    plan: [
      "Реализовать чтение входящего батча JSON-записей.",
      "Изолировать некорректные сообщения (битый JSON или отсутствие обязательных полей), чтобы одна битая запись не роняла весь пайплайн.",
      "Добавить новые валидные события в целевое хранилище и пройти автотесты."
    ],
    acceptance: [
      "Устойчивый загрузчик в de/stream_loader.py.",
      "Пройденные автотесты (pytest tests/test_de_stream.py).",
      "Отчёт о количестве успешно обработанных и отбракованных сообщений."
    ],
    tests: [
      "tests/test_de_stream.py"
    ],
    dataset: "rtb_requests"
  },
  {
    id: "TRI-010",
    issue: 10,
    agent: "data_engineer",
    title: "Задача DE-5: Идемпотентность пайплайна загрузки и дедупликация при повторном запуске",
    about: "При повторном запуске ETL-пайплайна за тот же период данные в витринах не должны дублироваться. Необходимо обеспечить идемпотентность загрузки.",
    inputs: "data/demo/rtb_requests.csv, data/demo/impressions.csv",
    result: "файл de/idempotent_load.py, функция upsert_records(existing_df, new_df, key_cols) — возвращает дедуплицированный DataFrame без дублей по key_cols.",
    resultFile: "de/idempotent_load.py",
    testCommand: "pytest tests/test_de_idempotent.py",
    plan: [
      "Реализовать механизм дедупликации по первичному ключу (request_id, impression_id или (date, ad_id)) при записи в целевую витрину.",
      "Проверить, что двойной запуск пайплайна на одних и тех же входных данных даёт абсолютно идентичное число строк и суммы метрик.",
      "Пройти автотесты."
    ],
    acceptance: [
      "Идемпотентный загрузчик в de/idempotent_load.py.",
      "Пройденные автотесты (pytest tests/test_de_idempotent.py).",
      "Отчёт с подтверждением равенства метрик после повторного прогона."
    ],
    tests: [
      "tests/test_de_idempotent.py"
    ],
    dataset: "rtb_requests, impressions"
  },
  {
    id: "TRI-011",
    issue: 11,
    agent: "ml_engineer",
    title: "ML-01 — Обучить и оценить базовую CTR-модель",
    about: "Команде нужна воспроизводимая базовая модель, которая прогнозирует, будет ли кликнут фактически показанный рекламный материал. Модель служит точкой отсчёта для последующих улучшений и не предназначена для принятия промышленных решений о ставках.",
    inputs: "users.csv, ads.csv, impressions.csv; схема описана в ../data_dictionary.md",
    result: "",
    resultFile: "src/mts_ml/modeling.py",
    testCommand: "pytest tests/test_features.py tests/test_modeling.py",
    plan: [
      "Соединить факты о показах со справочниками пользователей и объявлений по объявленным ключам.",
      "Построить конвейер предварительной обработки данных и классификации.",
      "Разделить данные по времени на обучающую, валидационную и тестовую выборки в пропорции 70/15/15.",
      "Выбрать порог вероятности только на валидационной выборке.",
      "Рассчитать метрики на отложенной тестовой выборке и сравнить результат с наивным классификатором, использующим только априорную долю класса.",
      "Сохранить обученную модель и метрики в JSON."
    ],
    acceptance: [
      "Конвейер обучается на чистых синтетических данных без ручного изменения файлов.",
      "На фиксированном демонстрационном наборе данных (seed) ROC-AUC на тестовой выборке не ниже 0,55 и как минимум на 0,05 выше ROC-AUC наивного случайного ранжирования. Это критерий для фиксированного демонстрационного набора, а не для реального рекламного трафика.",
      "Тестовый период хронологически позже обучающего и валидационного периодов.",
      "Порог классификации выбирается только по валидационным данным.",
      "clicked, converted, идентификаторы и признаки, возникающие после события, не используются как входы модели.",
      "Сохранены модель и манифест признаков; отчёт содержит ROC-AUC, average precision (среднюю точность), precision (точность), recall (полноту), F1, log loss, размер выборки и долю положительного класса.",
      "Полный набор автоматических тестов проходит успешно."
    ],
    tests: [
      "test_features.py::test_feature_engineering_is_leakage_safe",
      "test_features.py::test_base_and_engineered_feature_sets_differ",
      "test_features.py::test_engineered_features_do_not_reduce_auc_on_fixed_demo_seed",
      "test_modeling.py::test_temporal_split_is_ordered",
      "test_modeling.py::test_threshold_search_returns_valid_threshold",
      "test_modeling.py::test_ctr_model_beats_random_ranker"
    ],
    dataset: "impressions",
    target: "impressions.clicked",
    card: "docs/task_cards/ML-01-baseline-ctr.md"
  },
  {
    id: "TRI-012",
    issue: 12,
    agent: "ml_engineer",
    title: "ML-02 — Добавить конструирование признаков без утечки целевой переменной",
    about: "Качество CTR-модели может улучшиться за счёт взаимодействий между признаками и временного контекста. В проекте уже есть исходный набор признаков, поэтому агент может сравнить его с расширенным набором при одинаковом хронологическом разбиении.",
    inputs: "",
    result: "",
    resultFile: "src/mts_ml/features.py",
    testCommand: "pytest tests/test_features.py tests/test_modeling.py",
    plan: [
      "Добавить и описать четыре производных признака: Сравнить исходную и расширенную модели при одинаковом начальном значении генератора и одинаковом способе разбиения данных. Не выбирать признаки на основании результатов отложенной тестовой выборки.",
      "category_match: совпадает ли предпочтительная категория пользователя с категорией объявления;",
      "event_hour: час показа;",
      "day_of_week: день недели, когда состоялся показ;",
      "bid_log: log1p(bid_cpm) — логарифмическое преобразование ставки, уменьшающее влияние сильной асимметрии распределения."
    ],
    acceptance: [
      "Все четыре производных признака детерминированы и не содержат пропусков на чистом демонстрационном наборе данных.",
      "Матрица признаков не содержит clicked, converted, исходные идентификаторы и результаты, которые становятся известны после события.",
      "Конструирование признаков не изменяет исходные CSV-файлы.",
      "ROC-AUC расширенной модели на тестовой выборке не хуже исходной более чем на 0,01; фактическое улучшение, если оно есть, отражается в отчёте, а не предполагается заранее.",
      "Модульные тесты проверяют совпадение категорий, извлечение времени, размер выходных данных и исключение запрещённых признаков."
    ],
    tests: [
      "test_features.py::test_feature_engineering_is_leakage_safe",
      "test_features.py::test_base_and_engineered_feature_sets_differ",
      "test_features.py::test_engineered_features_do_not_reduce_auc_on_fixed_demo_seed",
      "test_modeling.py::test_temporal_split_is_ordered",
      "test_modeling.py::test_threshold_search_returns_valid_threshold",
      "test_modeling.py::test_ctr_model_beats_random_ranker"
    ],
    dataset: "impressions",
    card: "docs/task_cards/ML-02-feature-engineering.md"
  },
  {
    id: "TRI-013",
    issue: 13,
    agent: "ml_engineer",
    title: "ML-03 — Выбрать порог классификации для несбалансированной целевой переменной",
    about: "Целевая переменная CTR обычно является несбалансированной бинарной переменной. Порог 0,5, заданный по умолчанию, не обязательно подходит для такой задачи. Порог нужно выбирать, не обращаясь к меткам итоговой тестовой выборки.",
    inputs: "",
    result: "",
    resultFile: "src/mts_ml/modeling.py",
    testCommand: "pytest tests/test_modeling.py",
    plan: [
      "Реализовать поиск порога на валидационной части данных. Основная метрика для выбора — F1. Дополнительно можно поддержать ограничение по precision при условии recall не ниже 0,5. Выбранный порог применить один раз к неизменённой тестовой выборке."
    ],
    acceptance: [
      "Порог находится в диапазоне от 0 до 1 и выбирается только на валидационных данных.",
      "Отчёт содержит значение порога, precision, recall и F1.",
      "Некорректные названия метрик, несовпадающая длина массивов и пустые входные данные обрабатываются с понятными сообщениями об ошибках.",
      "Тесты включают как минимум один искусственный пример с несбалансированными классами.",
      "Тестовая выборка не используется для подбора порога."
    ],
    tests: [
      "test_modeling.py::test_temporal_split_is_ordered",
      "test_modeling.py::test_threshold_search_returns_valid_threshold",
      "test_modeling.py::test_ctr_model_beats_random_ranker"
    ],
    dataset: "impressions",
    card: "docs/task_cards/ML-03-threshold-optimization.md"
  },
  {
    id: "TRI-014",
    issue: 14,
    agent: "ml_engineer",
    title: "ML-04 — Обнаружить сдвиг признаков между эталонными и текущими данными",
    about: "Качество модели может ухудшаться при изменении распределений входных данных. Команде нужен простой и объяснимый отчёт мониторинга для числовых и категориальных признаков.",
    inputs: "",
    result: "",
    resultFile: "src/mts_ml/monitoring.py",
    testCommand: "pytest tests/test_monitoring.py",
    plan: [
      "Реализовать Population Stability Index (PSI, индекс стабильности распределения) и формирование отчёта о сдвиге:",
      "числовые признаки разбиваются на интервалы по квантилям эталонной выборки;",
      "для категориальных признаков используется объединение категорий эталонной и текущей выборок;",
      "для интервалов с нулевой частотой применяется небольшое значение epsilon, чтобы избежать ошибок в расчёте;",
      "настраиваемый порог определяет, считать ли сдвиг обнаруженным."
    ],
    acceptance: [
      "Для схожих распределений тест с фиксированным начальным значением генератора показывает низкий PSI.",
      "Признак с намеренно изменённым распределением отмечается при пороге 0,20.",
      "Пустые входные данные отклоняются с понятным сообщением об ошибке.",
      "Новая категория в текущих данных сохраняется и участвует в сравнении.",
      "В результате приведены значения PSI для каждого признака и список признаков, для которых обнаружен сдвиг."
    ],
    tests: [
      "test_monitoring.py::test_psi_is_low_for_similar_distributions",
      "test_monitoring.py::test_drift_detection_flags_shifted_feature",
      "test_monitoring.py::test_subgroup_report_marks_small_groups",
      "test_monitoring.py::test_psi_rejects_empty_data",
      "test_monitoring.py::test_psi_handles_new_categorical_level",
      "test_monitoring.py::test_subgroup_report_keeps_auc_undefined_for_single_class_group"
    ],
    dataset: "impressions",
    card: "docs/task_cards/ML-04-drift-monitoring.md"
  },
  {
    id: "TRI-015",
    issue: 15,
    agent: "ml_engineer",
    title: "ML-05 — Проверить качество модели по пользовательским сегментам",
    about: "Общие метрики могут скрывать слабые результаты на небольшой группе пользователей. Команде нужен диагностический отчёт в разрезе типа устройства или региона. Такая проверка помогает заметить возможные различия, но не является юридическим заключением или сертификацией справедливости модели.",
    inputs: "",
    result: "",
    resultFile: "src/mts_ml/monitoring.py",
    testCommand: "pytest tests/test_monitoring.py",
    plan: [
      "Для каждой группы рассчитать размер выборки, долю положительного класса, долю положительных прогнозов, долю верно найденных положительных случаев (TPR), долю ложноположительных результатов (FPR) и ROC-AUC, если метрику можно рассчитать. Группы, размер которых ниже настраиваемого минимума, нужно помечать как недостаточные по объёму выборки, а не молча исключать. Для подходящих групп показать разницу TPR и FPR."
    ],
    acceptance: [
      "В выходном отчёте присутствует каждая обнаруженная группа.",
      "Малые группы получают статус insufficient_sample и не участвуют в расчёте межгрупповых разниц.",
      "Неопределённые значения TPR/FPR/ROC-AUC представлены как null, а не подменены нулём.",
      "Разница TPR/FPR рассчитывается только тогда, когда как минимум у двух подходящих групп определена соответствующая метрика.",
      "Тесты охватывают малую группу и группу, в которой присутствует только один класс целевой переменной.",
      "В отчёте явно указано, что метрики по группам носят диагностический характер и получены на синтетических данных."
    ],
    tests: [
      "test_monitoring.py::test_psi_is_low_for_similar_distributions",
      "test_monitoring.py::test_drift_detection_flags_shifted_feature",
      "test_monitoring.py::test_subgroup_report_marks_small_groups",
      "test_monitoring.py::test_psi_rejects_empty_data",
      "test_monitoring.py::test_psi_handles_new_categorical_level",
      "test_monitoring.py::test_subgroup_report_keeps_auc_undefined_for_single_class_group"
    ],
    dataset: "impressions",
    card: "docs/task_cards/ML-05-segment-validation.md"
  },
];

const BY_ID = new Map(CONTROL_TASKS.map((t) => [t.id, t]));

export function controlTask(id: string | undefined): ControlTask | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/** Описание задачи для карточки: поля Issue / карточки как есть. */
export function controlDescription(t: ControlTask): string {
  const source = t.card ? `${t.card} · Issue #${t.issue}` : `GitHub Issue #${t.issue}`;
  return [
    t.about,
    '',
    t.inputs ? `Входные данные: ${t.inputs}` : null,
    t.target ? `Целевая переменная: ${t.target}` : null,
    t.result ? `Результат: ${t.result}` : null,
    `Проверка: ${t.testCommand}`,
    '',
    `Источник: ${source}`,
  ]
    .filter((l): l is string => l !== null)
    .join('\n');
}
