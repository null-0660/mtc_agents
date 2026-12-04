# API

Фронтенд работает через абстрактные `TaskApi`, `AgentApi`, `KnowledgeApi` (`src/app/core/api/`).
Для подключения бэкенда реализуйте их HTTP-версии и замените `provideLocalApis()` в `app.config.ts`.

База: `/api/v1`, формат — JSON, даты — ISO 8601. Модели — `src/app/core/models/`.

## Задачи

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/tasks` | — | `Task[]` |
| GET | `/tasks/:id` | — | `Task` |
| POST | `/tasks` | `{ title, description?, requestedAgent }` | `Task` |
| POST | `/tasks/:id/run` | — | `Task` |
| POST | `/tasks/:id/accept` | `{ comment? }` | `Task` |
| POST | `/tasks/:id/rework` | `{ comment }` | `Task` |
| POST | `/tasks/:id/comments` | `{ text }` | `Task` |

Обновления задачи — SSE `GET /tasks/:id/stream`, событие `{ "type": "task.updated", "task": Task }`.

## Агенты и метрики

| Метод | Путь | Ответ |
|---|---|---|
| GET | `/agents` | `AgentStatus[]` |
| GET | `/metrics` | `DashboardMetrics` |

## База знаний

| Метод | Путь | Ответ |
|---|---|---|
| GET | `/knowledge` | `KnowledgeArticle[]` |
| GET | `/knowledge/:slug` | `KnowledgeArticle` |
