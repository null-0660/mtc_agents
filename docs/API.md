# TRINITY — фронтенд: что умеет и какой API нужен от бэкенда

## 1. Что сделано (фронтенд)

| Раздел | Маршрут | Что работает |
|---|---|---|
| Главная | `/` | TRINITY, слоган, 3D-тетраэдр (интро: один плавный оборот → медленное вращение), «Попробовать», «Что такое TRINITY?» |
| О TRINITY | `/about` | тетраэдр приближается, карточки агентов; наведение на карточку подсвечивает вершину |
| Как это работает | `/how-it-works` | тетраэдр уезжает влево, справа анимация «задача → Orchestrator → агент → результат → Human Review», кнопки «Запуск анимации» / «Сброс»; финальный блок «Готовы поработать с TRINITY?» |
| Архитектура | `/architecture`, `/workspace/architecture` | схема: Task Tracker, Knowledge Base, Repository, Database, Execution & Testing, Human Review; маршруты по агентам |
| Вход | модалка | «Как вас зовут?» → сессия → `/workspace`. Без имени guard не пускает в `/workspace/*` и сам открывает модалку |
| Чат | `/workspace/chat[/:id]` | ввод задачи, выбор агента или «Все агенты» (решает Orchestrator), шаги агента в реальном времени, карточка результата, «Принять» |
| Dashboard | `/workspace/dashboard` | всего задач, % успеха (цель ≥ 80%), в работе, на проверке, тесты, «человек vs агент», графики |
| Доска | `/workspace/board` | Новые → В работе → Готово к проверке → Принято; фильтр по агенту, поиск |
| Карточка задачи | `/workspace/task/:id` | агент, план, шаги, тесты ✓ N/6, ссылка на коммит, отчёт с метриками и baseline, «Принять» / «Вернуть на доработку» (только с комментарием), комментарии и история |
| Агенты | `/workspace/agents` | Orchestrator + 3 агента, статус свободен/работает, успешность, среднее время |
| База знаний | `/workspace/knowledge[/:slug]` | список, поиск, категории, просмотр статьи |
| История | `/workspace/history` | все события всех задач по дням, фильтр «люди / агенты» |
| Сессии | топбар, настройки | имя в сессии; все задачи, комментарии и «Принять» подписаны автором и временем; «Сохранить сессию» (JSON), «Загрузить сессию», «Объединить с файлом» (по ID задачи, при конфликте остаётся более новая по `updatedAt`) |

Стартовые данные: 15 задач (по 5 на агента), 9 принято. Успешность — «принято с первой попытки / все решённые»; на старте 8 из 10 = 80% (ровно цель).

## 2. Что работает локально, без бэкенда

- **Агенты симулируются в браузере.** `LocalAgentRunner` проигрывает шаги по таймерам (`STEP_DURATION_MS` в `core/data/playbooks.ts`).
  План, тесты, отчёт и коммит берутся из шаблонов по типу агента.
- **Коммиты в отчётах генерируются** (sha детерминированный, ссылка ведёт в репозиторий проекта).
- **Хранилище — только `localStorage`** (ключ `trinity.session.v1`). Синхронизируются только вкладки одного браузера.
- **«Пригласить по ссылке»** только показывает toast.
- **Вложение файла в чате** отправляет только имя файла, сам файл никуда не уходит.
- **Авторизации нет**: личность — это просто имя в сессии.
- **Статьи базы знаний** — статичные (`core/data/knowledge.data.ts`).
- **Метрики dashboard** считаются на клиенте из задач (`LocalAgentApi.computeMetrics`).

## 3. Как подключить бэкенд

Компоненты знают только абстрактные классы `TaskApi`, `AgentApi`, `KnowledgeApi` (`src/app/core/api/`).
Сейчас в `app.config.ts` подключён `provideLocalApis()` (всё в браузере). Для бэкенда:

1. Написать `HttpTaskApi`, `HttpAgentApi`, `HttpKnowledgeApi` с теми же сигнатурами (возвращают `Observable`).
2. Сделать `provideHttpApis()` по образцу `provideLocalApis()` (`{ provide: TaskApi, useClass: HttpTaskApi }` …) и `provideHttpClient()`.
3. Заменить `provideLocalApis()` на `provideHttpApis()` в `app.config.ts`. Компоненты менять не нужно.

`TaskApi.list()` и `TaskApi.get(id)` — **живые** потоки: эмитят при каждом изменении задачи.
В HTTP-версии это GET + подписка на события (SSE или WebSocket, см. ниже).

Автор (`Author`) пока создаётся на клиенте. Бэкенду его можно передавать заголовком,
например `X-Trinity-Author: {"id":"…","name":"Алексей"}`, или полем `author` в теле запроса.

## 4. REST API

База: `/api/v1`. Все даты — ISO 8601 (UTC). Ответы — JSON в форматах из `src/app/core/models/`.

