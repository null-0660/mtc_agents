# Обновление ML-ветки: инструкция и отчёт
18 декабря 2026 г. • Проект mtc_agents

## 1. Что входит в обновление

Исходники взяты из присланных архивов ML и LLM. Изменения внесены только в копию ML.
Ветка LLM использовалась для проверки интеграции; её файлы не входят в обновление.
На GitHub не отправлено ничего. Реализации для DA и DE, использованные для локальной
проверки тестов, не включены, поскольку эти задачи должны решать ИИ-агенты.

### Поручение 1: автотесты для задач #1–#10

Все десять файлов существовали в исходном архиве; они сохранены и проверены.
В тестах #1–#5 на чистых данных теперь требуется отсутствие нарушений, а не просто
неотрицательные значения. Тесты #1–#4 сверяют точное число ошибок по каждому правилу
на повреждённой копии. Для #5 дополнительно проверен точный результат на контролируемых
таблицах: в каждой таблице одна невалидная строка, даже если у неё несколько дефектов.
На полном наборе dq_demo #5 проверяет наличие невалидных строк во всех таблицах,
согласованность доли с числом валидных строк и правильность статуса. Числа из
expected.json относятся к отдельным нарушениям, а не уникальным строкам; их нельзя
складывать, чтобы получить итог valid_rows.

| Issue | Проверяемый файл | Функция, которую создаёт агент | Проверок на временной реализации |
|---|---|---|---:|
| #1 | tests/test_dq_users.py | analytics/dq_users.py: check_users | 7 |
| #2 | tests/test_dq_ads.py | analytics/dq_ads.py: check_ads | 6 |
| #3 | tests/test_dq_rtb.py | analytics/dq_rtb.py: check_rtb_and_impressions | 7 |
| #4 | tests/test_dq_integrity.py | analytics/dq_integrity.py: check_referential_integrity | 5 |
| #5 | tests/test_dq_summary.py | analytics/dq_summary.py: run_dq_summary | 5 |
| #6 | tests/test_de_ingest.py | de/ingest_source.py: ingest_new_source | 7 |
| #7 | tests/test_de_mart_ad.py | de/mart_ad_performance.py: build_mart_ad_performance | 5 |
| #8 | tests/test_de_mart_users.py | de/mart_user_features.py: build_mart_user_features | 5 |
| #9 | tests/test_de_stream.py | de/stream_loader.py: load_json_batches | 4 |
| #10 | tests/test_de_idempotent.py | de/idempotent_load.py: upsert_records | 6 |

Всего 57 проверок. #6 дополнительно проверяет Parquet на входе и на выходе,
а на demo-выгрузке сверяет содержимое, не только число строк. #8 проверяет сохранение
профиля пользователя, #9 — ID и порядок загруженных событий, #10 — равенство
содержимого после повторной загрузки, а не только длины/суммы.

Обязательные данные больше не могут быть молча пропущены при их отсутствии:
в conftest.py и тестах #6/#9 используется pytest.fail вместо pytest.skip.
Фикстуры данных теперь создаются для каждого теста, чтобы изменения входного
DataFrame в одной проверке не влияли на следующую. PyArrow добавлен в зависимости.
В исходной ветке ML нет пакетов analytics и de; их тесты намеренно не собираются
при обычном локальном запуске. Они копируются и запускаются в рабочей папке агента
по списку из карточки задачи.

### Поручение 2: данные с аномалиями

- data/demo/users.csv, ads.csv, rtb_requests.csv, impressions.csv — чистые исходники.
- data/dq_demo/ — отдельная повреждённая копия.
- scripts/make_task_data.py использует inject_anomalies и фиксированный seed,
  добавляет контролируемые дефекты.
- data/dq_demo/expected.json — эталон числа нарушений по правилам #1–#4.
- Добавлен tests/test_task_data.py: сверяет сохранённые CSV с повторной генерацией,
  проверяет отсутствие изменения чистых таблиц, считает ожидаемые нарушения и
  проверяет подготовленные файлы DE.

