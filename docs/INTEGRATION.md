# Интеграция: фронтенд + бэкенд + агенты

## Схема

```
Браузер (Angular)
   │  REST /api/v1 + SSE /tasks/stream
   ▼
nginx (контейнер web) ── прокси /api/ ──▶ Backend API (ветка backend)
                                             │
                     ┌───────────────────────┼────────────────────────┐
                     ▼                       ▼                        ▼
             Агенты (ветка LLM)        GitHub Issues            База данных
             Orchestrator + 3 агента   задачи и статусы         задачи, шаги, метрики
                     │
                     ├── LLM (OpenAI-совместимый API, ключ в .env бэкенда)
                     ├── база знаний (ветка docs, knowledge_base/)
                     └── песочница с данными и тестами (ветка ML, Docker)
```

## Как проходит задача

1. Пользователь ставит задачу в чате → `POST /tasks`.
2. Бэкенд создаёт Issue и запускает агентов (`python run.py <задача>` из ветки `LLM`).
3. Orchestrator выбирает агента по метке (`quality` / `de` / `ml`) или через LLM по тексту.
4. Агент пишет шаги в `logs/<задача>.jsonl` — **уже в формате фронтенда** (`AgentStep`).
5. Бэкенд читает лог и отправляет события в SSE → сайт показывает шаги в реальном времени.
6. Агент сдаёт работу → статус `review` → человек жмёт «Принять» или «Вернуть на доработку».

## Что уже совпадает

| Сущность | Агенты (LLM) | Фронтенд |
|---|---|---|
| Агенты | `orchestrator`, `analyst`, `data_engineer`, `ml_engineer` | `AgentId` — те же значения |
| Шаги | `route, read_task, read_kb, plan, code, test, commit, report, ready` | `StepKind` — те же значения |
| Шаг | `{id, kind, agent, title, detail, state, startedAt, finishedAt, log}` | `AgentStep` — тот же формат |
| Статусы | `in_progress`, `review` | `TaskStatus`: `new, in_progress, review, accepted, rework` |

Бэкенду остаётся связать их: хранить задачи, транслировать лог в SSE, принимать решения человека.

## Подключение

1. Бэкенд реализует API ниже.
2. В `docker-compose.yml` раскомментировать сервис `backend`.
3. В `.env`:

```
TRINITY_API=http
API_UPSTREAM=http://backend:8000
```

4. `docker compose up --build`. Фронтенд пересобирать не нужно — меняются только переменные.

Для локальной разработки: `public/config.json` → `{ "api": "http", "apiUrl": "http://localhost:8000/api/v1" }`.

## Контракт API

JSON, даты — ISO 8601. Модели — `src/app/core/models/`.
Заголовки каждого запроса: `X-Trinity-Author-Id`, `X-Trinity-Author-Name` (в `encodeURIComponent`).

### Задачи

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/tasks` | — | `Task[]` |
| GET | `/tasks/:id` | — | `Task` |
| POST | `/tasks` | `{ title, description?, requestedAgent }` | `Task` |
| POST | `/tasks/:id/run` | — | `Task` |
| POST | `/tasks/:id/accept` | `{ comment? }` | `Task` |
| POST | `/tasks/:id/rework` | `{ comment }` | `Task` |
| POST | `/tasks/:id/comments` | `{ text }` | `Task` |

### Live-обновления

SSE `GET /tasks/stream`, в `data` — JSON одного события:

```
{ "type": "task.updated",  "task": Task }
{ "type": "task.deleted",  "taskId": "TRI-…" }
{ "type": "step.started",  "taskId": "TRI-…", "step": AgentStep }
{ "type": "step.finished", "taskId": "TRI-…", "step": AgentStep }
{ "type": "test.result",   "taskId": "TRI-…", "test": TestResult }
{ "type": "task.status",   "taskId": "TRI-…", "status": TaskStatus }
```

Строка лога агента со `state: "running"` → `step.started`, с `done` / `error` → `step.finished`.

### Данные LLM

Необязательные поля, которые сайт показывает в карточке задачи:

- `Task.run` — `{ model, promptTokens?, completionTokens?, fixAttempts?, logUrl? }`;
- `AgentStep.log` — сырой вывод шага;
- `TestResult.output` — вывод упавшего теста;
- `Report.metrics[].baseline` — базовая метрика ML-модели.

### Агенты, метрики, база знаний

| Метод | Путь | Ответ |
|---|---|---|
| GET | `/agents` | `AgentStatus[]` (опрос раз в 10 с) |
| GET | `/metrics` | `DashboardMetrics` (опрос раз в 10 с) |
| GET | `/knowledge` | `KnowledgeArticle[]` |
| GET | `/knowledge/:slug` | `KnowledgeArticle` |

## Безопасность

- Ключи LLM и токены GitHub — только в `.env` бэкенда, не в браузере и не в образе фронтенда.
- Браузер ходит только на свой домен (`/api/` через nginx) — без CORS и открытых адресов бэкенда.
- Изменения кода агентом — в отдельной ветке `agent/<задача>`, в `main` только после приёмки человеком.