### Задачи

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| GET | `/tasks` | — | `Task[]` (query: `status`, `agent`, `q`) |
| GET | `/tasks/:id` | — | `Task` / 404 |
| POST | `/tasks` | `NewTaskInput` + `author` | `Task` (status `in_progress`, агент запущен) |
| POST | `/tasks/:id/run` | `author` | `Task` — запуск для `new` / `rework` |
| POST | `/tasks/:id/accept` | `{ comment?, author }` | `Task` (status `accepted`) |
| POST | `/tasks/:id/rework` | `{ comment, author }` (comment обязателен) | `Task` (status `rework`, attempt + 1, агент перезапускается) |
| POST | `/tasks/:id/comments` | `{ text, author }` | `Task` |

```ts
// NewTaskInput
{ title: string; description?: string; requestedAgent: 'analyst' | 'data_engineer' | 'ml_engineer' | null; attachment?: string }
```

### Live-шаги агента

`GET /tasks/:id/stream` (SSE) или WebSocket `/ws/tasks`. События:

```jsonc
{ "type": "task.updated", "task": Task }            // проще всего: всегда целая задача
// или по частям:
{ "type": "step.started",  "taskId": "TRI-…", "step": AgentStep }
{ "type": "step.finished", "taskId": "TRI-…", "step": AgentStep }
{ "type": "test.result",   "taskId": "TRI-…", "test": TestResult }
{ "type": "task.status",   "taskId": "TRI-…", "status": "review" }
```

Шаги идут в порядке `StepKind`: `route → read_task → read_kb → plan → code → test → commit → report → ready`.
Последний шаг `ready` ставит статус `review` («Готово к проверке») и `agentDurationMin`.

### Агенты и метрики

| Метод | Путь | Ответ |
|---|---|---|
| GET | `/agents` | `AgentStatus[]` — Orchestrator + 3 агента: `state` (`idle`/`working`), `currentTaskId`, `tasksTotal`, `tasksAccepted`, `successRate`, `avgDurationMin` |
| GET | `/metrics` | `DashboardMetrics` (ниже) |

```ts
DashboardMetrics {
  total, accepted, inProgress, onReview: number;
  successRate: number;      // 0..1, принято с первой попытки / решённые
  successTarget: 0.8;
  agentsOnline, agentsTotal: number;
  avgAgentMin, avgHumanMin: number;   // «человек vs агент»
  testsPassed, testsTotal: number;
  perAgent: { analyst | data_engineer | ml_engineer: { total, successRate, load } };
  daily: { label: string; value: number }[];  // последние 7 дней
}
```

### База знаний

| Метод | Путь | Ответ |
|---|---|---|
| GET | `/knowledge` | `KnowledgeArticle[]` |
| GET | `/knowledge/:slug` | `KnowledgeArticle` / 404 |

`KnowledgeArticle.body` — массив строк: `## ` — подзаголовок, `- ` — пункт списка, строка в обратных кавычках — код.
Если бэкенд хранит Markdown, его нужно резать на строки или переписать `ArticleViewComponent`.

### Сессии (по желанию)

Сейчас сессия целиком лежит на клиенте, а файл — это `Session` (`version: 1`).
С бэкендом команда может работать в одном пространстве:

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/sessions` | `{ name }` → `Session` (вместо локального `start`) |
| GET | `/sessions/:id` | загрузка по ссылке («Пригласить по ссылке» → `/workspace?session=:id`) |
| POST | `/sessions/:id/merge` | `Session` из файла → `MergeResult { added, updated, kept }`, правило: по `task.id`, побеждает больший `updatedAt` |

## 5. Ключевые форматы

```ts
Task {
  id: string;                 // 'TRI-001' или 'TRI-7K3F9Q'
  title, description, dataset: string;
  agent: AgentType | null;    // кого выбрал Orchestrator
  requestedAgent: AgentType | null;
  status: 'new' | 'in_progress' | 'review' | 'accepted' | 'rework';
  created: { by: Author; at: string };
  updatedAt: string;          // нужен для merge
  attempt: number;
  plan: string[];
  steps: AgentStep[];         // { id, kind, agent, title, detail, state: pending|running|done|error, startedAt?, finishedAt? }
  tests: TestResult[];        // { name, passed, durationMs }  — UI ожидает 6 тестов
  commit: { sha, branch, message, url, filesChanged } | null;
  report: { summary, findings: string[], metrics: { name, value, baseline?, unit?, better: 'higher'|'lower' }[], artifacts: { name, kind }[] } | null;
  comments: { id, kind: 'comment'|'accept'|'rework', text, created: Stamp }[];
  events:   { id, type: 'created'|'routed'|'started'|'review'|'accepted'|'rework'|'comment', text, actor, actorKind: 'human'|'agent', at }[];
  agentDurationMin: number | null;
  humanEstimateMin: number;
}
Author { id: string; name: string; initials: string }
```

## 6. Что ещё можно сделать

- Angular 22: нужен Node ≥ 24.15, потом `ng update @angular/core @angular/cli`.
- E2E-тесты (Playwright) на сценарий «Попробовать → имя → задача → шаги → Принять».
- Тёмная тема: все цвета уже в `_tokens.scss`, хватит второго набора переменных.
