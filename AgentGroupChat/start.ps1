param(
    [int]$Port = 4173,
    [switch]$NoBrowser,
    [switch]$Restart
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$venvPython = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
$pythonExe = if (Test-Path $venvPython) { $venvPython } else { "python" }

$existing = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    $pids = $existing | Select-Object -ExpandProperty OwningProcess -Unique
    if ($Restart) {
        foreach ($procId in $pids) {
            Write-Host "Stopping existing server on port $Port (PID $procId)..." -ForegroundColor Yellow
            Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
        }
        Start-Sleep -Milliseconds 600
    } else {
        Write-Warning "Port $Port is already in use by PID(s): $($pids -join ', '). Re-run with -Restart to replace it cleanly."
        exit 1
    }
}

$url = "http://127.0.0.1:$Port"
Write-Host "Starting AgentGroupChat at $url using $pythonExe ..." -ForegroundColor Green

$browserJob = $null
if (-not $NoBrowser) {
    $browserJob = Start-Job -ScriptBlock {
        param($TargetUrl)
        $healthUrl = "$TargetUrl/api/health"
        for ($i = 0; $i -lt 30; $i++) {
            Start-Sleep -Milliseconds 500
            try {
                $resp = Invoke-WebRequest -UseBasicParsing -Uri $healthUrl -TimeoutSec 2
                if ($resp.StatusCode -eq 200) {
                    Start-Process $TargetUrl
                    return
                }
            } catch {
                # Server still starting
            }
        }
        Start-Process $TargetUrl
    } -ArgumentList $url
}

try {
    & $pythonExe -m uvicorn backend.main:app --host 127.0.0.1 --port $Port
} finally {
    if ($browserJob) {
        Remove-Job -Job $browserJob -Force -ErrorAction SilentlyContinue
    }
}
