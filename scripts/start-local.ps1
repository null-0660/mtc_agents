# Запуск всего TRINITY на своём компьютере одной командой: сайт и API по адресу http://localhost:8000.
# Нужны Python 3.12+, Node.js 24+ и Git. Запуск из корня ветки backend:
#   powershell -ExecutionPolicy Bypass -File scripts\start-local.ps1
# Проще всего — двойной щелчок по TRINITY.cmd в корне ветки.
# Модель: TRINITY сам включит сервер LM Studio или запустит Ollama и выберет модель с поддержкой инструментов,
# на сайте ничего настраивать не нужно. Облачный ключ можно вписать в .env (по образцу .env.example).

param(
    [int]$Port = 8000,
    [string]$FrontendRef = "frontend",
    [switch]$SkipFrontend,
    [switch]$NoBrowser,
    # Обновить агентов (ветка LLM), базу знаний (docs) и ML-проект (ML) — так делает повторный запуск установщика
    [switch]$Refresh
)

# Ошибки программ (git, npm, pip) проверяются по коду выхода: их сообщения в stderr — не повод останавливаться
$ErrorActionPreference = "Continue"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$Url = "http://localhost:$Port"
# Проверка сервера — по 127.0.0.1: localhost в PowerShell сначала пробует IPv6 и не укладывается в таймаут
$Health = "http://127.0.0.1:$Port/api/v1/health"

# Открыть TRINITY отдельным окном, как приложение (Edge или Chrome в режиме --app), иначе — в браузере
$OpenWindow = {
    param($u)
    $browsers = @(
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    )
    $b = $browsers | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
    if ($b) { Start-Process $b "--app=$u" } else { Start-Process $u }
}

# TRINITY уже запущен — просто открываем окно
try {
    Invoke-RestMethod -Uri "$Health" -TimeoutSec 3 | Out-Null
    if (-not $NoBrowser) { & $OpenWindow $Url }
    Write-Host "TRINITY уже работает: $Url"
    exit 0
} catch { }

# Git для Windows часто не в PATH — добавляем стандартный путь
if (-not (Get-Command git -ErrorAction SilentlyContinue) -and (Test-Path "C:\Program Files\Git\cmd")) {
    $env:Path += ";C:\Program Files\Git\cmd"
}
$Need = @{ python = "Python.Python.3.12"; git = "Git.Git"; npm = "OpenJS.NodeJS.LTS" }
$Missing = @($Need.Keys | Where-Object { -not (Get-Command $_ -ErrorAction SilentlyContinue) })
if ($Missing.Count) {
    Write-Host "Не хватает программ. Установите их (команды ниже), закройте окно и запустите TRINITY снова:" -ForegroundColor Yellow
    foreach ($t in $Missing) { Write-Host "  winget install --id $($Need[$t]) -e" }
    throw "Не найдено: $($Missing -join ', ')"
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
        if ($LASTEXITCODE -ne 0) { throw "Не удалось скачать сайт" }
        git -C $Src reset --hard FETCH_HEAD
    } else {
        Write-Host "== Скачиваю сайт (ветка $FrontendRef)"
        git clone --depth 1 --branch $FrontendRef https://github.com/null-0660/mtc_agents.git $Src
        if ($LASTEXITCODE -ne 0) { throw "Не удалось скачать сайт" }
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
$env:CONTROL_TASKS = "false"  # доска начинается пустой, задачи из GitHub — импортом
$env:CORS_ORIGINS = "http://localhost:$Port"
# Локальная модель думает дольше облачной — даём агенту до часа на задачу
if (-not $env:RUN_TIMEOUT_MIN) { $env:RUN_TIMEOUT_MIN = "60" }

# 3. Агенты, база знаний и ML-проект команды: при первом запуске и с -Refresh
$HaveRuntime = Test-Path (Join-Path $Root "data\runtime\agents\run.py")
if (-not $HaveRuntime -or $Refresh) {
    Write-Host "== $(if ($HaveRuntime) { 'Обновляю' } else { 'Скачиваю' }) агентов, базу знаний и ML-проект"
    & $Py -m app.services.runtime --refresh
    if ($LASTEXITCODE -ne 0) {
        if (-not $HaveRuntime) { throw "Не удалось скачать агентов и материалы команды" }
        Write-Host "Не удалось обновить (нет интернета?) — работаю на прежней версии." -ForegroundColor Yellow
    }
}

# 4. Запуск
Write-Host ""
Write-Host "TRINITY: $Url  (остановить — закройте это окно или Ctrl+C)"
function Test-Url([string]$u) { try { Invoke-RestMethod -Uri $u -TimeoutSec 2 | Out-Null; return $true } catch { return $false } }
$LmsUp = Test-Url "http://127.0.0.1:1234/v1/models"
$OllamaUp = Test-Url "http://127.0.0.1:11434/api/tags"
# LM Studio установлен, но сервер выключен — включаем сами (модель загрузится при первом запросе)
$Lms = Join-Path $env:USERPROFILE ".lmstudio\bin\lms.exe"
if (-not $LmsUp -and -not $OllamaUp -and (Test-Path $Lms)) {
    Write-Host "== Включаю сервер LM Studio"
    & $Lms server start 2>&1 | Out-Null
    $LmsUp = Test-Url "http://127.0.0.1:1234/v1/models"
}
# Ollama установлена, но не запущена — запускаем в фоне
$OllamaExe = (Get-Command ollama -ErrorAction SilentlyContinue).Source
if (-not $LmsUp -and -not $OllamaUp -and $OllamaExe) {
    Write-Host "== Запускаю Ollama"
    Start-Process $OllamaExe "serve" -WindowStyle Hidden
    Start-Sleep -Seconds 3
    $OllamaUp = Test-Url "http://127.0.0.1:11434/api/tags"
}
if ($LmsUp -or $OllamaUp) {
    $Found = if ($LmsUp) { "LM Studio" } else { "Ollama" }
    Write-Host "Модель: найден $Found — TRINITY сам выберет модель с поддержкой инструментов." -ForegroundColor Green
    Write-Host "Какая модель выбрана и всё ли в порядке — на сайте: Настройки → Модель ИИ." -ForegroundColor Green
} else {
    Write-Host "Модель пока не найдена. Установите LM Studio (lmstudio.ai) или Ollama (ollama.com) и скачайте" -ForegroundColor Yellow
    Write-Host "модель с поддержкой инструментов, например qwen3-8b. TRINITY подхватит её сам." -ForegroundColor Yellow
}
if (-not $NoBrowser) {
    # Окно открывается, как только сервер ответит (первый запуск — дольше)
    Start-Job -ArgumentList $Url, $Health, $OpenWindow.ToString() -ScriptBlock {
        param($u, $health, $open)
        for ($i = 0; $i -lt 120; $i++) {
            try { Invoke-RestMethod -Uri $health -TimeoutSec 3 | Out-Null; break } catch { Start-Sleep -Seconds 1 }
        }
        & ([scriptblock]::Create($open)) $u
    } | Out-Null
}
& $Py -m uvicorn app.main:app --host 127.0.0.1 --port $Port
