# Установка TRINITY на компьютер (Windows 10/11).
# Ставит недостающие программы (Python, Node.js, Git — с вашего согласия), скачивает TRINITY в папку
# %USERPROFILE%\TRINITY, создаёт ярлык «TRINITY» на рабочем столе и в меню «Пуск» и запускает его.
# Повторный запуск обновляет TRINITY, агентов, базу знаний и ML-проект до последней версии.
# Удаление: удалить папку %USERPROFILE%\TRINITY и ярлыки «TRINITY».

# Ошибки программ (git, npm, winget) проверяются по коду выхода: их сообщения в stderr — не повод останавливаться
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

# Для проверки установщика можно переопределить: TRINITY_REPO, TRINITY_DIR, TRINITY_SHORTCUTS (папка для ярлыков),
# TRINITY_NO_BROWSER (не открывать окно)
$Repo = if ($env:TRINITY_REPO) { $env:TRINITY_REPO } else { 'https://github.com/null-0660/mtc_agents.git' }
$Branch = 'backend'
$Dir = if ($env:TRINITY_DIR) { $env:TRINITY_DIR } else { Join-Path $env:USERPROFILE 'TRINITY' }
$App = Join-Path $Dir 'app'

function Write-Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }

function Update-SessionPath {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
                [Environment]::GetEnvironmentVariable('Path', 'User')
    # Python из установщика — раньше заглушки Microsoft Store
    $py = Get-ChildItem "$env:LOCALAPPDATA\Programs\Python\Python3*\python.exe", "$env:ProgramFiles\Python3*\python.exe" `
        -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
    if ($py) { $env:Path = "$($py.DirectoryName);$($py.DirectoryName)\Scripts;$env:Path" }
    if (Test-Path "$env:ProgramFiles\Git\cmd") { $env:Path += ";$env:ProgramFiles\Git\cmd" }
    if (Test-Path "$env:ProgramFiles\nodejs") { $env:Path += ";$env:ProgramFiles\nodejs" }
}

function Test-Python {
    try { return ((& python --version 2>&1) -join ' ') -match 'Python 3\.(1[2-9]|[2-9]\d)' } catch { return $false }
}

function Test-Tool([string]$Name) { return [bool](Get-Command $Name -ErrorAction SilentlyContinue) }

Write-Host 'Установка TRINITY — AI-команда для работы с данными' -ForegroundColor White
Write-Host "Папка: $Dir"

# 1. Программы
Write-Step 'Проверяю программы'
Update-SessionPath
$Need = [ordered]@{}
if (-not (Test-Python)) { $Need['Python 3.12'] = 'Python.Python.3.12' }
if (-not (Test-Tool 'git')) { $Need['Git'] = 'Git.Git' }
if (-not (Test-Tool 'npm')) { $Need['Node.js'] = 'OpenJS.NodeJS.LTS' }

if ($Need.Count) {
    Write-Host ('Не хватает: ' + ($Need.Keys -join ', ')) -ForegroundColor Yellow
    if (-not (Test-Tool 'winget')) {
        Write-Host 'Установите их вручную и запустите установку снова:' -ForegroundColor Yellow
        Write-Host '  Python 3.12+  https://www.python.org/downloads/'
        Write-Host '  Node.js 24+   https://nodejs.org/'
        Write-Host '  Git           https://git-scm.com/download/win'
        throw 'Не найдены нужные программы'
    }
    $answer = Read-Host 'Установить их сейчас через winget? Будут приняты лицензии этих программ. [Y/n]'
    if ($answer -and $answer -notmatch '^(y|yes|д|да)$') { throw 'Установка отменена' }
    foreach ($name in $Need.Keys) {
        Write-Step "Устанавливаю $name"
        winget install --id $Need[$name] -e --silent --accept-package-agreements --accept-source-agreements
        if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne -1978335189) { throw "Не удалось установить $name" }
    }
    Update-SessionPath
    if (-not (Test-Python)) { throw 'Python установлен, но не найден. Закройте окно и запустите установку снова.' }
    foreach ($t in 'git', 'npm') { if (-not (Test-Tool $t)) { throw "$t установлен, но не найден. Закройте окно и запустите установку снова." } }
}
Write-Host 'Python, Node.js и Git на месте' -ForegroundColor Green

# 2. TRINITY
$Updating = Test-Path (Join-Path $App '.git')
if ($Updating) {
    try {
        Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/v1/health' -TimeoutSec 3 | Out-Null
        Write-Host 'TRINITY сейчас запущен. Закройте окно сервера TRINITY и запустите установку снова.' -ForegroundColor Yellow
        throw 'TRINITY запущен — обновление отложено'
    } catch [System.Net.WebException] { }
    Write-Step 'Обновляю TRINITY'
    git -C $App fetch --depth 1 origin $Branch
    if ($LASTEXITCODE -ne 0) { throw 'Не удалось скачать обновление' }
    git -C $App reset --hard FETCH_HEAD
} else {
    Write-Step 'Скачиваю TRINITY'
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    git clone --depth 1 --branch $Branch $Repo $App
    if ($LASTEXITCODE -ne 0) { throw 'Не удалось скачать TRINITY' }
}

# 3. Ярлыки
Write-Step 'Создаю ярлыки'
$shell = New-Object -ComObject WScript.Shell
$icon = Join-Path $App 'scripts\trinity.ico'
$places = if ($env:TRINITY_SHORTCUTS) { @($env:TRINITY_SHORTCUTS) } else {
    @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))
}
foreach ($place in $places) {
    $lnk = $shell.CreateShortcut((Join-Path $place 'TRINITY.lnk'))
    $lnk.TargetPath = Join-Path $App 'TRINITY.cmd'
    $lnk.WorkingDirectory = $App
    $lnk.Description = 'TRINITY — AI-команда для работы с данными'
    $lnk.WindowStyle = 7  # окно сервера свёрнуто, TRINITY открывается своим окном
    if (Test-Path $icon) { $lnk.IconLocation = $icon }
    $lnk.Save()
}
Write-Host 'Ярлык «TRINITY» — на рабочем столе и в меню «Пуск»' -ForegroundColor Green

# 4. Первый запуск: зависимости, сборка сайта, материалы команды (несколько минут)
Write-Step 'Первый запуск — несколько минут'
Write-Host 'Модель: скачайте в LM Studio или Ollama модель с поддержкой инструментов (например, qwen3-8b) — TRINITY сам включит сервер и подключит её.'
Write-Host 'Сервер работает, пока открыто это окно. Потом запускайте TRINITY ярлыком.'
$startArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $App 'scripts\start-local.ps1'))
if ($env:TRINITY_NO_BROWSER) { $startArgs += '-NoBrowser' }
if ($Updating) { $startArgs += '-Refresh' }  # заодно обновить агентов, базу знаний и ML-проект
& powershell @startArgs
