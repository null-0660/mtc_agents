# TRINITY

Рабочее место ML-команды с ИИ-агентами. Пользователь ставит задачу, Orchestrator назначает исполнителя:

- **Analyst** — качество данных;
- **Data Engineer** — подключение источников;
- **ML Engineer** — улучшение моделей.

Агент выполняет задачу от плана до отчёта. Результат проверяет человек.

**Сайт:** https://null-0660.github.io/mtc_agents/

## Стек

Angular 21 · TypeScript · SCSS · three.js · nginx (Docker)

## Запуск в Docker

```bash
docker compose up --build    # http://localhost:8080
```

Настройки — переменные окружения (пример в `.env.example`):

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `WEB_PORT` | `8080` | порт на хосте |
| `TRINITY_API` | `local` | `local` — всё в браузере, `http` — данные с бэкенда |
| `TRINITY_API_URL` | `/api/v1` | адрес API для фронтенда |
| `API_UPSTREAM` | — | бэкенд для прокси `/api/`, например `http://backend:8000` |

Образ собирается один раз; режим и адрес API меняются без пересборки.

## Локальная разработка

```bash
npm install
npm start          # http://localhost:4200
npm run build      # сборка в dist/
```

## Структура

```
src/app/
  core/        модели, API (local / http), конфиг, сервисы
  shared/      общие компоненты
  three/       3D-сцена
  landing/     публичные страницы
  workspace/   рабочее пространство
docker/        nginx и конфиг контейнера
```

Описание API для бэкенда — [docs/API.md](docs/API.md).
