# TRINITY — бэкенд

API рабочего места ML-команды: пользователь ставит задачу, Orchestrator передаёт её одному из агентов
(Data Analyst, Data Engineer, ML Engineer), агент планирует, пишет код, гоняет тесты и сдаёт отчёт,
человек принимает работу или возвращает на доработку.

Бэкенд хранит пользователей и задачи, запускает агентов из ветки `LLM`, транслирует их шаги на сайт
через SSE и считает метрики. Контракт — [docs/API.md](docs/API.md).

## Стек

Python 3.12, FastAPI, SQLAlchemy 2 (SQLite по умолчанию, PostgreSQL через `DATABASE_URL`),
pydantic-settings, bcrypt, PyJWT, Fernet (`cryptography`), httpx, pytest.

## Как устроено

```
app/
  main.py, config.py, db.py, models.py, schemas.py, security.py, deps.py
  routers/          auth, settings, github, tasks, stream (SSE), agents (+ metrics), knowledge, health
  services/
    runner.py       очередь запусков: процесс агента, чтение лога шагов, итог задачи
    runtime.py      кэш агентов (ветка LLM), базы знаний (docs) и ML-проекта (ML), папка запуска
    events.py       шина событий для SSE
    github.py       GitHub API: токен, репозитории, Issues, загрузка веток
    tasks.py, metrics.py, knowledge.py, quota.py
  agent_overlay/
    tools.py        инструменты агентов в реализации бэкенда (контракт ветки LLM)
tests/              pytest; агент заменён скриптом tests/fake_agents/run.py — тесты не требуют LLM и сети
```

Запуск агента (`POST /tasks/:id/run`):

1. Проверяется лимит тарифа, задача переходит в `in_progress`, запуск ставится в очередь
   (`MAX_CONCURRENT_RUNS` рабочих потоков).
2. Собирается папка запуска `DATA_DIR/runs/<пользователь>/<задача>-<попытка>/`: копия агентов из ветки `LLM`,
   поверх неё — `app/agent_overlay/tools.py`, материалы команды (база знаний и ML-проект).
3. Запускается `python run.py TRI-…` тем же интерпретатором, что и бэкенд. Ключ LLM — пользователя (тариф `own_key`)
   или сервера (тариф `free`), токен GitHub — пользователя, если он подключён.
4. Строки `logs/<задача>.jsonl` (формат `AgentStep` сайта) сохраняются в задаче и уходят в SSE:
   `running` → `step.started`, `done`/`error` → `step.finished`; результаты тестов — `test.result`.
5. По завершении задача получает статус `review`, отчёт, тесты, коммит и данные запуска (`Task.run`).
   Если агент упал или превысил `RUN_TIMEOUT_MIN`, добавляется шаг с ошибкой и комментарий «нужна помощь человека».

Код агента сохраняется в ветку `agent/<задача>` репозитория пользователя (GitHub Git Data API).
Если GitHub не подключён, изменённые файлы доступны архивом: `GET /tasks/:id/archive`.

При регистрации пользователю импортируются контрольные задачи — открытые Issues `TEAM_REPO` с метками
`quality`, `de`, `ml` (`TRI-001`…`TRI-015`). Если GitHub недоступен, регистрация проходит без них.

## Локальный запуск

### Весь TRINITY одной командой (Windows) — в том числе с моделью на своём компьютере

Для пользователей — установщик: на сайте Настройки → «Приложение для Windows» → «Скачать для Windows»
(`install.ps1` из `public/download` ветки `frontend`). Он ставит недостающие Python, Node.js и Git через winget,
скачивает эту ветку в `%USERPROFILE%\TRINITY` и создаёт ярлык «TRINITY» (окно приложения через Edge/Chrome `--app`).

Нужны Python 3.12+, Node.js 24+ и Git. Двойной щелчок по `TRINITY.cmd` в корне ветки `backend` или:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-local.ps1
```

Скрипт ставит зависимости, собирает сайт из ветки `frontend`, скачивает агентов и материалы команды
и открывает `http://localhost:8000` — сайт и API по одному адресу. Повторный запуск без пересборки сайта:
`... start-local.ps1 -SkipFrontend`.

