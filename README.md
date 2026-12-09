# TRINITY — фронтенд

Веб-интерфейс TRINITY: пользователь ставит задачу, Orchestrator назначает ИИ-агента
(Data Analyst, Data Engineer или ML Engineer), сайт показывает его работу в реальном времени,
человек принимает результат.

**Сайт:** https://null-0660.github.io/mtc_agents/

Angular 21 · TypeScript · three.js · GSAP · Docker (nginx)

## Запуск

```bash
docker compose up --build        # http://localhost:8080
```

Без Docker:

```bash
npm install
npm start                        # http://localhost:4200
npm run build                    # сборка в dist/
```

## Документация

- [docs/FRONTEND.md](docs/FRONTEND.md) — что сделано: экраны, стек, Docker, режимы данных.
- [docs/INTEGRATION.md](docs/INTEGRATION.md) — подключение бэкенда и агентов, контракт API.
