"""Клиент GitHub REST API: пользователь, репозитории, Issues, загрузка файлов ветки."""
import json
import logging
import os
import re
import shutil
import stat
import sys
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import quote

import httpx

from app.config import get_settings

log = logging.getLogger(__name__)

AGENT_LABELS = ("quality", "de", "ml")
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
_cache_lock = threading.Lock()


class GitHubError(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.message, self.status = message, status


def valid_repo(repo: str | None) -> bool:
    return bool(repo and REPO_RE.match(repo))


def _headers(token: str | None) -> dict[str, str]:
    h = {"Accept": "application/vnd.github+json", "User-Agent": "trinity-backend",
         "X-GitHub-Api-Version": "2022-11-28"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    return h


def request(method: str, path: str, token: str | None = None, **kwargs) -> httpx.Response:
    url = get_settings().github_api_url.rstrip("/") + path
    try:
        r = httpx.request(method, url, headers=_headers(token), timeout=20, **kwargs)
    except httpx.HTTPError as e:
        raise GitHubError("GitHub недоступен, попробуйте позже") from e
    if r.status_code == 401:
        raise GitHubError("GitHub отклонил токен: проверьте, что он действителен", 400)
    if r.status_code in (403, 429) and r.headers.get("x-ratelimit-remaining") == "0":
        raise GitHubError("Исчерпан лимит запросов к GitHub, попробуйте позже", 503)
    return r


def _json(r: httpx.Response, not_found: str):
    if r.status_code == 404:
        raise GitHubError(not_found, 404)
    if r.status_code >= 400:
        raise GitHubError(f"GitHub вернул ошибку {r.status_code}")
    return r.json()


def get_user(token: str) -> str:
    """Логин владельца токена."""
    return _json(request("GET", "/user", token), "Пользователь GitHub не найден")["login"]


def get_repo(token: str | None, repo: str) -> dict:
    return _json(request("GET", f"/repos/{repo}", token), f"Репозиторий {repo} не найден или нет доступа")


def list_repos(token: str) -> list[dict]:
    data = _json(request("GET", "/user/repos", token, params={"per_page": 100, "sort": "updated"}),
                 "Репозитории не найдены")
    return [{"fullName": r["full_name"], "private": r["private"], "defaultBranch": r["default_branch"]}
            for r in data]


def list_branches(token: str, repo: str) -> list[str]:
    data = _json(request("GET", f"/repos/{repo}/branches", token, params={"per_page": 100}),
                 f"Ветки репозитория {repo} не найдены")
    return [b["name"] for b in data]


def _issue_label(labels: list[str]) -> str | None:
    return next((lb for lb in labels if lb in AGENT_LABELS), None)


def _issue_body(repo: str, issue: dict, token: str | None) -> str:
    """Описание Issue; если оно пустое — первый комментарий автора (так оформлены часть задач)."""
    body = (issue.get("body") or "").strip()
    if body or not issue.get("comments"):
        return body
    r = request("GET", f"/repos/{repo}/issues/{issue['number']}/comments", token)
    if r.status_code != 200:
        return ""
    author = issue.get("user", {}).get("login")
    for c in r.json():
        if c.get("user", {}).get("login") == author and c.get("body"):
            return c["body"].strip()
    return ""


def _issue_dict(repo: str, issue: dict, token: str | None, with_body: bool) -> dict:
    labels = [lb["name"] for lb in issue.get("labels", [])]
    out = {"number": issue["number"], "title": issue["title"], "labels": labels,
           "url": issue.get("html_url"), "state": issue.get("state", "open"), "label": _issue_label(labels)}
    if with_body:
        out["body"] = _issue_body(repo, issue, token)
    return out


def list_issues(repo: str, token: str | None = None, with_body: bool = False) -> list[dict]:
    """Открытые Issues репозитория (без pull request), по возрастанию номера."""
    r = request("GET", f"/repos/{repo}/issues", token,
                params={"state": "open", "per_page": 100, "sort": "created", "direction": "asc"})
    data = _json(r, f"Репозиторий {repo} не найден или нет доступа")
    return [_issue_dict(repo, i, token, with_body) for i in data if "pull_request" not in i]


def get_issue(repo: str, number: int, token: str | None = None) -> dict:
    data = _json(request("GET", f"/repos/{repo}/issues/{number}", token), f"Issue #{number} не найден в {repo}")
    if "pull_request" in data:
        raise GitHubError(f"#{number} — это pull request, а не задача", 400)
    return _issue_dict(repo, data, token, with_body=True)


def create_issue(token: str, repo: str, title: str, body: str, labels: list[str]) -> dict:
    r = request("POST", f"/repos/{repo}/issues", token, json={"title": title, "body": body, "labels": labels})
    data = _json(r, f"Репозиторий {repo} не найден или нет доступа")
    return {"number": data["number"], "url": data["html_url"]}


def team_issues() -> list[dict]:
    """Контрольные задачи команды (открытые Issues с метками агентов) с кэшем на диске.

    При недоступности GitHub возвращается последний кэш (или пустой список).
    """
    s = get_settings()
    path: Path = s.data_dir / "cache" / f"issues-{s.team_repo.replace('/', '__')}.json"
    with _cache_lock:
        cached = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
        if cached and time.time() - cached["fetchedAt"] < s.issues_cache_min * 60:
            return cached["issues"]
        try:
            issues = [i for i in list_issues(s.team_repo, s.github_token or None, with_body=True) if i["label"]]
        except GitHubError as e:
            log.warning("Не удалось получить задачи команды: %s", e.message)
            return cached["issues"] if cached else []
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"fetchedAt": time.time(), "issues": issues}, ensure_ascii=False),
                        encoding="utf-8")
        return issues