Модель на своём компьютере: запустите LM Studio (Developer → Start Server) или Ollama. Если ключ сервера
(`LLM_API_KEY`) не задан, TRINITY находит модель сам (`127.0.0.1:1234`, затем `127.0.0.1:11434`) и тариф
«Ключ TRINITY» работает на ней без настроек и без лимита запусков. Нужна модель с поддержкой инструментов (tools).
Локально разрешены адреса `localhost` и локальной сети, агенту даётся до 10 минут на ответ модели
и до часа на задачу. На онлайн-хостинге такие адреса запрещены: сервер не видит ваш компьютер.

### Только API (для разработки)

```bash
python -m venv .venv
.venv\Scripts\activate            # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env            # Linux/macOS: cp; впишите LLM_API_KEY и SECRET_KEY
uvicorn app.main:app --reload --port 8000
```

Проверка: `http://localhost:8000/api/v1/health`, документация OpenAPI — `http://localhost:8000/api/v1/docs`.

Тесты: `python -m pytest -q tests`.

Обновить кэш агентов, базы знаний и ML-проекта после изменений в ветках команды:
`python -m app.services.runtime --refresh`.

## Переменные окружения

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `SECRET_KEY` | создаётся в `DATA_DIR/secret.key` | подпись JWT и ключ шифрования секретов |
| `FERNET_KEY` | из `SECRET_KEY` | отдельный ключ Fernet для токенов и ключей пользователей |
| `DATABASE_URL` | `sqlite:///DATA_DIR/trinity.db` | например `postgresql+psycopg://user:pass@host/db` |
| `DATA_DIR` | `data` | база SQLite, кэш материалов команды, папки запусков |
| `COOKIE_SECURE` | `false` | `true` при работе по HTTPS |
| `CORS_ORIGINS` | `http://localhost:4200` | адреса фронтенда через запятую |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | — , — , `gpt-4o-mini` | LLM сервера (OpenAI-совместимый API) для тарифа `free` |
| `TEAM_REPO` | `null-0660/mtc_agents` | репозиторий с ветками `LLM`, `docs`, `ML` и контрольными задачами |
| `GITHUB_TOKEN` | — | токен сервера только на чтение: снимает лимит 60 запросов в час |
| `AGENTS_SRC` | — | локальная папка агентов вместо скачивания ветки `LLM` |
| `WEB_DIR` | — | папка собранного фронтенда: сайт раздаётся тем же сервером |
| `GITHUB_BOARD_TOKEN` | — | токен с правом Issues: write — статусы и комментарии пишутся в Issues команды |
| `GITHUB_PROJECT_OWNER`, `GITHUB_PROJECT_NUMBER` | — | доска GitHub Projects, где меняется колонка Status |
| `FREE_RUNS_PER_DAY` | `5` | запусков в сутки на ключе сервера |
| `ALLOW_PRIVATE_LLM_URLS` | `false` | разрешить свой LLM во внутренней сети (только локально) |
| `MAX_CONCURRENT_RUNS` | `1` | одновременных запусков агентов |
| `RUN_TIMEOUT_MIN` | `15` | предельное время запуска |
| `CODE_TIMEOUT_SEC` | `120` | предельное время одного скрипта агента |

## Подключение фронтенда

Локально: в ветке `frontend` в `public/config.json` указать

```json
{ "api": "http", "apiUrl": "http://localhost:8000/api/v1" }
```

и запустить `npm start` (адрес фронтенда должен быть в `CORS_ORIGINS`). Сессия — httpOnly-cookie
`trinity_session`, поэтому запросы фронтенда должны отправляться с `withCredentials`.

## Docker

```bash
cp .env.example .env              # впишите SECRET_KEY и LLM_API_KEY
docker compose up --build
```

