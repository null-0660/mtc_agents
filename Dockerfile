# syntax=docker/dockerfile:1

# 1. Сборка
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
COPY . .
RUN npm run build

# 2. Раздача через nginx
FROM nginx:1.27-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/40-trinity-config.sh /docker-entrypoint.d/40-trinity-config.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/40-trinity-config.sh \
 && chmod +x /docker-entrypoint.d/40-trinity-config.sh \
 && mkdir -p /etc/nginx/trinity
COPY --from=build /app/dist/trinity/browser /usr/share/nginx/html

ENV TRINITY_API=local \
    TRINITY_API_URL=/api/v1 \
    API_UPSTREAM=

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz || exit 1
