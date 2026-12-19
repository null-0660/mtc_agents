"""Инструменты агента — реализация бэкенда TRINITY.

Заменяет agents/tools.py ветки LLM в папке запуска. Названия и параметры функций те же,
поэтому agent.py, run.py и team.py работают без изменений.

Связь с бэкендом — через файлы папки состояния (TRINITY_STATE_DIR):
  task.json        — задача (пишет бэкенд перед запуском);
  updates.jsonl    — статусы и комментарии агента (update_task);
  workspace.json   — рабочая папка задачи (set_workspace);
  tests.json       — результаты последнего прогона тестов по каждому тесту (run_tests);
  commit.json      — сохранённый коммит (commit), архив изменений — changes.zip.

Код, который пишет агент, запускается с очищенным окружением: без ключа LLM, токена GitHub
и секретов сервера. Для полной изоляции бэкенд рекомендуется запускать в Docker.
"""
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

SANDBOX = Path(__file__).parent / "sandbox"
KB_DIRS = [SANDBOX / "kb", SANDBOX / "team" / "kb"]
AGENT_LABELS = ("quality", "de", "ml")
STATE_DIR = Path(os.environ.get("TRINITY_STATE_DIR", Path(__file__).parent / "state"))
TASK_FILE = STATE_DIR / "task.json"
CODE_TIMEOUT = int(os.environ.get("TRINITY_CODE_TIMEOUT", "120"))
TESTS_TIMEOUT = int(os.environ.get("TRINITY_TESTS_TIMEOUT", "600"))
GITHUB_API = os.environ.get("TRINITY_GITHUB_API", "https://api.github.com").rstrip("/")
COMMIT_REPO = os.environ.get("TRINITY_COMMIT_REPO", "")
# Ветка из настроек пользователя: код всех задач идёт в неё (иначе — agent/TRI-… на задачу)
COMMIT_BRANCH = os.environ.get("TRINITY_COMMIT_BRANCH", "")
# Токен пользователя нужен только для коммита: убираем его из окружения процесса.
_GITHUB_TOKEN = os.environ.pop("GITHUB_TOKEN", "")

RATE_LIMIT_MSG = "GitHub не отвечает: исчерпан лимит запросов. Повторите запуск позже."

# Переменные окружения, которые получает код агента. Всё остальное (ключи, токены) не передаётся.
_ENV_ALLOW = ("PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "TEMP", "TMP", "TMPDIR",
              "HOME", "USERPROFILE", "LANG", "LC_ALL", "LC_CTYPE", "TZ", "NUMBER_OF_PROCESSORS",
              "PROCESSOR_ARCHITECTURE", "APPDATA", "LOCALAPPDATA", "VIRTUAL_ENV")
_SKIP_PARTS = {"__pycache__", ".pytest_cache"}
_MAX_COMMIT_FILE = 1_000_000

# Рабочая папка текущей задачи: в ней агент читает/пишет файлы и запускает тесты.
_ws = {"repo": SANDBOX / "repo", "tests": None, "pythonpath": None}
_snapshot: dict[str, str] = {}


def _state_write(name, data):
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    tmp = STATE_DIR / (name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, STATE_DIR / name)


def _now():
    return time.strftime("%Y-%m-%dT%H:%M:%S")


def _workspace_files(root):
    for p in sorted(root.rglob("*")):
        if p.is_file() and not (_SKIP_PARTS & set(p.relative_to(root).parts)):
            yield str(p.relative_to(root)).replace("\\", "/"), p


def _digest(path):
    return hashlib.sha1(path.read_bytes()).hexdigest()


def set_workspace(repo, tests=None, pythonpath=None):
    """Задать рабочую папку задачи, список файлов тестов задачи и PYTHONPATH (например, 'src')."""
    _ws.update(repo=Path(repo).resolve(), tests=tests or None, pythonpath=pythonpath)
    # Снимок файлов: по нему commit() определяет, что изменил агент
    _snapshot.clear()
    _snapshot.update({rel: _digest(p) for rel, p in _workspace_files(_ws["repo"])})
    _state_write("workspace.json", {"repo": str(_ws["repo"]), "tests": _ws["tests"], "pythonpath": pythonpath})


def workspace():
    return dict(_ws)


def _test_files():
    if _ws["tests"]:
        return [t for t in _ws["tests"] if (_ws["repo"] / t).is_file()]
    return [str(p.relative_to(_ws["repo"])).replace("\\", "/")
            for p in (_ws["repo"] / "tests").glob("test_*.py")] if (_ws["repo"] / "tests").is_dir() else []


