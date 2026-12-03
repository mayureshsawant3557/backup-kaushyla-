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

# Helper to check if a port is already actively listening
function Test-PortListening($port) {
    $conn = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue | Where-Object { $_.State -eq 'Listen' }
    return [bool]$conn
}

# 1. OCR Microservice (Port 8000)
Write-Host "`n[1/5] OCR Microservice (Port 8000)..." -ForegroundColor Yellow
if (Test-PortListening 8000) {
    Write-Host "  OCR is already running on port 8000." -ForegroundColor Green
} else {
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
}

# 2. Somya IndicTTS Neural Service (Port 8006)
Write-Host "`n[2/5] Somya IndicTTS Service (Port 8006)..." -ForegroundColor Yellow
if (Test-PortListening 8006) {
    Write-Host "  TTS is already running on port 8006." -ForegroundColor Green
} else {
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
}

# 3. FastAPI Chatbot & RAG Microservice (Port 8005)
Write-Host "`n[3/5] FastAPI Chatbot & RAG Microservice (Port 8005)..." -ForegroundColor Yellow
if (Test-PortListening 8005) {
    Write-Host "  Chatbot is already running on port 8005." -ForegroundColor Green
} else {
    $chatPy = Resolve-Python "chatbot" @("venv")
    if ($chatPy) {
        try {
            $uvicornExe = Join-Path (Split-Path $chatPy) "uvicorn.exe"
            $chatArgs = "app.main:app --host 127.0.0.1 --port 8005 --app-dir `"$ws\services\chatbot`""
            if (Test-Path $uvicornExe) {
                Start-Process -FilePath $uvicornExe -ArgumentList $chatArgs -WorkingDirectory "$ws\services\chatbot" -WindowStyle Hidden
            } else {
                Start-Process -FilePath $chatPy -ArgumentList "-m uvicorn $chatArgs" -WorkingDirectory "$ws\services\chatbot" -WindowStyle Hidden
            }
            Write-Host "  Started Chatbot using: $chatPy" -ForegroundColor Green
        } catch {
            Write-Host "  [ERROR] Failed to start Chatbot: $($_.Exception.Message)" -ForegroundColor Red
        }
    } else {
        Write-Host "  [MISSING VENV] Virtual environment not found at 'services\chatbot\venv'." -ForegroundColor Red
        Write-Host "  To initialize: cd `"$ws\services\chatbot`"; python -m venv venv; .\venv\Scripts\pip install -r requirements.txt" -ForegroundColor DarkGray
    }
}

# 4. ASP.NET Core Gateway (Port 5279)
Write-Host "`n[4/5] ASP.NET Core Gateway (Port 5279)..." -ForegroundColor Yellow
if (Test-PortListening 5279) {
    Write-Host "  Gateway is already running on port 5279." -ForegroundColor Green
} else {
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
                -ArgumentList "run", "--project", "`"$backendCsproj`"", "--launch-profile", "http", "--no-build" `
                -WorkingDirectory "$backendServerDir" `
                -WindowStyle Hidden
            Write-Host "  Started Gateway from: $backendServerDir" -ForegroundColor Green
        } catch {
            Write-Host "  [ERROR] Failed to start Gateway: $($_.Exception.Message)" -ForegroundColor Red
        }
    } else {
        Write-Host "  [ERROR] Portal.Server directory not found." -ForegroundColor Red
    }
}

# 5. React Vite Frontend (Port 5173)
Write-Host "`n[5/5] React Vite Frontend (Port 5173)..." -ForegroundColor Yellow
if (Test-PortListening 5173) {
    Write-Host "  Frontend is already running on port 5173." -ForegroundColor Green
} else {
    $frontendDir = "$ws\MSBSVET\msbsvet frontend\Test_MSBSVET"
    if (Test-Path "$frontendDir\package.json") {
        try {
            Start-Process -FilePath "cmd.exe" `
                -ArgumentList "/c", "npm run dev" `
                -WorkingDirectory "$frontendDir" `
                -WindowStyle Hidden
            Write-Host "  Started Frontend from: $frontendDir" -ForegroundColor Green
        } catch {
            Write-Host "  [ERROR] Failed to start Frontend: $($_.Exception.Message)" -ForegroundColor Red
        }
    } else {
        Write-Host "  [ERROR] Frontend directory not found: $frontendDir" -ForegroundColor Red
    }
}

Write-Host "`nService Endpoints:" -ForegroundColor Cyan
Write-Host "  - Frontend: http://localhost:5173/"
Write-Host "  - OCR:      http://127.0.0.1:8000/health"
Write-Host "  - TTS:      http://127.0.0.1:8006/health"
Write-Host "  - Chatbot:  http://127.0.0.1:8005/api/health"
Write-Host "  - Gateway:  http://localhost:5279/api/chatbot/health"

Write-Host "`nChecking live service health..." -ForegroundColor Cyan
$endpoints = @(
    @{ Name = "OCR (8000)";      Url = "http://127.0.0.1:8000/health" },
    @{ Name = "TTS (8006)";      Url = "http://127.0.0.1:8006/health" },
    @{ Name = "Chatbot (8005)";  Url = "http://127.0.0.1:8005/api/health" },
    @{ Name = "Gateway (5279)";  Url = "http://localhost:5279/api/chatbot/health" },
    @{ Name = "Frontend (5173)"; Url = "http://localhost:5173/" }
)

foreach ($ep in $endpoints) {
    $ok = $false
    for ($i = 0; $i -lt 25; $i++) {
        try {
            $resp = Invoke-WebRequest -Uri $ep.Url -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400) { $ok = $true; break }
        } catch {
            Start-Sleep -Milliseconds 1000
        }
    }
    if ($ok) {
        Write-Host "  [ONLINE] $($ep.Name)" -ForegroundColor Green
    } else {
        Write-Host "  [STARTING] $($ep.Name)" -ForegroundColor Yellow
    }
}
Write-Host "`nAll services active. Open http://localhost:5173/" -ForegroundColor Cyan
