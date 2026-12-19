"""Настройки сервиса из переменных окружения (и файла .env)."""
import secrets
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

VERSION = "0.1.0"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    data_dir: Path = Path("data")
    database_url: str = ""

    # Подпись JWT и (если не задан FERNET_KEY) шифрование секретов пользователей.
    secret_key: str = ""
    fernet_key: str = ""
    jwt_ttl_days: int = 7
    cookie_secure: bool = False
    cors_origins: str = "http://localhost:4200"

    # LLM сервера (тариф free)
    llm_base_url: str = ""
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    # Разрешить пользователям адреса LLM во внутренней сети (локальный Ollama/vLLM). На сервере — false.
    allow_private_llm_urls: bool = False

    # Материалы команды на GitHub
    team_repo: str = "null-0660/mtc_agents"
    # Контрольные задачи команды (Issues team_repo) сразу у нового пользователя. По умолчанию выключено:
    # доска начинается пустой, контрольные задачи загружаются кнопкой (POST /tasks/control).
    control_tasks: bool = False
    agents_branch: str = "LLM"
    kb_branch: str = "docs"
    ml_branch: str = "ML"
    github_token: str = ""  # только чтение командного репозитория, необязателен
    # Запись статусов и комментариев в Issues команды (нужно право Issues: write), необязателен.
    # Пользователь с подключённым GitHub пишет своим токеном.
    github_board_token: str = ""
    # Доска GitHub Projects: владелец (пользователь или организация) и номер проекта, необязательно
    github_project_owner: str = ""
    github_project_number: int = 0
    github_api_url: str = "https://api.github.com"
    github_raw_url: str = "https://raw.githubusercontent.com"
    # Ветки команды скачиваются через git clone (без лимита GitHub API), API — запасной путь
    github_git_url: str = "https://github.com"
    issues_cache_min: int = 30

    # Локальная папка с агентами вместо скачивания ветки LLM (разработка, тесты)
    agents_src: str = ""

    # Папка собранного фронтенда: если задана, сайт раздаётся тем же сервером, что и API
    web_dir: str = ""

    free_runs_per_day: int = 5
    max_concurrent_runs: int = 1
    run_timeout_min: int = 15
    code_timeout_sec: int = 120

    @property
    def db_url(self) -> str:
        url = self.database_url
        if not url:
            return f"sqlite:///{(self.data_dir / 'trinity.db').as_posix()}"
        # Хостинги выдают postgres:// или postgresql:// — драйвер psycopg 3 указывается явно
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        return url

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    def resolved_secret(self) -> str:
        """SECRET_KEY из окружения; если не задан — создаётся и хранится в DATA_DIR/secret.key."""
        if self.secret_key:
            return self.secret_key
        path = self.data_dir / "secret.key"
        if not path.exists():
            self.data_dir.mkdir(parents=True, exist_ok=True)
            path.write_text(secrets.token_urlsafe(48), encoding="utf-8")
        self.secret_key = path.read_text(encoding="utf-8").strip()
        return self.secret_key


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    s.data_dir = s.data_dir.resolve()
    s.data_dir.mkdir(parents=True, exist_ok=True)
    return s
