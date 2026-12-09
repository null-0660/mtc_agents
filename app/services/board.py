"""Доска GitHub: статусы и комментарии задач пишутся обратно в Issue, из которого задача создана.

Статусы — как в базе знаний (04_team_rules.md):
new → Todo, in_progress → In Progress, review → Готово к проверке, accepted → Done, rework → На доработку.

На Issue статус виден так:
- метка статуса (`in_progress`, `review`, `rework`), одна за раз; у `new` и `accepted` метки нет;
- `accepted` закрывает Issue (completed), любой другой статус открывает его снова;
- если задан проект GitHub (GITHUB_PROJECT_OWNER + GITHUB_PROJECT_NUMBER), меняется и колонка Status на доске проекта.

Запись идёт в фоне, по порядку, и не мешает работе сайта: ошибки GitHub только пишутся в лог.
"""
import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from app.config import get_settings
from app.models import Task, User
from app.security import decrypt
from app.services import github

log = logging.getLogger(__name__)

STATUS_LABELS = {"in_progress": "in_progress", "review": "review", "rework": "rework"}
LABEL_STYLE = {
    "in_progress": ("1d76db", "Агент работает над задачей"),
    "review": ("fbca04", "Готово к проверке человеком"),
    "rework": ("d93f0b", "Возвращено на доработку"),
}
# Названия колонок проекта, которые соответствуют статусу (без учёта регистра)
PROJECT_COLUMNS = {
    "new": ("todo", "to do", "new", "backlog"),
    "in_progress": ("in progress", "in_progress", "в работе"),
    "review": ("in review", "review", "готово к проверке", "на проверке"),
    "accepted": ("done", "accepted", "готово", "принято"),
    "rework": ("на доработку", "rework", "доработка"),
}

_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="board")


@dataclass(frozen=True)
class BoardJob:
    repo: str
    number: int
    tokens: tuple[str, ...]
    status: str | None
    comment: str | None


def board_tokens(user: User | None) -> tuple[str, ...]:
    """Сначала токен пользователя (если он подключил GitHub), затем токен сервера для доски команды."""
    found = [decrypt(user.gh_token_enc) if user is not None else None, get_settings().github_board_token]
    return tuple(dict.fromkeys(t for t in found if t))


def sync(task: Task, user: User | None, *, status: str | None = None, comment: str | None = None,
         by: str | None = None) -> None:
    """Ставит в очередь запись статуса и/или комментария в Issue задачи. Без Issue или токена — ничего."""
    if not (task.source_repo and task.source_number) or not (status or comment):
        return
    tokens = board_tokens(user)
    if not tokens:
        return
    text = f"**{by}** · TRINITY\n\n{comment.strip()}" if comment and by else comment
    _executor.submit(_run, BoardJob(task.source_repo, task.source_number, tokens, status, text))


def wait() -> None:
    """Дождаться записи всего, что уже в очереди (тесты, остановка сервиса)."""
    _executor.submit(lambda: None).result()


def _run(job: BoardJob) -> None:
    """Пробует токены по очереди: у пользователя может не быть прав на запись в репозиторий команды."""
    for i, token in enumerate(job.tokens):
        try:
            apply(job, token)
            return
        except github.GitHubError as e:
            if e.status in (400, 403, 404) and i + 1 < len(job.tokens):
                continue
            log.warning("Доска GitHub %s#%s: %s", job.repo, job.number, e.message)
            return
        except Exception:  # noqa: BLE001 — фоновая запись не должна падать
            log.exception("Доска GitHub %s#%s: ошибка", job.repo, job.number)
            return


def apply(job: BoardJob, token: str) -> None:
    base = f"/repos/{job.repo}/issues/{job.number}"
    if job.status:
        # Сначала действия, требующие прав на запись: без прав комментарий не уйдёт дважды
        _set_labels(job, token, base)
        state = {"state": "closed", "state_reason": "completed"} if job.status == "accepted" else {"state": "open"}
        _check(github.request("PATCH", base, token, json=state))
    if job.comment:
        _check(github.request("POST", f"{base}/comments", token, json={"body": job.comment[:60000]}))
    if job.status:
        _set_project_status(job, token)


