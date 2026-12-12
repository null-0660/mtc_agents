# Какие функции решает агент в каждой ML-задаче

Агент получает ML-проект, в котором функции своей задачи заменены заготовками (`raise NotImplementedError`).
Список задан в ветке `LLM`, `agents/team.py`, переменная `ML_STUBS`. Сверено с карточками `docs/task_cards/`.

| Задача | Файл | Функции-заготовки | Тесты | Что из карточки покрывают |
|---|---|---|---|---|
| ML-01 — базовая CTR-модель | `src/mts_ml/modeling.py` | `make_model_pipeline`, `temporal_indices`, `run_experiment` | `test_features.py`, `test_modeling.py` | конвейер, хронологическое разбиение 70/15/15, порог на валидации, сравнение с наивным классификатором, сохранение модели и метрик |
| ML-02 — признаки без утечки | `src/mts_ml/features.py` | `make_feature_frame`, `feature_columns` | `test_features.py`, `test_modeling.py` | соединение таблиц, 4 производных признака, отсутствие утечки, сравнение базового и расширенного набора |
| ML-03 — порог классификации | `src/mts_ml/metrics.py` | `find_best_threshold` | `test_modeling.py` | порог по F1 и режим «precision при recall ≥ 0.5», несбалансированные классы, ошибки входа, порог только на валидации |
| ML-04 — мониторинг сдвига | `src/mts_ml/monitoring.py` | `calculate_psi`, `detect_drift` | `test_monitoring.py` | PSI по квантилям эталона, категории, epsilon, настраиваемый порог |
| ML-05 — проверка по сегментам | `src/mts_ml/monitoring.py` | `subgroup_metrics` | `test_monitoring.py` | размер, доля класса, TPR/FPR, ROC-AUC, пометка малых групп |

Замечание: пункт 1 карточки ML-01 («соединить показы со справочниками») реализован в `make_feature_frame`,
которая в ML-01 остаётся готовой (её пишет агент в ML-02). Поэтому ML-01 проверяет модель, разбиение и порог,
а соединение таблиц — ML-02.