def has_tests():
    """Есть ли у задачи автотесты. Без них агент не может сдать работу."""
    return bool(_test_files())


def _env():
    """Очищенное окружение для кода агента."""
    env = {k: v for k, v in os.environ.items() if k.upper() in _ENV_ALLOW}
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONDONTWRITEBYTECODE"] = "1"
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


# ---------- Задача ----------

def get_task(task_id):
    """Задача из бэкенда (task.json). Для агентов все задачи бэкенда — задачи с доски."""
    data = json.loads(TASK_FILE.read_text(encoding="utf-8"))
    if str(task_id).strip() != data["id"]:
        raise ValueError(f"Задача {task_id} не найдена")
    return {
        "id": data["id"], "number": data.get("number"), "source": "github", "url": data.get("url"),
        "label": data.get("label") if data.get("label") in AGENT_LABELS else None,
        "requestedAgent": data.get("requestedAgent"),
        "title": data["title"], "description": data.get("description", ""),
        "status": data.get("status", "new"), "comments": data.get("comments", []),
    }


def update_task(task_id, comment, status):
    """Статус и комментарий агента: бэкенд переносит их в задачу."""
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    with (STATE_DIR / "updates.jsonl").open("a", encoding="utf-8") as f:
        f.write(json.dumps({"taskId": task_id, "status": status, "comment": comment, "at": _now()},
                           ensure_ascii=False) + "\n")
    return f"Задача {task_id}: статус '{status}', комментарий сохранён"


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
             if p.is_file() and not (_SKIP_PARTS & set(p.parts))]
    return "\n".join(sorted(files)) or "(пусто)"


def read_file(path):
    return _safe_path(path).read_text(encoding="utf-8", errors="replace")[:8000]


def write_file(path, content):
    full = _safe_path(path)
    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_text(content, encoding="utf-8")
    return f"Записан файл {path} ({len(content)} символов)"


# ---------- Запуск кода и тестов ----------

def run_code(command):
    """Запускает python-скрипт в рабочей папке. Пример: 'python analytics/report.py'."""
    if not command.startswith("python "):
        return "Можно запускать только команды вида 'python <файл>'"
    if "pytest" in command:
        return "Тесты запускаются только инструментом run_tests."
    try:
        r = subprocess.run([sys.executable] + command.split()[1:], cwd=_ws["repo"], env=_env(),
                           capture_output=True, text=True, encoding="utf-8", errors="replace",
                           timeout=CODE_TIMEOUT)
    except subprocess.TimeoutExpired:
        return f"Скрипт не завершился за {CODE_TIMEOUT} с и был остановлен."
    return (r.stdout + r.stderr)[-4000:] or "(нет вывода)"


def _junit_results(path):
    """Результаты по каждому тесту из отчёта JUnit XML в формате TestResult сайта."""
    if not path.exists():
        return []
    results = []
    for case in ET.parse(path).getroot().iter("testcase"):
        name = "::".join(x for x in (case.get("classname", "").replace(".", "/"), case.get("name", "")) if x)
        problem = case.find("failure")
        if problem is None:
            problem = case.find("error")
        if case.find("skipped") is not None:
            continue
        item = {"name": name, "passed": problem is None,
                "durationMs": int(round(float(case.get("time") or 0) * 1000))}
        if problem is not None:
            item["output"] = ((problem.get("message") or "") + "\n" + (problem.text or "")).strip()[-2000:]
        results.append(item)
    return results


def run_tests():
    """Прогоняет автотесты задачи (pytest). Возвращает {'passed': bool, 'output': str}."""
    files = _test_files()
    if not files:
        return {"passed": False, "output": "Для этой задачи нет автотестов — сдать работу нельзя."}
    junit = STATE_DIR / "junit.xml"
    junit.unlink(missing_ok=True)
    try:
        r = subprocess.run([sys.executable, "-m", "pytest", "-q", "--no-header", "-p", "no:cacheprovider",
                            f"--junitxml={junit}", *files],
                           cwd=_ws["repo"], env=_env(), capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=TESTS_TIMEOUT)
    except subprocess.TimeoutExpired:
        return {"passed": False, "output": f"Тесты не завершились за {TESTS_TIMEOUT} с и были остановлены."}
    try:
        _state_write("tests.json", _junit_results(junit))
    except ET.ParseError:
        pass
    return {"passed": r.returncode == 0, "output": (r.stdout + r.stderr)[-4000:]}


