# =====================================================================
# MSBSVET KAUSHALYA AI — START ALL CONSOLIDATED MICROSERVICES
# Dynamic Workspace Root
# =====================================================================

$ws = Split-Path -Parent $PSScriptRoot
Write-Host "Starting MSBSVET Kaushalya AI Microservices..." -ForegroundColor Cyan

# Helper to find a suitable Python executable
function Resolve-Python($serviceSubdir, $venvNames = @("venv", ".venv")) {
    $serviceDir = Join-Path "$ws\services" $serviceSubdir
    
    foreach ($v in $venvNames) {
        $p = Join-Path $serviceDir "$v\Scripts\python.exe"
        if (Test-Path $p) { return $p }
    }
    
    # Check root virtual environments
    if (Test-Path "$ws\venv\Scripts\python.exe") { return "$ws\venv\Scripts\python.exe" }
    if (Test-Path "$ws\.venv\Scripts\python.exe") { return "$ws\.venv\Scripts\python.exe" }

    # Fallback to system Python if available and not a WindowsApps store redirector
    $allPythons = Get-Command python -All -ErrorAction SilentlyContinue | ForEach-Object { $_.Source }
    foreach ($py in $allPythons) {
        if ($py -and (Test-Path $py) -and ($py -notmatch "WindowsApps")) {
            return $py
        }
    }

    return $null
}

# 1. OCR Microservice (Port 8000)
Write-Host "`n[1/4] OCR Microservice (Port 8000)..." -ForegroundColor Yellow
$ocrPy = Resolve-Python "ocr" @("venv")
if ($ocrPy) {
    try {
        Start-Process -FilePath $ocrPy `
            -ArgumentList "ocr_backend.py" `
            -WorkingDirectory "$ws\services\ocr" `
            -WindowStyle Hidden
        Write-Host "  Started OCR using: $ocrPy" -ForegroundColor Green
    } catch {
        Write-Host "  [ERROR] Failed to start OCR: $($_.Exception.Message)" -ForegroundColor Red
    }
} else {
    Write-Host "  [MISSING VENV] Virtual environment not found at 'services\ocr\venv'." -ForegroundColor Red
    Write-Host "  To initialize: cd `"$ws\services\ocr`"; python -m venv venv; .\venv\Scripts\pip install -r requirements.txt" -ForegroundColor DarkGray
}

# 2. Somya IndicTTS Neural Service (Port 8006)
Write-Host "`n[2/4] Somya IndicTTS Service (Port 8006)..." -ForegroundColor Yellow
$ttsPy = Resolve-Python "tts" @(".venv", "venv")
if ($ttsPy) {
    try {
        Start-Process -FilePath $ttsPy `
            -ArgumentList "server.py" `
            -WorkingDirectory "$ws\services\tts" `
            -WindowStyle Hidden
        Write-Host "  Started TTS using: $ttsPy" -ForegroundColor Green
    } catch {
        Write-Host "  [ERROR] Failed to start TTS: $($_.Exception.Message)" -ForegroundColor Red
    }
} else {
    Write-Host "  [MISSING VENV] Virtual environment not found at 'services\tts\.venv'." -ForegroundColor Red
    Write-Host "  To initialize: cd `"$ws\services\tts`"; python -m venv .venv; .\.venv\Scripts\pip install -r requirements.txt" -ForegroundColor DarkGray
}

# 3. FastAPI Chatbot & RAG Microservice (Port 8005)
Write-Host "`n[3/4] FastAPI Chatbot & RAG Microservice (Port 8005)..." -ForegroundColor Yellow
$chatPy = Resolve-Python "chatbot" @("venv")
if ($chatPy) {
    try {
        Start-Process -FilePath $chatPy `
            -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8005", "--app-dir", "$ws\services\chatbot" `
            -WorkingDirectory "$ws\services\chatbot" `
            -WindowStyle Hidden
        Write-Host "  Started Chatbot using: $chatPy" -ForegroundColor Green
    } catch {
        Write-Host "  [ERROR] Failed to start Chatbot: $($_.Exception.Message)" -ForegroundColor Red
    }
} else {
    Write-Host "  [MISSING VENV] Virtual environment not found at 'services\chatbot\venv'." -ForegroundColor Red
    Write-Host "  To initialize: cd `"$ws\services\chatbot`"; python -m venv venv; .\venv\Scripts\pip install -r requirements.txt" -ForegroundColor DarkGray
}

# 4. ASP.NET Core Gateway (Port 5279)
Write-Host "`n[4/4] ASP.NET Core Gateway (Port 5279)..." -ForegroundColor Yellow
$backendServerDir = if (Test-Path "$ws\MSBSVET\msbsvet backend\Portal.Server") {
    "$ws\MSBSVET\msbsvet backend\Portal.Server"
} elseif (Test-Path "$ws\apps\portal-backend\Portal.Server") {
    "$ws\apps\portal-backend\Portal.Server"
} else {
    $null
}

if ($backendServerDir) {
    $backendCsproj = Join-Path $backendServerDir "Portal.Server.csproj"
    try {
        Start-Process -FilePath "dotnet" `
            -ArgumentList "run", "--project", "$backendCsproj", "--launch-profile", "http", "--no-build" `
            -WorkingDirectory "$backendServerDir" `
            -WindowStyle Hidden
        Write-Host "  Started Gateway from: $backendServerDir" -ForegroundColor Green
    } catch {
        Write-Host "  [ERROR] Failed to start Gateway: $($_.Exception.Message)" -ForegroundColor Red
    }
} else {
    Write-Host "  [ERROR] Portal.Server directory not found." -ForegroundColor Red
}

Write-Host "`nService Endpoints:" -ForegroundColor Cyan
Write-Host "  - OCR:      http://127.0.0.1:8000/health"
Write-Host "  - TTS:      http://127.0.0.1:8006/health"
Write-Host "  - Chatbot:  http://127.0.0.1:8005/api/health"
Write-Host "  - Gateway:  http://127.0.0.1:5279/api/chat"
