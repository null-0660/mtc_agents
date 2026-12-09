"""Окружение агентов: код агентов (ветка LLM), база знаний (ветка docs), ML-проект (ветка ML).

Всё скачивается один раз в DATA_DIR/runtime/ и переиспользуется. Для каждого запуска собирается
отдельная папка: копия агентов + свой tools.py бэкенда (agent_overlay) + материалы команды.

Обновить кэш: python -m app.services.runtime --refresh
"""
import argparse
import json
import logging
import shutil
import threading
import time
from pathlib import Path

from app.config import get_settings
from app.services import github

log = logging.getLogger(__name__)

OVERLAY = Path(__file__).resolve().parent.parent / "agent_overlay"
_IGNORE = shutil.ignore_patterns("__pycache__", ".pytest_cache", ".env", "venv", ".venv", "logs",
                                 "work", "team", "board_state.json")
_lock = threading.Lock()


class RuntimeUnavailable(Exception):
    pass


def runtime_dir() -> Path:
    return get_settings().data_dir / "runtime"


def _marker(path: Path) -> Path:
    return path / ".trinity-source.json"


def _fetch(branch: str, prefix: str, target: Path, force: bool) -> Path:
    """Скачать папку ветки командного репозитория, если её ещё нет в кэше."""
    if target.is_dir() and _marker(target).exists() and not force:
        return target
    s = get_settings()
    try:
        n = github.download_tree(s.team_repo, branch, prefix, target, s.github_token or None)
    except github.GitHubError as e:
        if target.is_dir():
            log.warning("Обновить %s не удалось (%s), используется кэш", branch, e.message)
            return target
        raise RuntimeUnavailable(f"Не удалось скачать ветку {branch}: {e.message}") from e
    _marker(target).write_text(json.dumps({"repo": s.team_repo, "branch": branch, "files": n,
                                           "fetchedAt": time.time()}), encoding="utf-8")
    log.info("Скачано %s файлов из ветки %s", n, branch)
    return target


def agents_dir(force: bool = False) -> Path:
    s = get_settings()
    if s.agents_src:
        path = Path(s.agents_src).resolve()
        if not (path / "run.py").is_file():
            raise RuntimeUnavailable(f"В AGENTS_SRC нет run.py: {path}")
        return path
    with _lock:
        return _fetch(s.agents_branch, "agents/", runtime_dir() / "agents", force)


def kb_dir(force: bool = False) -> Path:
    with _lock:
        return _fetch(get_settings().kb_branch, "knowledge_base/", runtime_dir() / "team" / "kb", force)


def ml_dir(force: bool = False) -> Path:
    with _lock:
        return _fetch(get_settings().ml_branch, "", runtime_dir() / "team" / "ml", force)


def kb_fetched_at() -> float | None:
    m = _marker(runtime_dir() / "team" / "kb")
    return json.loads(m.read_text(encoding="utf-8"))["fetchedAt"] if m.exists() else None


def prepare_run_dir(run_dir: Path) -> Path:
    """Собрать папку запуска. Возвращает папку с run.py."""
    src = agents_dir()
    agents = run_dir / "agents"
    if run_dir.exists():
        shutil.rmtree(run_dir)
    shutil.copytree(src, agents, ignore=_IGNORE)
    shutil.copy2(OVERLAY / "tools.py", agents / "tools.py")
    # Пустой .env: python-dotenv агентов не должен подхватить .env бэкенда из родительских папок
    (agents / ".env").write_text("", encoding="utf-8")
    team = agents / "sandbox" / "team"
    for name, getter in (("kb", kb_dir), ("ml", ml_dir)):
        try:
            shutil.copytree(getter(), team / name, ignore=shutil.ignore_patterns(".trinity-source.json"))
        except RuntimeUnavailable as e:
            log.warning("%s", e)
    return agents


def main() -> None:
    parser = argparse.ArgumentParser(description="Кэш окружения агентов")
    parser.add_argument("--refresh", action="store_true", help="скачать заново агентов, базу знаний и ML-проект")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    for fn in (agents_dir, kb_dir, ml_dir):
        print(fn(force=args.refresh))
    # Снимок контрольных задач команды: если позже GitHub API будет недоступен, используется он
    print("Контрольных задач команды:", len(github.team_issues()))


if __name__ == "__main__":
    main()
