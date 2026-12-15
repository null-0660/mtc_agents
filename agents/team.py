"""Связь агентов с материалами команды.

1. sync() — скачивает с GitHub:
     базу знаний Киры (ветка docs, knowledge_base/*.md)  -> sandbox/team/kb/
     ML-проект (ветка ML: данные, код, тесты)             -> sandbox/team/ml/
   Запуск: python sync_team.py

2. prepare_workspace(task) — готовит рабочую папку под задачу и говорит инструментам,
   где работать и какие тесты гонять:
     локальные задачи (DQ-1, CHAIN-1)  -> sandbox/repo/, все тесты из tests/;
     задачи ml с доски                 -> копия ML-проекта в sandbox/work/GH-<номер>/,
                                          готовый код задачи заменён заготовками;
     задачи quality/de с доски         -> данные из ML-проекта в sandbox/work/GH-<номер>/.
   Тесты берутся из строки «pytest tests/...» в тексте задачи.
"""
import ast
import json
import os
import re
import shutil
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import tools

SANDBOX = Path(__file__).parent / "sandbox"
TEAM = SANDBOX / "team"
WORK = SANDBOX / "work"
REPO = os.getenv("GITHUB_REPO", "null-0660/mtc_agents")

# Какие функции ML-проекта являются решением задачи. Перед запуском агента
# их тела заменяются заготовкой, иначе тест прошёл бы без работы агента.
# Карту составил LLM-инженер по карточкам задач и тестам; ML-специалист подтверждает.
ML_STUBS = {
    "ML-01": {"src/mts_ml/modeling.py": ["make_model_pipeline", "temporal_indices", "run_experiment"]},
    "ML-02": {"src/mts_ml/features.py": ["make_feature_frame", "feature_columns"]},
    "ML-03": {"src/mts_ml/metrics.py": ["find_best_threshold"]},
    "ML-04": {"src/mts_ml/monitoring.py": ["calculate_psi", "detect_drift"]},
    "ML-05": {"src/mts_ml/monitoring.py": ["subgroup_metrics"]},
}

# Файлы ML-проекта, которые агенту не нужны и подсказывают решение
ML_HIDE = ["artifacts", "results"]


# ---------- 1. Скачивание материалов команды ----------

def _get(url, raw=False):
    req = urllib.request.Request(url, headers={"User-Agent": "trinity-agents"})
    if os.getenv("GITHUB_TOKEN") and "api.github.com" in url:
        req.add_header("Authorization", f"Bearer {os.getenv('GITHUB_TOKEN')}")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read()
    except urllib.error.HTTPError as e:
        if e.code in (403, 429) and e.headers.get("x-ratelimit-remaining") == "0":
            raise RuntimeError(tools.RATE_LIMIT_MSG) from None
        raise
    return data if raw else json.loads(data.decode("utf-8"))


def _download_branch(branch, prefix, target):
    """Скачать файлы ветки (только из папки prefix, если задана) в target. Возвращает число файлов."""
    tree = _get(f"https://api.github.com/repos/{REPO}/git/trees/{urllib.parse.quote(branch)}?recursive=1")
    if target.exists():
        shutil.rmtree(target)
    n = 0
    for item in tree["tree"]:
        path = item["path"]
        if item["type"] != "blob" or (prefix and not path.startswith(prefix)):
            continue
        rel = path[len(prefix):] if prefix else path
        url = f"https://raw.githubusercontent.com/{REPO}/{urllib.parse.quote(branch)}/{urllib.parse.quote(path)}"
        dest = target / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(_get(url, raw=True))
        n += 1
    return n


def sync():
    TEAM.mkdir(parents=True, exist_ok=True)
    kb = _download_branch("docs", "knowledge_base/", TEAM / "kb")
    ml = _download_branch("ML", "", TEAM / "ml")
    return f"База знаний: {kb} файлов -> sandbox/team/kb/\nML-проект: {ml} файлов -> sandbox/team/ml/"


# ---------- 2. Рабочая папка задачи ----------

