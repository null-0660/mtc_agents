import re

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import current_user
from app.models import User
from app.schemas import (
    GithubSettingsIn,
    GithubSettingsOut,
    LlmSettingsIn,
    LlmSettingsOut,
    LlmTestOut,
    PlanOut,
    SettingsOut,
)
from app.security import decrypt, encrypt
from app.services import github, quota
from app.services.net import UnsafeUrl, check_public_url
from app.services.server_llm import detect_local_model, local_model_problem, server_llm

router = APIRouter(prefix="/settings", tags=["settings"])


def settings_out(db: Session, user: User) -> SettingsOut:
    s = get_settings()
    own = user.llm_mode == "own"
    _, server_key, server_model = server_llm()
    local = None if s.llm_api_key else detect_local_model()
    return SettingsOut(
        llm=LlmSettingsOut(mode=user.llm_mode, base_url=user.llm_base_url if own else None,
                           model=(user.llm_model or s.llm_model) if own else server_model,
                           has_key=bool(user.llm_key_enc) if own else bool(server_key),
                           local_models=s.allow_private_llm_urls, server_local=local[0] if local else None,
                           local_problem=local_model_problem() if s.allow_private_llm_urls else None),
        github=GithubSettingsOut(connected=bool(user.gh_token_enc), login=user.gh_login, repo=user.gh_repo,
                                  branch=user.gh_branch),
        plan=PlanOut(name=user.plan, runs_used_today=quota.runs_used_today(db, user),
                     runs_limit=quota.runs_limit(user)),
    )


@router.get("", response_model=SettingsOut, response_model_by_alias=True)
def get_user_settings(user: User = Depends(current_user), db: Session = Depends(get_db)) -> SettingsOut:
    return settings_out(db, user)


@router.put("/llm", response_model=SettingsOut, response_model_by_alias=True)
def put_llm(body: LlmSettingsIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> SettingsOut:
    if body.mode == "server":
        user.llm_mode = "server"
    else:
        if body.base_url:
            try:
                check_public_url(body.base_url)
            except UnsafeUrl as e:
                raise HTTPException(422, str(e)) from None
        if not body.api_key and not user.llm_key_enc:
            raise HTTPException(422, "Укажите ключ API")
        if not (body.model or user.llm_model):
            raise HTTPException(422, "Укажите модель")
        user.llm_mode = "own"
        user.llm_base_url = body.base_url or None
        user.llm_model = body.model or user.llm_model
        if body.api_key:
            user.llm_key_enc = encrypt(body.api_key.strip())
    db.commit()
    return settings_out(db, user)


@router.post("/llm/test", response_model=LlmTestOut, response_model_by_alias=True)
def test_llm(user: User = Depends(current_user)) -> LlmTestOut:
    """Короткий запрос chat/completions к выбранной модели."""
    s = get_settings()
    if user.llm_mode == "own":
        base, key, model = user.llm_base_url, decrypt(user.llm_key_enc), user.llm_model or s.llm_model
    else:
        base, key, model = server_llm()
    if not key:
        message = ((local_model_problem() or "Модель не найдена")
                   if s.allow_private_llm_urls and user.llm_mode != "own" else "Ключ API не задан")
        return LlmTestOut(ok=False, model=model, message=message)
    url = (base or "https://api.openai.com/v1").rstrip("/") + "/chat/completions"
    if user.llm_mode == "own":
        try:
            check_public_url(url)
        except UnsafeUrl as e:
            return LlmTestOut(ok=False, model=model, message=str(e))
    try:
        r = httpx.post(url, headers={"Authorization": f"Bearer {key}"}, timeout=120 if s.allow_private_llm_urls else 30,
                       json={"model": model, "messages": [{"role": "user", "content": "Ответь одним словом: готов"}],
                             "max_tokens": 5})
    except httpx.HTTPError:
        return LlmTestOut(ok=False, model=model, message="Не удалось подключиться к API модели")
    if r.status_code != 200:
        return LlmTestOut(ok=False, model=model, message=f"API модели вернул ошибку {r.status_code}")
    try:
        answer = r.json()["choices"][0]["message"]["content"] or ""
    except (ValueError, KeyError, IndexError):
        return LlmTestOut(ok=False, model=model, message="API модели вернул ответ в неожиданном формате")
    answer = answer.strip()[:100]
    return LlmTestOut(ok=True, model=model, message=f"Модель отвечает: {answer}" if answer else "Модель отвечает")


@router.put("/github", response_model=SettingsOut, response_model_by_alias=True)
def put_github(body: GithubSettingsIn, user: User = Depends(current_user),
               db: Session = Depends(get_db)) -> SettingsOut:
    """Первое подключение — с токеном; потом можно менять только репозиторий (проверяется сохранённым токеном)."""
    new_token = (body.token or "").strip()
    token = new_token or decrypt(user.gh_token_enc)
    if not token:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Укажите токен GitHub: аккаунт ещё не подключён")
    if body.repo and not github.valid_repo(body.repo):
        raise HTTPException(422, "Репозиторий указывается как owner/name")
    branch = (body.branch or "").strip() or None
    if branch and not re.fullmatch(r"[A-Za-z0-9._/-]{1,200}", branch):
        raise HTTPException(422, "Название ветки: латиница, цифры, точка, дефис, косая черта")
    try:
        login = github.get_user(token) if new_token else user.gh_login
        if body.repo:
            github.get_repo(token, body.repo)
    except github.GitHubError as e:
        raise HTTPException(e.status if e.status < 500 else status.HTTP_502_BAD_GATEWAY, e.message) from None
    if new_token:
        user.gh_token_enc, user.gh_login = encrypt(new_token), login
    user.gh_repo = body.repo or (None if new_token else user.gh_repo)
    user.gh_branch = branch
    db.commit()
    return settings_out(db, user)


@router.delete("/github", response_model=SettingsOut, response_model_by_alias=True)
def delete_github(user: User = Depends(current_user), db: Session = Depends(get_db)) -> SettingsOut:
    user.gh_token_enc = user.gh_login = user.gh_repo = user.gh_branch = None
    db.commit()
    return settings_out(db, user)
