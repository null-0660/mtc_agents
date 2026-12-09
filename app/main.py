"""TRINITY API: задачи, запуск агентов, live-обновления, настройки пользователя."""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app import db
from app.config import VERSION, get_settings
from app.routers import agents, auth, github, health, knowledge, settings, stream, tasks
from app.services.runner import recover_interrupted, runner

API_PREFIX = "/api/v1"
log = logging.getLogger("trinity")

_FIELD_NAMES = {"email": "почта", "password": "пароль", "name": "имя", "title": "название",
                "comment": "комментарий", "text": "текст", "token": "токен"}


@asynccontextmanager
async def lifespan(_: FastAPI):
    s = get_settings()
    s.resolved_secret()
    db.configure(s.db_url)
    if n := recover_interrupted():
        log.warning("Прерванных запусков после перезапуска: %s", n)
    runner.start()
    yield
    runner.stop()


def _validation_detail(exc: RequestValidationError) -> str:
    err = exc.errors()[0] if exc.errors() else {}
    field = next((str(x) for x in reversed(err.get("loc", ())) if isinstance(x, str) and x != "body"), "")
    name = _FIELD_NAMES.get(field, field)
    kind = err.get("type", "")
    if kind == "json_invalid":
        return "Некорректный JSON в теле запроса"
    if kind == "string_too_short" and field == "password":
        return "Пароль должен быть не короче 8 символов"
    if kind in ("string_too_short", "missing"):
        return f"Не заполнено поле «{name}»" if name else "Не заполнены обязательные поля"
    if kind == "string_too_long":
        return f"Слишком длинное значение поля «{name}»"
    if field == "email":
        return "Некорректный адрес почты"
    return f"Некорректное значение поля «{name}»" if name else "Некорректный запрос"


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(title="TRINITY API", version=VERSION, lifespan=lifespan,
                  docs_url=f"{API_PREFIX}/docs", openapi_url=f"{API_PREFIX}/openapi.json", redoc_url=None)
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_list, allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
                       allow_headers=["Content-Type", "X-Trinity-Author-Id", "X-Trinity-Author-Name"])

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse({"detail": _validation_detail(exc)}, status_code=422)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        detail = exc.detail
        if exc.status_code == 404 and detail == "Not Found":
            detail = "Не найдено"
        elif exc.status_code == 400 and detail == "There was an error parsing the body":
            detail = "Некорректный JSON в теле запроса"
        elif exc.status_code == 405:
            detail = "Метод не поддерживается"
        return JSONResponse({"detail": detail}, status_code=exc.status_code, headers=exc.headers)

    # /tasks/stream подключается раньше /tasks/{id}
    for r in (health, auth, settings, github, stream, tasks, agents, knowledge):
        app.include_router(r.router, prefix=API_PREFIX)
    return app


logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
app = create_app()
