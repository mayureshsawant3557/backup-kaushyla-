# =====================================================================
# MSBSVET KAUSHALYA AI — SETUP ALL PYTHON SERVICE VENVs
# =====================================================================

$ws = Split-Path -Parent $PSScriptRoot
Write-Host "Setting up Python virtual environments for MSBSVET microservices..." -ForegroundColor Cyan

$services = @(
    @{ Name = "OCR Service";      SubDir = "services\ocr";     VenvName = "venv";  Req = "requirements.txt" },
    @{ Name = "TTS Service";      SubDir = "services\tts";     VenvName = ".venv"; Req = "requirements.txt" },
    @{ Name = "Chatbot Service";  SubDir = "services\chatbot"; VenvName = "venv";  Req = "requirements.txt" }
)

foreach ($svc in $services) {
    $dir = Join-Path $ws $svc.SubDir
    $venvPath = Join-Path $dir $svc.VenvName
    $reqPath = Join-Path $dir $svc.Req
    $pythonExe = Join-Path $venvPath "Scripts\python.exe"
    $pipExe = Join-Path $venvPath "Scripts\pip.exe"

    Write-Host "`n>>> Setting up $($svc.Name)..." -ForegroundColor Yellow

    if (-not (Test-Path $pythonExe)) {
        Write-Host "  Creating virtual environment at '$venvPath'..."
        Set-Location $dir
        python -m venv $svc.VenvName
        if ($LASTEXITCODE -ne 0) {
            Write-Host "  [FAIL] Failed to create venv for $($svc.Name)." -ForegroundColor Red
            continue
        }
    } else {
        Write-Host "  Virtual environment already exists." -ForegroundColor Gray
    }

    if (Test-Path $reqPath) {
        Write-Host "  Installing dependencies from '$($svc.Req)'..."
        & $pipExe install -r $reqPath
        if ($LASTEXITCODE -eq 0) {
            Write-Host "  [PASS] Dependencies installed for $($svc.Name)." -ForegroundColor Green
        } else {
            Write-Host "  [WARNING] Some dependencies failed to install for $($svc.Name)." -ForegroundColor Yellow
        }
    }
}

Set-Location $ws
Write-Host "`nSetup process completed." -ForegroundColor Cyan

