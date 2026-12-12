# TRINITY API

База: `/api/v1`. JSON, даты — ISO 8601, поля — camelCase (как модели фронтенда `src/app/core/models/`).
Авторизация — httpOnly-cookie `trinity_session` (JWT, 7 дней). Без cookie все эндпоинты, кроме `/auth/*` и `/health`, отвечают `401`.
Ошибки: `{ "detail": "текст на русском" }`.

## Авторизация

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| POST | `/auth/register` | `{ name, email, password }` (пароль ≥ 8) | `User` + cookie |
| POST | `/auth/login` | `{ email, password }` | `User` + cookie |
| POST | `/auth/logout` | — | `204`, cookie стёрта |
| GET | `/auth/me` | — | `User` или `401` |

`User = { id, name, email, plan: "free" | "own_key", createdAt }`

## Настройки

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/settings` | — | `Settings` |
| PUT | `/settings/llm` | `{ mode: "server" \| "own", baseUrl?, model?, apiKey? }` | `Settings` |
| POST | `/settings/llm/test` | — | `{ ok, model, message }` |
| PUT | `/settings/github` | `{ token?, repo? }` | `Settings` (токен проверяется через GitHub `/user`, репозиторий — на доступ) |
| DELETE | `/settings/github` | — | `Settings` |

```
Settings = {
  llm:    { mode: "server" | "own", baseUrl: string | null, model: string, hasKey: boolean,
            localModels: boolean,          // TRINITY запущен у пользователя — можно LM Studio / Ollama
            serverLocal: string | null },  // «Ключ TRINITY» работает на модели этого компьютера: "LM Studio" | "Ollama"
  github: { connected: boolean, login: string | null, repo: string | null },
  plan:   { name: "free" | "own_key", runsUsedToday: number, runsLimit: number | null }
}
```

- `token` обязателен только при первом подключении (иначе `400`). Если GitHub уже подключён, `{ repo }` без токена
  меняет выбранный репозиторий; доступ проверяется сохранённым токеном.
- Ключи и токены хранятся зашифрованными (Fernet), в ответах не возвращаются никогда.
- Тариф `free` — запуски агентов на ключе сервера, лимит `FREE_RUNS_PER_DAY` в сутки.
  `own_key` — пользователь подключил свой OpenAI-совместимый ключ, лимита нет.

## GitHub

| Метод | Путь | Ответ |
|---|---|---|
| GET | `/github/repos` | `{ fullName, private, defaultBranch }[]` — репозитории подключённого аккаунта |
| GET | `/github/issues?repo=owner/name` | `{ number, title, labels, url, state }[]` (по умолчанию — репозиторий из настроек, иначе командный) |
| POST | `/tasks/import` | `{ repo?, number }` → `Task` из Issue |

## Задачи, live-обновления, агенты, база знаний

Как в контракте фронтенда (`docs/INTEGRATION.md` ветки `frontend`):

- `GET /tasks`, `GET /tasks/:id`, `POST /tasks`, `POST /tasks/:id/run`, `POST /tasks/:id/accept`,
  `POST /tasks/:id/rework`, `POST /tasks/:id/comments` — только задачи текущего пользователя;
- SSE `GET /tasks/stream` — события `task.updated | task.deleted | step.started | step.finished | test.result | task.status`;
- `GET /agents`, `GET /metrics`, `GET /knowledge`, `GET /knowledge/:slug`.

Уточнения бэкенда:

- `KnowledgeArticle.body` — исходный markdown статьи (строка) из ветки `docs`, `knowledge_base/*.md`;
  `slug` — имя файла без номера (`03_quality_rules.md` → `quality-rules`), `title` — первый заголовок.
- `Task.source` — `{ repo, number, url } | null`: Issue, из которого создана задача.
- `Report.markdown` — полный текст отчёта агента; `summary`, `findings`, `metrics`, `artifacts` извлекаются из него.
- `POST /tasks` не запускает агента: запуск — `POST /tasks/:id/run`. `POST /tasks/:id/rework` перезапускает агента
  сам (попытка `attempt + 1`, комментарий проверяющего передаётся агенту), если позволяет лимит.
- `POST /tasks/:id/run`: `409` — агент уже работает или задача принята; `429` — исчерпан дневной лимит тарифа `free`;
  `503` — на сервере не задан ключ LLM.

| Метод | Путь | Ответ |
|---|---|---|
| GET | `/tasks/:id/log` | строки `logs/<задача>.jsonl` последнего запуска (`Task.run.logUrl`) |
| GET | `/tasks/:id/archive` | zip с файлами, изменёнными агентом, если код не отправлен в GitHub (`Task.commit.url`) |

Статусы и комментарии задачи, созданной из Issue, бэкенд записывает обратно в этот Issue
(метки `in_progress` / `review` / `rework`, закрытие при `accepted`, колонка Status проекта GitHub) — см. README.

При регистрации пользователю импортируются контрольные задачи — открытые Issues командного репозитория
с метками `quality`, `de`, `ml`.

## Сервис

| Метод | Путь | Ответ |
|---|---|---|
| GET | `/health` | `{ status: "ok", version }` |