Ожидаемые числа теперь вычисляются по перечитанным CSV, чтобы учесть преобразование
пустых строк в NaN. Повторная генерация сохранила исходные данные и все входные
файлы байт-в-байт; эталонные цифры не изменились.

Примеры точных значений (полный перечень находится в expected.json):

| Правило | Число |
|---|---:|
| users: пропуски user_id / region / device_type | 3 / 5 / 2 |
| users: повторы user_id / неправильный возраст | 4 / 3 |
| ads: повторы ad_id / некорректная ставка | 1 / 3 |
| ads: неправильный порядок дат / is_active / формат | 2 / 1 / 2 |
| rtb: повтор request_id / плохие даты | 2 / 2 |
| rtb: противоречия filled / unfilled | 4 / 2 |
| rtb: отрицательная цена / выбросы IQR | 1 / 2 |
| impressions: некорректные флаги / конверсии без клика | 1 / 3 |
| integrity: RTB user_id / impression user_id | 21 / 19 |
| integrity: winner_ad_id / impression ad_id / impression request_id | 3 / 1 / 2 |

Обнаруженная ошибка: validate_dataset падал с InvalidIndexError на повреждённой
таблице RTB из-за дублирующихся request_id. Исправлен src/mts_ml/validation.py:
дубликат регистрируется как нарушение первичного ключа; для проверки наличия
заполненного запроса используется множество ID, а сравнение пользователя и победителя
делается только по однозначным (уникальным) ключам. Добавлен регрессионный тест
в tests/test_validation.py. Это дополнительное изменение необходимо, чтобы
валидатор возвращал отчёт вместо исключения на специально испорченных данных.
Число error_count валидатора — количество нарушенных правил, не количество строк.

### Поручение 3: входные данные DE

- #6: data/demo/new_source.csv — 40 строк, 5 без impression_id, 35 должны загрузиться.
  Заголовки специально содержат пробелы и разный регистр.
- #9: data/demo/batches/batch_01.json, batch_02.json, batch_03.json —
  JSON Lines (одно RTB-событие на строку), 30 записей, 26 валидных и 4 битых.
  Дефекты: синтаксическая ошибка JSON, отсутствующий user_id, пустая дата,
  массив вместо объекта. Битые записи намеренные, не исправлять.

### Поручение 4: усиление ML-03

Менялся tests/test_modeling.py, а существующая рабочая реализация в
src/mts_ml/metrics.py сохранена. Оригинальный тест с 5% положительных примеров
допускал стандартный порог 0.5. Теперь проверяются две выборки с разными
оптимальными порогами, ниже и выше 0.5. По возвращённому порогу независимо
пересчитываются F1, precision и recall. Для precision при recall >= 0.5
проверяются две несбалансированные выборки с перекрывающимися вероятностями
и независимый максимум по допустимым порогам. Проверка валидационной выборки теперь
сравнивает не только её длину, но и переданные метки с соответствующей выборкой.

Контроль неправильных решений (временные копии):
- фиксированный threshold=0.5: 4 из 4 целевых проверок упали;
- игнорирование режима precision, использование только F1: 2 проверки упали,
  2 F1-проверки прошли.
Следовательно, ранее возможные обходы теперь выявляются.
В локальной карточке ML-03 зафиксировано уточнение тимлида про обязательный
режим precision_at_recall_0_5. Саму GitHub Issue не редактировали.

### Поручение 5: ML_STUBS

Сверена реальная переменная ML_STUBS в agents/team.py из архива LLM.