def download_tree(repo: str, branch: str, prefix: str, target: Path, token: str | None = None) -> int:
    """Скачать файлы ветки из папки prefix в target: git clone, а если git недоступен — API дерева и raw-файлы."""
    if shutil.which("git"):
        try:
            return _clone_tree(repo, branch, prefix, target)
        except GitHubError as e:
            log.warning("git clone %s@%s: %s — пробую GitHub API", repo, branch, e.message)
    return _api_tree(repo, branch, prefix, target, token)


def _rmtree(path: Path) -> None:
    """Удаляет папку целиком. На Windows файлы .git только для чтения — снимаем атрибут и пробуем снова."""
    def force(func, p, _exc):
        os.chmod(p, stat.S_IWRITE)
        func(p)

    if sys.version_info >= (3, 12):
        shutil.rmtree(path, onexc=force)
    else:  # pragma: no cover
        shutil.rmtree(path, onerror=force)


def _clone_tree(repo: str, branch: str, prefix: str, target: Path) -> int:
    url = f"{get_settings().github_git_url.rstrip('/')}/{repo}.git"
    with tempfile.TemporaryDirectory(prefix="trinity-clone-") as tmpdir:
        checkout = Path(tmpdir) / "repo"
        try:
            subprocess.run(["git", "clone", "--depth", "1", "--single-branch", "--branch", branch, url, str(checkout)],
                           check=True, capture_output=True, timeout=180,
                           env={**os.environ, "GIT_TERMINAL_PROMPT": "0"})
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired, OSError) as e:
            raise GitHubError(f"Не удалось клонировать ветку {branch}") from e
        source = checkout / prefix.rstrip("/") if prefix else checkout
        if not source.is_dir():
            raise GitHubError(f"В ветке {branch} нет папки {prefix}")
        if (source / ".git").exists():
            _rmtree(source / ".git")
        files = sum(1 for f in source.rglob("*") if f.is_file())
        if not files:
            raise GitHubError(f"В ветке {branch} нет файлов в {prefix or 'корне'}")
        tmp = target.with_name(target.name + ".tmp")
        if tmp.exists():
            _rmtree(tmp)
        shutil.copytree(source, tmp, ignore=shutil.ignore_patterns(".git"))
    if target.exists():
        _rmtree(target)
    tmp.rename(target)
    return files


def _api_tree(repo: str, branch: str, prefix: str, target: Path, token: str | None = None) -> int:
    s = get_settings()
    r = request("GET", f"/repos/{repo}/git/trees/{quote(branch, safe='')}", token, params={"recursive": "1"})
    tree = _json(r, f"Ветка {branch} не найдена в {repo}")
    files = [i["path"] for i in tree["tree"] if i["type"] == "blob" and i["path"].startswith(prefix)]
    if not files:
        raise GitHubError(f"В ветке {branch} нет файлов в {prefix or 'корне'}")
    tmp = target.with_name(target.name + ".tmp")
    if tmp.exists():
        _rmtree(tmp)
    with httpx.Client(timeout=60, headers={"User-Agent": "trinity-backend"}) as client:
        for path in files:
            url = f"{s.github_raw_url.rstrip('/')}/{repo}/{quote(branch, safe='')}/{quote(path)}"
            try:
                resp = client.get(url)
                resp.raise_for_status()
            except httpx.HTTPError as e:
                raise GitHubError(f"Не удалось скачать {path} из ветки {branch}") from e
            dest = tmp / path[len(prefix):]
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(resp.content)
    if target.exists():
        _rmtree(target)
    tmp.rename(target)
    return len(files)
