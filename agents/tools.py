"""Инструменты агента.

Что откуда берётся:
  задачи    — с доски GitHub Issues (python run.py 11) или из sandbox/tasks.json (python run.py DQ-1);
  статусы   — пока в sandbox/board_state.json (менять статус на доске GitHub будет бэкенд);
  база знаний — sandbox/kb/ + база знаний команды sandbox/team/kb/ (её скачивает sync_team.py);
  файлы и тесты — рабочая папка задачи (её готовит team.py, см. set_workspace).

Когда разработчик сделает настоящие инструменты (GitHub, Docker),
он заменит тело функций, а НАЗВАНИЯ и ПАРАМЕТРЫ останутся такими же.
Поэтому агенту ничего менять не придётся.
"""
import json
import os
import re
import shlex
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

SANDBOX = Path(__file__).parent / "sandbox"
TASKS_FILE = SANDBOX / "tasks.json"
BOARD_STATE = SANDBOX / "board_state.json"
KB_DIRS = [SANDBOX / "kb", SANDBOX / "team" / "kb"]
GITHUB_REPO = os.getenv("GITHUB_REPO", "null-0660/mtc_agents")
AGENT_LABELS = ("quality", "de", "ml")

RATE_LIMIT_MSG = ("GitHub не отвечает: исчерпан лимит запросов (60 в час без токена). "
                  "Подожди до часа или впиши GITHUB_TOKEN в .env (токен только на чтение).")

# Рабочая папка текущей задачи: в ней агент читает/пишет файлы и запускает тесты.
_ws = {"repo": SANDBOX / "repo", "tests": None, "pythonpath": None}


def set_workspace(repo, tests=None, pythonpath=None):
    """Задать рабочую папку задачи, список файлов тестов задачи и PYTHONPATH (например, 'src')."""
    _ws.update(repo=Path(repo).resolve(), tests=tests, pythonpath=pythonpath)


def workspace():
    return dict(_ws)


def _test_files():
    if _ws["tests"] is not None:
        files = _ws["tests"]
        return files if all((_ws["repo"] / t).is_file() for t in files) else []
    return [str(p.relative_to(_ws["repo"])).replace("\\", "/")
            for p in (_ws["repo"] / "tests").glob("test_*.py")] if (_ws["repo"] / "tests").is_dir() else []


def has_tests():
    """Есть ли у задачи автотесты. Без них агент не может сдать работу."""
    return bool(_test_files())


def _env():
    env = dict(os.environ)
    for key in ("LLM_API_KEY", "GITHUB_TOKEN", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"):
        env.pop(key, None)
    if _ws["pythonpath"]:
        env["PYTHONPATH"] = str(_ws["repo"] / _ws["pythonpath"])
    return env


def _safe_path(path):
    """Не даём агенту выйти за пределы рабочей папки (например, '../../')."""
    root = _ws["repo"].resolve()
    full = (root / path).resolve()
    if full != root and root not in full.parents:
        raise ValueError(f"Путь вне репозитория: {path}")
    return full


# ---------- Доска задач ----------

def _load_tasks():
    return json.loads(TASKS_FILE.read_text(encoding="utf-8"))


def _github(url):
    """GET-запрос к GitHub API. Доска публичная, ключ не нужен; GITHUB_TOKEN из .env — по желанию."""
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json",
                                               "User-Agent": "trinity-agents"})
    if os.getenv("GITHUB_TOKEN"):
        req.add_header("Authorization", f"Bearer {os.getenv('GITHUB_TOKEN')}")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code in (403, 429) and e.headers.get("x-ratelimit-remaining") == "0":
            raise RuntimeError(RATE_LIMIT_MSG) from None
        if e.code == 404:
            raise ValueError(f"На доске нет задачи: {url.rsplit('/', 1)[-1]}") from None
        raise


def _github_task(number):
    """Задача с доски GitHub Issues по номеру."""
    api = f"https://api.github.com/repos/{GITHUB_REPO}/issues/{number}"
    issue = _github(api)
    body = (issue.get("body") or "").strip()
    if not body and issue.get("comments"):
        # Если описание пустое, а текст задачи написан первым комментарием автора — берём его.
        for c in _github(api + "/comments"):
            if c["user"]["login"] == issue["user"]["login"] and c.get("body"):
                body = c["body"].strip()
                break
    labels = [l["name"] for l in issue.get("labels", [])]
    task_id = f"GH-{number}"
    saved = _load_board_state().get(task_id, {})
    return {
        "id": task_id, "number": number, "source": "github", "url": issue.get("html_url"),
        "label": next((l for l in labels if l in AGENT_LABELS), None),
        "title": issue["title"], "description": body,
        "status": saved.get("status", "new"), "comments": saved.get("comments", []),
    }


