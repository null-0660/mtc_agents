# Запуск всего TRINITY на своём компьютере одной командой: сайт и API по адресу http://localhost:8000.
# Нужны Python 3.12+, Node.js 24+ и Git. Запуск из корня ветки backend:
#   powershell -ExecutionPolicy Bypass -File scripts\start-local.ps1
# Ключи: впишите в файл .env (по образцу .env.example) или задайте позже на сайте: Настройки → Модель ИИ.
# Локальная модель (LM Studio, Ollama): на сайте Настройки → Модель ИИ → Свой ключ → кнопка «LM Studio».

param(
    [int]$Port = 8000,
    [string]$FrontendRef = "frontend",
    [switch]$SkipFrontend,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

# Git для Windows часто не в PATH — добавляем стандартный путь
if (-not (Get-Command git -ErrorAction SilentlyContinue) -and (Test-Path "C:\Program Files\Git\cmd")) {
    $env:Path += ";C:\Program Files\Git\cmd"
}
foreach ($tool in "python", "git") {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "Не найден $tool — установите его и запустите снова." }
}

# 1. Python-окружение
$Py = Join-Path $Root ".venv\Scripts\python.exe"
if (-not (Test-Path $Py)) {
    Write-Host "== Создаю окружение Python (.venv)"
    python -m venv .venv
}
Write-Host "== Устанавливаю зависимости"
& $Py -m pip install --quiet --disable-pip-version-check -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw "pip install завершился с ошибкой" }

# 2. Сайт из ветки frontend
$Src = Join-Path $Root "data\web-src"
$Web = Join-Path $Src "dist\trinity\browser"
if (-not $SkipFrontend -or -not (Test-Path (Join-Path $Web "index.html"))) {
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "Не найден Node.js (npm) — установите Node.js 24+." }
    if (Test-Path (Join-Path $Src ".git")) {
        Write-Host "== Обновляю сайт (ветка $FrontendRef)"
        git -C $Src fetch --depth 1 origin $FrontendRef
        git -C $Src reset --hard FETCH_HEAD
    } else {
        Write-Host "== Скачиваю сайт (ветка $FrontendRef)"
        git clone --depth 1 --branch $FrontendRef https://github.com/null-0660/mtc_agents.git $Src
    }
    Push-Location $Src
    try {
        npm ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { npm install --no-audit --no-fund }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "Сборка сайта завершилась с ошибкой" }
    } finally { Pop-Location }
    [IO.File]::WriteAllText((Join-Path $Web "config.json"), '{ "api": "http", "apiUrl": "/api/v1" }')
}

# Локально разрешаем модель на этом компьютере (LM Studio, Ollama) и cookie без HTTPS.
$env:DATA_DIR = Join-Path $Root "data"
$env:WEB_DIR = $Web
$env:ALLOW_PRIVATE_LLM_URLS = "true"
$env:COOKIE_SECURE = "false"
$env:CORS_ORIGINS = "http://localhost:$Port"
# Локальная модель думает дольше облачной — даём агенту до часа на задачу
if (-not $env:RUN_TIMEOUT_MIN) { $env:RUN_TIMEOUT_MIN = "60" }

# 3. Агенты, база знаний и ML-проект команды (один раз; обновить: python -m app.services.runtime --refresh)
if (-not (Test-Path (Join-Path $Root "data\runtime\agents\run.py"))) {
    Write-Host "== Скачиваю агентов и материалы команды"
    & $Py -m app.services.runtime --refresh
}

# 4. Запуск
$Url = "http://localhost:$Port"
Write-Host ""
Write-Host "TRINITY: $Url  (остановить — Ctrl+C)"
Write-Host "LM Studio: Developer → Start Server, затем на сайте Настройки → Модель ИИ → Свой ключ → «LM Studio»."
if (-not $NoBrowser) { Start-Job -ScriptBlock { param($u) Start-Sleep -Seconds 4; Start-Process $u } -ArgumentList $Url | Out-Null }
& $Py -m uvicorn app.main:app --host 127.0.0.1 --port $Port
