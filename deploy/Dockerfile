# syntax=docker/dockerfile:1
# Один образ для хостинга: сайт (ветка frontend) и API на одном адресе.
# Сборка из корня ветки backend: docker build -f deploy/Dockerfile .

# 1. Фронтенд из ветки frontend
FROM node:24-alpine AS web
ARG FRONTEND_REPO=https://github.com/null-0660/mtc_agents.git
ARG FRONTEND_REF=frontend
RUN apk add --no-cache git
WORKDIR /web
RUN git clone --depth 1 --branch "$FRONTEND_REF" "$FRONTEND_REPO" .
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
RUN npm run build \
 && printf '{ "api": "http", "apiUrl": "/api/v1" }\n' > dist/trinity/browser/config.json

# 2. API + раздача сайта
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DATA_DIR=/data \
    WEB_DIR=/srv/web \
    COOKIE_SECURE=true \
    PORT=8000

# git — ветки команды скачиваются через git clone, без лимита запросов GitHub API
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates  && rm -rf /var/lib/apt/lists/*

WORKDIR /srv
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY app ./app
COPY --from=web /web/dist/trinity/browser ./web

RUN useradd --create-home --uid 1000 trinity && mkdir -p /data && chown trinity:trinity /data
USER trinity

# Агенты (ветка LLM), база знаний (docs), ML-проект (ML) и задачи команды попадают в образ при сборке:
# сайт работает сразу, даже если GitHub недоступен. Обновить — пересобрать без кэша (Clear build cache & deploy).
ARG TEAM_SNAPSHOT=1
RUN python -m app.services.runtime --refresh || echo "Материалы команды будут скачаны при первом запуске"

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ[\"PORT\"]}/api/v1/health')"
CMD uvicorn app.main:app --host 0.0.0.0 --port "$PORT" --proxy-headers --forwarded-allow-ips '*'
