# TRINITY

Рабочее место ML-команды с ИИ-агентами. Пользователь ставит задачу, Orchestrator назначает исполнителя:

- **Analyst** — качество данных;
- **Data Engineer** — подключение источников;
- **ML Engineer** — улучшение моделей.

Агент выполняет задачу от плана до отчёта. Результат проверяет человек.

**Демо:** https://null-0660.github.io/mtc_agents/

## Стек

Angular 21 · TypeScript · SCSS · three.js

## Запуск

```bash
npm install
npm start          # http://localhost:4200
npm run build      # сборка в dist/
```

## Структура

```
src/app/
  core/        модели, API, сервисы
  shared/      общие компоненты
  three/       3D-сцена
  landing/     публичные страницы
  workspace/   рабочее пространство
```

Описание API для бэкенда — [docs/API.md](docs/API.md).