Поднимаются `backend` и `web` — фронтенд, собранный из `https://github.com/null-0660/mtc_agents.git#frontend`
с `TRINITY_API=http` и `API_UPSTREAM=http://backend:8000`. Сайт — `http://localhost:8080`, запросы `/api/`
nginx проксирует на бэкенд (SSE работает: бэкенд отдаёт `X-Accel-Buffering: no`). Данные — в томе `trinity-data`.

## Доска задач на GitHub

Статусы и комментарии задачи записываются в Issue, из которого она создана (статусы — из `04_team_rules.md`
ветки `docs`):

| Статус | Что происходит в Issue |
|---|---|
| `in_progress` | метка `in_progress` — агент взял задачу |
| `review` | метка `review` — «Готово к проверке» |
| `rework` | метка `rework` и комментарий проверяющего |
| `accepted` | Issue закрывается (completed), метка статуса снимается |

Комментарии агента и человека дублируются в Issue с подписью автора. Если задан проект GitHub
(`GITHUB_PROJECT_OWNER`, `GITHUB_PROJECT_NUMBER`), меняется и колонка Status: Todo / In Progress /
In review (Готово к проверке) / Done / На доработку. Пишет токен пользователя, а если у него нет прав на
репозиторий — `GITHUB_BOARD_TOKEN`. Без токена задачи работают как обычно, только без записи на GitHub.

## Хостинг (сайт и API по одной ссылке)

`deploy/Dockerfile` собирает один образ: фронтенд из ветки `frontend` в режиме `http` и API.
Сайт и `/api/v1` отдаются с одного адреса, поэтому cookie сессии работает без CORS.

Render (бесплатный план):

1. Войти на render.com через GitHub и дать доступ к репозиторию `null-0660/mtc_agents`.
2. New → Blueprint → репозиторий, ветка `backend`. Render прочитает `render.yaml`:
   веб-сервис `trinity` (Docker) и база PostgreSQL `trinity-db`.
3. Вписать `LLM_API_KEY` (ключ сервера для тарифа free); `GITHUB_TOKEN` — по желанию. `SECRET_KEY` создаётся сам.
4. После сборки сайт доступен по адресу вида `https://trinity-xxxx.onrender.com`.

Агенты (ветка `LLM`), база знаний (`docs`), ML-проект (`ML`) и снимок задач команды попадают в образ при сборке
через `git clone`, поэтому сайт работает сразу и не упирается в лимит GitHub API. Чтобы подтянуть свежие ветки
команды, в Render: Manual Deploy → Clear build cache & deploy. `GITHUB_TOKEN` (только чтение) всё равно
рекомендуется: с ним задачи из Issues обновляются без лимита 60 запросов в час.

Ограничения бесплатного плана: сервис засыпает после 15 минут без запросов (первое открытие — до минуты),
бесплатная база Render живёт 30 дней. Любой другой хостинг с Docker подходит так же:
`docker build -f deploy/Dockerfile .`, переменные — как в таблице выше, `DATABASE_URL` — PostgreSQL.

## Безопасность

- Пароли — bcrypt; сессия — JWT в httpOnly-cookie (`SameSite=Lax`, `Secure` при `COOKIE_SECURE=true`).
- Ключи LLM и токены GitHub пользователей хранятся зашифрованными (Fernet) и не возвращаются в ответах API.
- Каждый пользователь видит только свои задачи, метрики и поток событий.
- Свой адрес LLM API принимается только публичный: localhost, частные сети и метаданные облака запрещены
  (для локального Ollama — `ALLOW_PRIVATE_LLM_URLS=true`, только на своём компьютере).
- Код, написанный агентом, запускается в рабочей папке задачи с ограничением времени и очищенным окружением:
  без ключа LLM, токена GitHub и секретов сервера. Пути файлов агента проверяются на выход за пределы рабочей папки.
- Это не изоляция уровня ОС: сгенерированный код выполняется с правами процесса бэкенда.
  Для эксплуатации запускайте бэкенд в Docker (отдельный пользователь, только том `/data`) и не храните `.env`
  внутри `DATA_DIR`.