def stub_functions(path, names, task_code):
    """Заменить тела функций заготовкой raise NotImplementedError, сохранив сигнатуру и docstring."""
    src = path.read_text(encoding="utf-8")
    lines = src.splitlines(keepends=True)
    tree = ast.parse(src)
    funcs = [n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef) and n.name in names]
    missing = set(names) - {f.name for f in funcs}
    if missing:
        raise ValueError(f"В {path.name} нет функций: {', '.join(sorted(missing))}")
    for f in sorted(funcs, key=lambda f: -f.lineno):  # снизу вверх, чтобы номера строк не съезжали
        body = f.body
        has_doc = isinstance(body[0], ast.Expr) and isinstance(getattr(body[0], "value", None), ast.Constant) \
            and isinstance(body[0].value.value, str)
        first = body[1] if has_doc and len(body) > 1 else body[0]
        start = first.lineno - 1 if not (has_doc and len(body) == 1) else body[0].end_lineno
        indent = re.match(r"\s*", lines[first.lineno - 1]).group(0)
        stub = f'{indent}raise NotImplementedError("{task_code}: реализуй функцию {f.name}")\n'
        lines[start:f.end_lineno] = [stub]
    path.write_text("".join(lines), encoding="utf-8")


def _task_tests(text):
    """Файлы тестов из строки вида 'pytest tests/test_a.py tests/test_b.py' в тексте задачи."""
    m = re.search(r"pytest((?:\s+tests/[\w./-]+\.py)+)", text or "")
    return m.group(1).split() if m else None


def prepare_workspace(task):
    """Готовит рабочую папку задачи и настраивает инструменты. Возвращает описание для лога."""
    if task.get("source") != "github":
        tools.set_workspace(SANDBOX / "repo")
        return "sandbox/repo (локальная задача, все тесты из tests/)"

    ml_src = TEAM / "ml"
    if not ml_src.is_dir():
        raise RuntimeError("Нет материалов команды. Сначала запусти: python sync_team.py")

    ws = WORK / task["id"]
    if ws.exists():
        shutil.rmtree(ws)
    tests = _task_tests(task["description"]) or []

    if task.get("label") == "ml":
        shutil.copytree(ml_src, ws, ignore=shutil.ignore_patterns("__pycache__", ".pytest_cache"))
        for name in ML_HIDE:
            shutil.rmtree(ws / name, ignore_errors=True)
        m = re.search(r"ML-0?(\d+)", task["title"])
        code = f"ML-{int(m.group(1)):02d}" if m else None
        if code not in ML_STUBS:
            raise RuntimeError(f"Не знаю, какой код убрать для задачи '{task['title']}'. Добавь её в ML_STUBS в team.py")
        for file, names in ML_STUBS[code].items():
            stub_functions(ws / file, names, code)
        tools.set_workspace(ws, tests=tests, pythonpath="src")
        return f"sandbox/work/{task['id']} (ML-проект, заготовки: {code}; тесты: {' '.join(tests or ['нет'])})"

    # quality / de: данные из ML-проекта — в data/demo/, как написано в задачах (с батчами JSON и примером
    # новой выгрузки), и копия с известным числом ошибок data/dq_demo/ для задач качества
    (ws / "data").mkdir(parents=True)
    shutil.copytree(ml_src / "data" / "demo", ws / "data" / "demo")
    if (ml_src / "data" / "dq_demo").is_dir():
        shutil.copytree(ml_src / "data" / "dq_demo", ws / "data" / "dq_demo")
    (ws / "docs").mkdir()
    shutil.copy2(ml_src / "docs" / "data_dictionary.md", ws / "docs" / "data_dictionary.md")
    (ws / "conftest.py").write_text("# Нужен, чтобы pytest находил модули из корня репозитория.\n", encoding="utf-8")
    if tests and (ml_src / "tests").is_dir():
        # Если в задаче указаны тесты и они лежат в ветке ML — берём их
        shutil.copytree(ml_src / "tests", ws / "tests")
    tools.set_workspace(ws, tests=tests)
    return f"sandbox/work/{task['id']} (данные из ветки ML; тесты: {' '.join(tests or ['нет'])})"
