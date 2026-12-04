#!/bin/sh
# Конфиг фронтенда из переменных окружения — без пересборки образа.
set -eu

HTML=/usr/share/nginx/html
API_CONF=/etc/nginx/trinity/api.conf

cat > "$HTML/config.json" <<JSON
{ "api": "${TRINITY_API:-local}", "apiUrl": "${TRINITY_API_URL:-/api/v1}" }
JSON

if [ -n "${API_UPSTREAM:-}" ]; then
  cat > "$API_CONF" <<'NGINX'
location /api/ {
  proxy_pass __UPSTREAM__;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header Connection "";
  proxy_buffering off;
  proxy_read_timeout 1h;
}
NGINX
  sed -i "s|__UPSTREAM__|${API_UPSTREAM}|" "$API_CONF"
  echo "trinity: /api/ -> ${API_UPSTREAM}"
else
  : > "$API_CONF"
fi
echo "trinity: api=${TRINITY_API:-local}"
