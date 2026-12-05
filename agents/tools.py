"""Инструменты агента — ЗАГЛУШКИ.

Это временные версии, которые работают с локальными папками:
  sandbox/tasks.json  — вместо доски задач (GitHub Issues)
  sandbox/kb/         — база знаний (markdown-файлы)
  sandbox/repo/       — репозиторий с проектами

Когда разработчик сделает настоящие инструменты (GitHub, Docker),
он заменит тело функций, а НАЗВАНИЯ и ПАРАМЕТРЫ останутся такими же.
Поэтому агенту ничего менять не придётся.
"""
import json
import subprocess
from pathlib import Path

SANDBOX = Path(__file__).parent / "sandbox"
TASKS_FILE = SANDBOX / "tasks.json"
KB_DIR = SANDBOX / "kb"
REPO_DIR = SANDBOX / "repo"


def _safe_path(path):
    """Не даём агенту выйти за пределы репозитория (например, '../../')."""
    full = (REPO_DIR / path).resolve()
    if not str(full).startswith(str(REPO_DIR.resolve())):
        raise ValueError(f"Путь вне репозитория: {path}")
    return full


# ---------- Доска задач ----------

def _load_tasks():
    return json.loads(TASKS_FILE.read_text(encoding="utf-8"))


def get_task(task_id):
    for t in _load_tasks():
        if t["id"] == task_id:
            return t
    raise ValueError(f"Задача {task_id} не найдена")


def update_task(task_id, comment, status):
    tasks = _load_tasks()
    for t in tasks:
        if t["id"] == task_id:
            t.setdefault("comments", []).append(comment)
            t["status"] = status
    TASKS_FILE.write_text(json.dumps(tasks, ensure_ascii=False, indent=2), encoding="utf-8")
    return f"Задача {task_id}: статус '{status}', комментарий добавлен"


# ---------- База знаний ----------

def search_kb(query):
    """Простой поиск по словам: возвращает куски статей, где есть слова из запроса."""
    words = [w.lower() for w in query.split() if len(w) > 2]
    hits = []
    for f in sorted(KB_DIR.glob("*.md")):
        text = f.read_text(encoding="utf-8")
        score = sum(text.lower().count(w) for w in words)
        if score:
            hits.append((score, f.name, text[:3000]))
    hits.sort(reverse=True)
    if not hits:
        return "Ничего не найдено. Попробуй другие слова."
    return "\n\n".join(f"=== {name} ===\n{text}" for _, name, text in hits[:3])


# ---------- Файлы репозитория ----------

def list_files(path="."):
    root = _safe_path(path)
    files = [str(p.relative_to(REPO_DIR)) for p in root.rglob("*")
             if p.is_file() and "__pycache__" not in p.parts and ".pytest_cache" not in p.parts]
    return "\n".join(sorted(files)) or "(пусто)"


def read_file(path):
    return _safe_path(path).read_text(encoding="utf-8")[:8000]


def write_file(path, content):
    full = _safe_path(path)
    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_text(content, encoding="utf-8")
    return f"Записан файл {path} ({len(content)} символов)"


# ---------- Запуск кода и тестов (потом — в Docker) ----------

def run_code(command):
    """Запускает python-скрипт в папке репозитория. Пример: 'python analytics/report.py'."""
    if not command.startswith("python "):
        return "Можно запускать только команды вида 'python <файл>'"
    r = subprocess.run(command.split(), cwd=REPO_DIR, capture_output=True, text=True, timeout=120)
    return (r.stdout + r.stderr)[-4000:] or "(нет вывода)"


def run_tests():
    """Прогоняет все тесты pytest. Возвращает {'passed': bool, 'output': str}."""
    r = subprocess.run(["python", "-m", "pytest", "-q", "--no-header", "-p", "no:cacheprovider"],
                       cwd=REPO_DIR, capture_output=True, text=True, timeout=300)
    return {"passed": r.returncode == 0, "output": (r.stdout + r.stderr)[-4000:]}


# ---------- Git ----------

def commit(branch, message):
    """Заглушка: пока просто пишет, что сохранила бы. Разработчик заменит на настоящий git."""
    return f"[заглушка] код сохранён в ветку '{branch}': {message}"
