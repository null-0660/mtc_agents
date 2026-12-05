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
- тестовая задача DQ-1: агент-аналитик решает её целиком примерно за 1,5 минуты, все тесты проходят.

Инструменты агента пока **заглушки**: локальные папки вместо GitHub Issues и Docker. Настоящие версии делаются в ветке `backend` — меняется только `agents/tools.py`.

## Быстрый старт

```bash
cd agents
python -m venv venv
venv\Scripts\activate          # Windows; на Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
copy .env.example .env         # впиши ключ LLM (Google AI Studio)
python test_llm.py             # проверить, что модель отвечает
python reset.py                # чистая песочница
python run.py DQ-1             # запустить агента на задаче
```

Результат: код и отчёт — в `agents/sandbox/repo/`, статус и комментарий — в `agents/sandbox/tasks.json`, шаги — в `agents/logs/DQ-1.jsonl`.

## Структура

```
agents/
  run.py          запуск и Orchestrator
  agent.py        цикл агента, правила, лог шагов
  prompts.py      инструкции агентам
  llm.py          подключение к LLM
  tools.py        инструменты агента (пока заглушки)
  reset.py        сброс песочницы
  test_llm.py     проверка доступности моделей
  sandbox/        временные доска задач, база знаний и учебный проект с тестами
```

## Дальше

- подключить настоящие инструменты из `backend`: GitHub Issues, Docker, git;
- агенты Data Engineer и ML Engineer на контрольных задачах из ветки `ML`;
- довести долю решённых задач до 80% и больше;
- бонус: цепочка агентов для составных задач.

Общее описание проекта и всех веток — в `README.md` ветки `main`.