def _load_board_state():
    return json.loads(BOARD_STATE.read_text(encoding="utf-8")) if BOARD_STATE.exists() else {}


def get_task(task_id):
    """'11' или '#11' — задача с доски GitHub; 'DQ-1' — локальная задача из tasks.json."""
    s = str(task_id).strip().lstrip("#")
    if s.upper().startswith("GH-"):
        s = s[3:]
    if s.isdigit():
        return _github_task(int(s))
    for t in _load_tasks():
        if t["id"] == task_id:
            return t
    raise ValueError(f"Задача {task_id} не найдена")


def update_task(task_id, comment, status):
    if str(task_id).startswith("GH-"):
        # Писать на доску GitHub будет бэкенд; пока статус и комментарии хранятся локально.
        state = _load_board_state()
        entry = state.setdefault(task_id, {"status": "new", "comments": []})
        entry["status"] = status
        entry["comments"].append(comment)
        BOARD_STATE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
        return f"Задача {task_id}: статус '{status}', комментарий сохранён локально (sandbox/board_state.json)"
    tasks = _load_tasks()
    for t in tasks:
        if t["id"] == task_id:
            t.setdefault("comments", []).append(comment)
            t["status"] = status
    TASKS_FILE.write_text(json.dumps(tasks, ensure_ascii=False, indent=2), encoding="utf-8")
    return f"Задача {task_id}: статус '{status}', комментарий добавлен"


# ---------- База знаний ----------

def _kb_sections():
    """Разбивает статьи базы знаний на разделы по заголовкам markdown."""
    for d in KB_DIRS:
        for f in sorted(d.glob("*.md")) if d.is_dir() else []:
            title, lines = f.stem, []
            for line in f.read_text(encoding="utf-8").splitlines():
                if line.startswith("#") and lines:
                    yield f.name, title, "\n".join(lines)
                    lines = []
                if line.startswith("#"):
                    title = line.lstrip("# ").strip()
                lines.append(line)
            if lines:
                yield f.name, title, "\n".join(lines)


def search_kb(query):
    """Поиск по словам: возвращает самые подходящие разделы статей базы знаний."""
    # Берём начало слова (до 6 букв), чтобы «таблицы» находило «таблица», «таблиц» и т.д.
    stems = {w[:6] for w in re.findall(r"[\w]+", query.lower()) if len(w) > 2}
    hits = []
    for fname, title, text in _kb_sections():
        low = text.lower()
        score = sum(low.count(s) for s in stems) + 3 * sum(s in fname.lower() for s in stems)
        if score:
            hits.append((score, fname, title, text))
    hits.sort(key=lambda h: -h[0])
    if not hits:
        return "Ничего не найдено. Попробуй другие слова."
    out, size = [], 0
    for _, fname, title, text in hits[:5]:
        chunk = f"=== {fname} › {title} ===\n{text[:3000]}"
        if size + len(chunk) > 9000:
            break
        out.append(chunk)
        size += len(chunk)
    return "\n\n".join(out)


# ---------- Файлы репозитория ----------

def list_files(path="."):
    root = _safe_path(path)
    files = [str(p.relative_to(_ws["repo"])).replace("\\", "/") for p in root.rglob("*")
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
    """Запускает python-скрипт в рабочей папке. Пример: 'python analytics/report.py'."""
    if not command.startswith("python "):
        return "Можно запускать только команды вида 'python <файл>'"
    if "pytest" in command:
        return "Тесты запускаются только инструментом run_tests."
    r = subprocess.run([sys.executable] + shlex.split(command)[1:], cwd=_ws["repo"], env=_env(),
                       capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
    text = (r.stdout + r.stderr)[-4000:]
    if r.returncode:
        return f"Ошибка Python (код {r.returncode}): {text}"
    return text or "(нет вывода)"


def run_tests():
    """Прогоняет автотесты задачи (pytest). Возвращает {'passed': bool, 'output': str}."""
    files = _test_files()
    if not files:
        return {"passed": False, "output": "Для этой задачи нет автотестов — сдать работу нельзя."}
    r = subprocess.run([sys.executable, "-m", "pytest", "-q", "--no-header", "-p", "no:cacheprovider", *files],
                       cwd=_ws["repo"], env=_env(), capture_output=True, text=True,
                       encoding="utf-8", errors="replace", timeout=600)
    return {"passed": r.returncode == 0, "output": (r.stdout + r.stderr)[-4000:]}


# ---------- Git ----------

def commit(branch, message):
    """Заглушка: пока просто пишет, что сохранила бы. Разработчик заменит на настоящий git."""
    return f"[заглушка] код сохранён в ветку '{branch}': {message}"
