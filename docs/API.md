# API

Фронтенд работает через абстрактные `TaskApi`, `AgentApi`, `KnowledgeApi` (`src/app/core/api/`).
Реализация выбирается по `config.json` рядом с `index.html`:

```json
{ "api": "http", "apiUrl": "/api/v1" }
```

`local` — данные и агенты в браузере, `http` — `Http*Api` (`src/app/core/api/http/`).
В Docker файл пишется из переменных `TRINITY_API` и `TRINITY_API_URL`.

Формат — JSON, даты — ISO 8601. Модели — `src/app/core/models/`.
Каждый запрос несёт заголовки `X-Trinity-Author-Id` и `X-Trinity-Author-Name` (имя в `encodeURIComponent`).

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

## Live-обновления

SSE `GET /tasks/stream`, в `data` — JSON одного из событий:

```
{ "type": "task.updated",  "task": Task }
{ "type": "task.deleted",  "taskId": "TRI-…" }
{ "type": "step.started",  "taskId": "TRI-…", "step": AgentStep }
{ "type": "step.finished", "taskId": "TRI-…", "step": AgentStep }
{ "type": "test.result",   "taskId": "TRI-…", "test": TestResult }
{ "type": "task.status",   "taskId": "TRI-…", "status": TaskStatus }
```

## Данные LLM-агента

Необязательные поля, которые фронтенд показывает в карточке задачи:

- `Task.run` — `{ model, promptTokens?, completionTokens?, fixAttempts?, logUrl? }`;
- `AgentStep.log` — сырой вывод шага (ответ LLM, команда, лог тестов);
- `TestResult.output` — вывод упавшего теста;
- `Report.metrics[].baseline` — базовая метрика ML-модели для сравнения.

## Агенты и метрики

| Метод | Путь | Ответ |
|---|---|---|
| GET | `/agents` | `AgentStatus[]` |
| GET | `/metrics` | `DashboardMetrics` |

Фронтенд опрашивает их раз в 10 секунд.

## База знаний

| Метод | Путь | Ответ |
|---|---|---|
| GET | `/knowledge` | `KnowledgeArticle[]` |
| GET | `/knowledge/:slug` | `KnowledgeArticle` |
