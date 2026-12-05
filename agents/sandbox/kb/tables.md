# Таблица impressions (показы рекламы)

Файл: `data/impressions.csv`. Одна строка — показы рекламы пользователю за день.

| Колонка | Тип | Описание |
|---|---|---|
| impression_id | int | Идентификатор записи |
| user_id | str | Идентификатор пользователя |
| date | date (YYYY-MM-DD) | Дата |
| impressions | int | Число показов, > 0 |
| clicks | int | Число кликов, 0 ≤ clicks ≤ impressions |
| age | int | Возраст пользователя, 18–100, может отсутствовать |
| device | str | mobile / desktop / tablet |

CTR = clicks / impressions.