def _check(r) -> dict:
    if r.status_code >= 400:
        raise github.GitHubError(f"GitHub вернул {r.status_code}: {r.text[:200]}", r.status_code)
    return r.json() if r.content else {}


def _set_labels(job: BoardJob, token: str, base: str) -> None:
    issue = _check(github.request("GET", base, token))
    current = {lb["name"] for lb in issue.get("labels", [])}
    wanted = STATUS_LABELS.get(job.status)
    for name in current & set(STATUS_LABELS.values()) - {wanted}:
        _check(github.request("DELETE", f"{base}/labels/{name}", token))
    if wanted and wanted not in current:
        _ensure_label(job, token, wanted)
        _check(github.request("POST", f"{base}/labels", token, json={"labels": [wanted]}))


def _ensure_label(job: BoardJob, token: str, name: str) -> None:
    r = github.request("GET", f"/repos/{job.repo}/labels/{name}", token)
    if r.status_code == 404:
        color, description = LABEL_STYLE[name]
        r = github.request("POST", f"/repos/{job.repo}/labels", token,
                           json={"name": name, "color": color, "description": description})
        if r.status_code not in (201, 422):  # 422 — метку уже создали параллельно
            _check(r)


# ----- Доска проекта (GitHub Projects) -----

def _graphql(token: str, query: str, variables: dict) -> dict:
    data = _check(github.request("POST", "/graphql", token, json={"query": query, "variables": variables}))
    if data.get("errors"):
        raise github.GitHubError(f"GitHub GraphQL: {data['errors'][0].get('message', 'ошибка')}")
    return data["data"]


_PROJECT_Q = """
query($owner: String!, $number: Int!) {
  %s(login: $owner) {
    projectV2(number: $number) {
      id
      field(name: "Status") { ... on ProjectV2SingleSelectField { id options { id name } } }
    }
  }
}
"""
_ITEM_Q = """
query($repo: String!, $owner: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    issue(number: $number) { id projectItems(first: 20) { nodes { id project { id } } } }
  }
}
"""
_ADD_M = "mutation($p: ID!, $c: ID!) { addProjectV2ItemById(input: {projectId: $p, contentId: $c}) { item { id } } }"
_SET_M = """
mutation($p: ID!, $i: ID!, $f: ID!, $o: String!) {
  updateProjectV2ItemFieldValue(input: {projectId: $p, itemId: $i, fieldId: $f, value: {singleSelectOptionId: $o}}) {
    projectV2Item { id }
  }
}
"""


def _find_project(token: str, owner: str, number: int) -> dict | None:
    """Проект ищется у пользователя, затем у организации (кто владелец, заранее неизвестно)."""
    for kind in ("user", "organization"):
        try:
            data = _graphql(token, _PROJECT_Q % kind, {"owner": owner, "number": number})
        except github.GitHubError:
            continue
        project = (data.get(kind) or {}).get("projectV2")
        if project:
            return project
    return None


def _set_project_status(job: BoardJob, token: str) -> None:
    s = get_settings()
    if not (s.github_project_owner and s.github_project_number):
        return
    project = _find_project(token, s.github_project_owner, s.github_project_number)
    if not project or not project.get("field"):
        raise github.GitHubError("Проект GitHub или его поле Status не найдены")
    names = PROJECT_COLUMNS.get(job.status, ())
    option = next((o for o in project["field"]["options"] if o["name"].strip().lower() in names), None)
    if option is None:
        log.info("В проекте нет колонки для статуса %s", job.status)
        return
    owner, repo = job.repo.split("/", 1)
    issue = _graphql(token, _ITEM_Q, {"owner": owner, "repo": repo, "number": job.number})["repository"]["issue"]
    item = next((n["id"] for n in issue["projectItems"]["nodes"] if n["project"]["id"] == project["id"]), None)
    if item is None:
        item = _graphql(token, _ADD_M, {"p": project["id"], "c": issue["id"]})["addProjectV2ItemById"]["item"]["id"]
    _graphql(token, _SET_M, {"p": project["id"], "i": item, "f": project["field"]["id"], "o": option["id"]})
