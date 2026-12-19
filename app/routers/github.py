from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.config import get_settings
from app.deps import current_user
from app.models import User
from app.security import decrypt
from app.services import github

router = APIRouter(prefix="/github", tags=["github"])


def gh_error(e: github.GitHubError) -> HTTPException:
    return HTTPException(e.status if e.status < 500 else status.HTTP_502_BAD_GATEWAY, e.message)


@router.get("/branches")
def branches(repo: str = Query(max_length=200), user: User = Depends(current_user)) -> list[str]:
    token = decrypt(user.gh_token_enc)
    if not token:
        raise HTTPException(status.HTTP_409_CONFLICT, "GitHub не подключён в настройках")
    if not github.valid_repo(repo):
        raise HTTPException(422, "Репозиторий указывается как owner/name")
    try:
        return github.list_branches(token, repo)
    except github.GitHubError as e:
        raise gh_error(e) from None


@router.get("/repos")
def repos(user: User = Depends(current_user)) -> list[dict]:
    token = decrypt(user.gh_token_enc)
    if not token:
        raise HTTPException(status.HTTP_409_CONFLICT, "GitHub не подключён в настройках")
    try:
        return github.list_repos(token)
    except github.GitHubError as e:
        raise gh_error(e) from None


@router.get("/issues")
def issues(repo: str | None = Query(default=None, max_length=200), user: User = Depends(current_user)) -> list[dict]:
    repo = repo or user.gh_repo or get_settings().team_repo
    if not github.valid_repo(repo):
        raise HTTPException(422, "Репозиторий указывается как owner/name")
    token = decrypt(user.gh_token_enc) or get_settings().github_token or None
    try:
        items = github.list_issues(repo, token)
    except github.GitHubError as e:
        raise gh_error(e) from None
    return [{k: i[k] for k in ("number", "title", "labels", "url", "state")} for i in items]