| Задача | Путь | Функции, которые заменяются заглушками |
|---|---|---|
| ML-01 (#11) | src/mts_ml/modeling.py | make_model_pipeline, temporal_indices, run_experiment |
| ML-02 (#12) | src/mts_ml/features.py | make_feature_frame, feature_columns |
| ML-03 (#13) | src/mts_ml/metrics.py | find_best_threshold |
| ML-04 (#14) | src/mts_ml/monitoring.py | calculate_psi, detect_drift |
| ML-05 (#15) | src/mts_ml/monitoring.py | subgroup_metrics |

Все 9 функций совпадают. В тестовой рабочей папке каждой ML-задачи их тела
заменены на raise NotImplementedError; тесты без реализации падают.
make_feature_frame используется как готовая зависимость в ML-01 и реализуется
агентом в ML-02 — существующее распределение сохранено.
Таблица обновлена в docs/task_functions.md.

## 2. Итоги проверок

Среда: Python 3.12.16, pandas 2.2.3, numpy 2.3.5, scikit-learn 1.8.0,
pytest 9.2.0, pyarrow 26.0.1. Предупреждения библиотек pytest/anyio/pandas
не являются провалами тестов.

| Проверка | Результат |
|---|---|
| Локальные тесты эталонного ML-проекта и данных | 36 пройдено, 0 упало |
| #1–#10 на временных контрольных реализациях, отдельно от архива | 57 пройдено |
| Подготовка рабочих папок через team.prepare_workspace для 15 задач | 15 из 15 имеют нужные тесты и данные |
| Проверка пустых папок задач (без кода агента) | все 15 корректно отклонены |
| ML-03: имитация неправильных реализаций | обе ошибки выявлены |
| Реальное автономное выполнение 15 задач через LLM API | не запускалось |

Подготовка рабочих папок проводилась офлайн по списку задач из
verify_board.py --snapshot в предоставленной версии LLM, без обращения к живой доске.
У всех 15 задач выполнена проверка наличия целевых тестов и данных. Для #1–#10
без решения ожидаемо не импортируются analytics/de, для ML-01..05 ожидаемо
возникает NotImplementedError. Затем #1–#10 проверены на временных самостоятельных
реализациях соответствующих контрактов. Это проверка самих тестов, не
приёмка качества ИИ-агентов и не подтверждение критерия 80%.

Оставшиеся командные действия: подтянуть обновление ветки ML в LLM-проект
через sync_team.py, сверить карточки с живой доской, запустить всех агентов,
зафиксировать результаты контрольных задач и сравнить время/качество с человеком.
В LLM-архиве tools.commit всё ещё заглушка; это отдельный вопрос для ответственного
за интеграцию. Внешние ветки не менялись.

## 3. Как запустить на MacBook

Открой терминал в корне распакованного проекта (там, где requirements.txt).
Команды по очереди:

    python3 -m venv .venv
    source .venv/bin/activate
    python -m pip install -r requirements.txt
    PYTHONPATH=src python -m pytest -o addopts="" -v

Ожидается 36 passed. Отдельно проверить ML-03:

    PYTHONPATH=src python -m pytest -v tests/test_modeling.py

Ожидается 12 passed. Отдельно проверить входные файлы и валидатор:

    PYTHONPATH=src python -m pytest -v tests/test_task_data.py tests/test_validation.py

Ожидается 12 passed. Если нужно заново создать файлы (необязательно, файлы уже готовы):

    python scripts/make_task_data.py
    PYTHONPATH=src python -m pytest -v tests/test_task_data.py

Ожидается 4 passed. Не удаляй data/demo/ и data/dq_demo/.
В PyCharm можно выбрать .venv/bin/python в Python Interpreter и выполнять эти же
команды во вкладке Terminal.

## 4. Как безопасно отправить изменения в свою ветку ML

Не открывай распакованный архив как новый git-репозиторий и не копируй папку
.git. Ветка уже существует. Распакуй ZIP в отдельную папку, например
~/Downloads/mtc_agents-ML-updated. Проверь, что внутри неё есть tests/, docs/,
src/, requirements.txt. Если Finder создал папку с другим именем, измени SRC ниже.

В PyCharm открой настоящий связанный с GitHub проект, в Terminal:

    git status
    git remote -v
    git fetch origin
    git switch ML
    git pull --ff-only origin ML

Если git status показывает несохранённые изменения, сначала сохрани их
(например, своим отдельным коммитом) или обсуди с тимлидом. Не делай reset --hard.
Если ML отсутствует локально, вместо git switch ML:

    git switch -c ML --track origin/ML

Команда git pull --ff-only специально не создаёт неявный merge. Если она сообщает
о расхождении историй, остановись и согласуй с тимлидом. Если ветка на GitHub
уже содержит новые правки в перечисленных файлах, сравни их с распакованной версией;
не перезаписывай чужие изменения. Убедись, что git branch --show-current показывает ML.

Копируй только изменённые файлы из архива (остальные, в том числе CSV, не изменились):

    SRC="$HOME/Downloads/mtc_agents-ML-updated"
    for f in README_ML.md requirements.txt pyproject.toml \
      docs/ML_UPDATE_GUIDE.md docs/task_functions.md docs/task_cards/ML-03-threshold-optimization.md \
      scripts/make_task_data.py src/mts_ml/validation.py \
      tests/conftest.py tests/test_modeling.py tests/test_validation.py tests/test_task_data.py \
      tests/test_dq_users.py tests/test_dq_ads.py tests/test_dq_rtb.py tests/test_dq_integrity.py tests/test_dq_summary.py \
      tests/test_de_ingest.py tests/test_de_stream.py tests/test_de_mart_users.py tests/test_de_idempotent.py; do
        cp "$SRC/$f" "$f" || break
    done

Если папка отличается, поменяй SRC на фактический путь. Если cp сообщает, что файл
не найден, не продолжай до проверки путей. Можно вместо команд скопировать те же
файлы через Finder с заменой в соответствующих каталогах.

Проверь результат:

    git status
    git diff --stat
    git diff
    python -m pip install -r requirements.txt
    PYTHONPATH=src python -m pytest -o addopts="" -v

Убедись, что изменились только перечисленные файлы. Если всё правильно, добавь
изменения (по путям, не весь проект):

    git add README_ML.md requirements.txt pyproject.toml \
      docs/ML_UPDATE_GUIDE.md docs/task_functions.md docs/task_cards/ML-03-threshold-optimization.md \
      scripts/make_task_data.py src/mts_ml/validation.py \
      tests/conftest.py tests/test_modeling.py tests/test_validation.py tests/test_task_data.py \
      tests/test_dq_users.py tests/test_dq_ads.py tests/test_dq_rtb.py tests/test_dq_integrity.py tests/test_dq_summary.py \
      tests/test_de_ingest.py tests/test_de_stream.py tests/test_de_mart_users.py tests/test_de_idempotent.py
    git diff --cached --stat
    git commit -m "Strengthen ML and DA/DE acceptance tests and validate task data"
    git push origin ML

Не используй --force и не пушь в main или LLM. После push открой ML на GitHub,
проверь последний коммит и отправь его ссылку тимлиду.

## 5. Сообщение тимлиду (можно скопировать после push)

Обновила ветку ML по пяти пунктам. Автотесты на #1–#10 есть; проверены на
57 тестах с временными контрольными реализациями, которые не включены в репозиторий.
Подтверждена воспроизводимость dq_demo и expected.json, входных файлов для #6
(40 → 35 записей) и #9 (30 → 26). Усилила ML-03: фиксированный порог и игнорирование
режима precision не проходят проверки. ML_STUBS в team.py совпадает со всеми 9
функциями из task_functions.md. Локально 36 тестов ML/данных проходят, подготовка
пустых рабочих папок всех 15 задач проверена — без решения тесты не проходят.
Нужно синхронизировать ML-ветку в LLM и прогнать реальных агентов, чтобы измерить
процент автономно выполненных задач. 
