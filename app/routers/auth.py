from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import current_user
from app.models import User
from app.schemas import LoginIn, RegisterIn, UserOut, iso
from app.security import COOKIE_NAME, create_token, hash_password, verify_password
from app.services import github
from app.services.tasks import import_control_tasks

router = APIRouter(prefix="/auth", tags=["auth"])


def user_out(user: User) -> UserOut:
    return UserOut(id=user.id, name=user.name, email=user.email, plan=user.plan, created_at=iso(user.created_at))


def _set_cookie(response: Response, user: User) -> None:
    s = get_settings()
    response.set_cookie(COOKIE_NAME, create_token(user.id), max_age=s.jwt_ttl_days * 86400, httponly=True,
                        samesite="lax", secure=s.cookie_secure, path="/")


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED, response_model_by_alias=True)
def register(body: RegisterIn, response: Response, db: Session = Depends(get_db)) -> UserOut:
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с такой почтой уже зарегистрирован")
    user = User(name=body.name, email=email, password_hash=hash_password(body.password))
    db.add(user)
    db.flush()
    # Контрольные задачи команды; без GitHub регистрация всё равно проходит
    if get_settings().control_tasks:
        import_control_tasks(db, user, github.team_issues(), get_settings().team_repo)
    db.commit()
    _set_cookie(response, user)
    return user_out(user)


@router.post("/login", response_model=UserOut, response_model_by_alias=True)
def login(body: LoginIn, response: Response, db: Session = Depends(get_db)) -> UserOut:
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Неверная почта или пароль")
    _set_cookie(response, user)
    return user_out(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout() -> Response:
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    s = get_settings()
    response.delete_cookie(COOKIE_NAME, path="/", httponly=True, samesite="lax", secure=s.cookie_secure)
    return response


@router.get("/me", response_model=UserOut, response_model_by_alias=True)
def me(user: User = Depends(current_user)) -> UserOut:
    return user_out(user)
