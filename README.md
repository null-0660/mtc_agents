<div align="center">


<img src="https://i.postimg.cc/nLsxPDLp/photo-2026-12-03-18-46-46.jpg" width="300">

<br>

**Три разума. Единый интеллект.**
</div>

Цифровая ML-команда из ИИ-агентов — кейс МТС «AI-агенты ML-команды».

Человек ставит задачу → Orchestrator выбирает агента → агент сам изучает базу знаний,
пишет план, код и тесты, исправляет ошибки, готовит отчёт → человек принимает результат.

| Агент | Задачи |
|---|---|
| Data Analyst | Качество данных: пропуски, дубли, аномалии |
| Data Engineer | Подключение источников, ETL, витрины |
| ML Engineer | Улучшение моделей: признаки, метрики |

**Сайт:** https://trinity-79ip.onrender.com (https://null-0660.github.io/mtc_agents/)

## Цели MVP

- 15 контрольных задач, по 5 на агента;
- ≥ 80% задач решены без вмешательства человека;
- по каждой задаче — код, тесты, отчёт;
- сравнение времени и качества: человек vs агенты.

## Ветки

| Ветка | Что внутри | Ответственный |
|---|---|---|
| [`LLM`](https://github.com/null-0660/mtc_agents/tree/LLM) | Orchestrator, агенты, промпты, лог шагов | LLM-инженер |
| [`backend`](https://github.com/null-0660/mtc_agents/tree/backend) | Инструменты агентов, API для сайта | Разработчик |
| [`frontend`](https://github.com/null-0660/mtc_agents/tree/frontend) | Сайт: Angular, 3D, Docker | Разработчик |
| [`ML`](https://github.com/null-0660/mtc_agents/tree/ML) | Синтетические данные, контрольные задачи, тесты | ML-специалист |
| [`docs`](https://github.com/null-0660/mtc_agents/tree/docs) | База знаний агентов | Тимлид |
| [`design`](https://github.com/null-0660/mtc_agents/tree/design) | Дизайн, логотип, макеты | Дизайнер |
| [`demo`](https://github.com/null-0660/mtc_agents/tree/demo) | Материалы для демонстрации | Команда |

## Статус

| Часть | Статус |
|---|---|
| Агенты (LLM) | <!-- LLM-инженер --> |
| Бэкенд | <!-- разработчик --> |
| Фронтенд | Готов: сайт, Docker, подготовлен к подключению бэкенда — [подробнее](https://github.com/null-0660/mtc_agents/tree/frontend/docs) |
| Данные и задачи (ML) | Готово: синтетические данные, базовая CTR-модель, 5 ML-задач, автотесты и проверка данных — [подробнее](https://github.com/null-0660/mtc_agents/tree/ML) |
| База знаний | <!-- тимлид --> |
| Дизайн | Макет дизайна готов. [подробнее](https://github.com/null-0660/mtc_agents/tree/design) |

## Стек
Angular 21 · three.js · FastAPI · SQLAlchemy · PostgreSQL · OpenAI-совместимый API (Gemini, LM Studio, Ollama) · Docker · Render

---

## Команда

| Роль | Участник |
|---|---|
| Тимлид | @Kirus2008 |
| LLM-инженер | @borzz222 |
| ML-специалист | @Nani-zz |
| Разработчик | @null-0660 |
| Дизайнер | @messenger-max |
