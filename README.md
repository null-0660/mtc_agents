<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.png">
    <img src="assets/logo-light.png" alt="TRINITY" width="460">
  </picture>
</p>

<h3 align="center">Ветка LLM — ИИ-агенты TRINITY</h3>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/LLM-Gemini_3.5_Flash_Lite-8E75B2?logo=googlegemini&logoColor=white" alt="LLM">
  <img src="https://img.shields.io/badge/агенты-3_%2B_Orchestrator-6C63FF" alt="Агенты">
  <img src="https://img.shields.io/badge/кейс-МТС_1-E30611" alt="Кейс МТС 1">
</p>

---

Ветка LLM-инженера. Здесь ядро системы TRINITY: **Orchestrator** и три ИИ-агента — **Data Analyst**, **Data Engineer** и **ML Engineer**.

Агент сам берёт задачу, изучает базу знаний и код, составляет план и критерии готовности, пишет код, прогоняет тесты, исправляет ошибки, пишет отчёт и ставит задаче статус «Готово к проверке». Orchestrator определяет тип задачи по метке, а если её нет — через LLM по тексту задачи, и выбирает агента.

**Сайт проекта:** https://null-0660.github.io/mtc_agents/ (ветка `frontend`)

Статусы задач и формат шагов лога совпадают с сайтом: `new → in_progress → review → accepted / rework`.

Подробное описание — в [`agents/README.md`](agents/README.md): устройство, файлы, контракт инструментов для `backend` и формат лога для `frontend`.

## Что уже работает

- общий цикл агента: план → код → тесты → исправление → отчёт → коммит → статус;
- правила проверяет код: без плана нельзя писать файлы, без пройденных тестов нельзя сдать работу, тесты менять нельзя, лимит — 25 шагов и 3 попытки;
- Orchestrator: тип задачи по метке (`quality` / `de` / `ml`) или через LLM по тексту;
- лог всех шагов агента в `logs/<задача>.jsonl` — источник данных для сайта;
- подключение LLM через OpenAI-совместимый API, сейчас Gemini 3.5 Flash Lite;
- тестовая задача DQ-1: агент-аналитик решает её целиком примерно за 1,5 минуты, все тесты проходят;
- **задачи с доски GitHub Issues**: `python run.py 13` берёт задачу #13 (текст и метку) прямо с доски;
- **база знаний команды** (ветка `docs`) и **ML-проект** (ветка `ML`) скачиваются командой `python sync_team.py`;
- для каждой задачи с доски готовится рабочая папка; в задачах `ml` готовый код решения заменяется заготовками,
  чтобы тесты проверяли работу агента, а не готовый код;
- тесты задачи берутся из строки `pytest tests/...` в её тексте; **если автотестов нет — агент не берётся за задачу**
  и сразу отдаёт её человеку.

Пока без бэкенда: статус и комментарий задачи с доски сохраняются локально (`sandbox/board_state.json`),
код запускается на компьютере, а не в Docker, коммит — заглушка. Настоящие версии делаются в ветке `backend` —
меняется только `agents/tools.py`.

## Быстрый старт

```bash
cd agents
python -m venv venv
venv\Scripts\activate          # Windows; на Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
copy .env.example .env         # впиши ключ LLM (Google AI Studio)
python test_llm.py             # проверить, что модель отвечает
python sync_team.py           # скачать базу знаний и ML-проект команды
python check_setup.py          # проверить все 15 задач доски без нейросети
python reset.py                # чистая песочница
python run.py 13               # агент на задаче #13 с доски
python run.py DQ-1             # агент на локальной тестовой задаче
```

Результат: код и отчёт — в `agents/sandbox/work/GH-<номер>/` (для DQ-1 — в `agents/sandbox/repo/`), шаги — в `agents/logs/<задача>.jsonl`.

## Структура

```
agents/
  run.py          запуск и Orchestrator
  team.py         материалы команды и рабочая папка задачи
  sync_team.py    скачать базу знаний и ML-проект
  check_setup.py  проверка подключения к доске (без нейросети)
  agent.py        цикл агента, правила, лог шагов
  prompts.py      инструкции агентам
  llm.py          подключение к LLM
  tools.py        инструменты агента (доска, база знаний, файлы, тесты)
  reset.py        сброс песочницы
  test_llm.py     проверка доступности моделей
  sandbox/        временные доска задач, база знаний и учебный проект с тестами
```

## Дальше

- подключить настоящие инструменты из `backend`: запись статусов и комментариев на доску, Docker, git;
- прогнать агентов на задачах доски, когда у задач quality и de появятся автотесты;
- довести долю решённых задач до 80% и больше;
- бонус: цепочка агентов для составных задач.

Общее описание проекта и всех веток — в `README.md` ветки `main`.