# ---------- Сохранение кода ----------

def _changed_files():
    changed = []
    for rel, p in _workspace_files(_ws["repo"]):
        if _snapshot.get(rel) != _digest(p) and p.stat().st_size <= _MAX_COMMIT_FILE:
            changed.append((rel, p))
    return changed


def _gh(method, path, body=None):
    req = urllib.request.Request(GITHUB_API + path, method=method,
                                 data=json.dumps(body).encode("utf-8") if body is not None else None,
                                 headers={"Accept": "application/vnd.github+json", "User-Agent": "trinity-agent",
                                          "Authorization": f"Bearer {_GITHUB_TOKEN}",
                                          "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code in (403, 429) and e.headers.get("x-ratelimit-remaining") == "0":
            raise RuntimeError(RATE_LIMIT_MSG) from None
        if e.code == 404 and method == "GET":
            return None
        raise RuntimeError(f"GitHub вернул ошибку {e.code} на {method} {path}") from None


def _github_commit(branch, message, files):
    repo = COMMIT_REPO
    info = _gh("GET", f"/repos/{repo}")
    if not info:
        raise RuntimeError(f"Репозиторий {repo} недоступен")
    if not info.get("permissions", {}).get("push"):
        raise RuntimeError(f"Нет прав на запись в {repo}")
    ref = _gh("GET", f"/repos/{repo}/git/ref/heads/{branch}")
    exists = ref is not None
    if not exists:
        ref = _gh("GET", f"/repos/{repo}/git/ref/heads/{info['default_branch']}")
    parent = ref["object"]["sha"]
    base_tree = _gh("GET", f"/repos/{repo}/git/commits/{parent}")["tree"]["sha"]
    tree = []
    for rel, p in files:
        blob = _gh("POST", f"/repos/{repo}/git/blobs",
                   {"content": base64.b64encode(p.read_bytes()).decode("ascii"), "encoding": "base64"})
        tree.append({"path": rel, "mode": "100644", "type": "blob", "sha": blob["sha"]})
    new_tree = _gh("POST", f"/repos/{repo}/git/trees", {"base_tree": base_tree, "tree": tree})
    commit = _gh("POST", f"/repos/{repo}/git/commits",
                 {"message": message, "tree": new_tree["sha"], "parents": [parent]})
    if exists:
        _gh("PATCH", f"/repos/{repo}/git/refs/heads/{branch}", {"sha": commit["sha"], "force": False})
    else:
        _gh("POST", f"/repos/{repo}/git/refs", {"ref": f"refs/heads/{branch}", "sha": commit["sha"]})
    return {"sha": commit["sha"][:7], "branch": branch, "message": message,
            "url": f"https://github.com/{repo}/commit/{commit['sha']}", "filesChanged": len(files)}


def _archive(files):
    path = STATE_DIR / "changes.zip"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for rel, p in files:
            z.write(p, rel)
    return hashlib.sha1(path.read_bytes()).hexdigest()[:7]


def commit(branch, message):
    """Сохраняет изменённые файлы рабочей папки: в ветку GitHub пользователя или в архив задачи."""
    if not re.fullmatch(r"agent/[A-Za-z0-9._-]+", branch or ""):
        return f"Недопустимое имя ветки: {branch}"
    if COMMIT_BRANCH and re.fullmatch(r"[A-Za-z0-9._/-]{1,200}", COMMIT_BRANCH):
        branch = COMMIT_BRANCH
    files = _changed_files()
    if not files:
        return "Изменений в рабочей папке нет — коммитить нечего."
    archive_sha = _archive(files)
    if _GITHUB_TOKEN and COMMIT_REPO:
        try:
            result = _github_commit(branch, message, files)
            _state_write("commit.json", result)
            return f"Коммит {result['sha']} в ветку {branch} репозитория {COMMIT_REPO}: {len(files)} файлов"
        except (RuntimeError, urllib.error.URLError, KeyError) as e:
            reason = f"GitHub: {e}"
    else:
        reason = "GitHub не подключён в настройках"
    _state_write("commit.json", {"sha": archive_sha, "branch": branch, "message": message, "url": "",
                                 "filesChanged": len(files), "local": True})
    return f"Код сохранён в архив задачи ({len(files)} файлов); в GitHub не отправлен — {reason}."
