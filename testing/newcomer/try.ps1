# Native Windows newcomer smoke test (mirrors testing/newcomer/try.sh).
# Runs setup, builds a synthetic test-robot from scratch, verifies bones/pieces, and probes the stage HTTP server.
#   pwsh -NoProfile -File testing/newcomer/try.ps1
[CmdletBinding()]
param(
    [string]$Name = 'test-robot'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Push-Location $repoRoot
$serverProc = $null

try {
    Write-Host "Running native Windows setup..."
    & .\bloodlathe.cmd setup
    if ($LASTEXITCODE -ne 0) { throw "setup failed ($LASTEXITCODE)" }

    if (Test-Path "studio/creatures/$Name") {
        Remove-Item -Recurse -Force "studio/creatures/$Name"
    }
    & node testing/newcomer/robot.mjs $Name
    if ($LASTEXITCODE -ne 0) { throw "robot.mjs failed ($LASTEXITCODE)" }

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $env:NOOPEN = '1'
    & .\bloodlathe.cmd build $Name
    $buildCode = $LASTEXITCODE
    $sw.Stop()
    Write-Host "The build took $([int]$sw.Elapsed.TotalSeconds) s (exit $buildCode)"
    if ($buildCode -ne 0 -and $buildCode -ne 2) { throw "build failed ($buildCode)" }

    $glb = "out/figure/$Name/$Name.glb"
    $pieces = "out/figure/$Name/$Name-pieces.glb"
    if (-not (Test-Path $glb)) { throw "Missing model: $glb" }
    $glbBytes = [System.IO.File]::ReadAllBytes((Resolve-Path $glb))
    $glbText = [System.Text.Encoding]::Latin1.GetString($glbBytes)
    if (-not $glbText.Contains('"skins"')) { throw "Model has no bones: $glb" }
    if (-not (Test-Path $pieces)) { throw "Missing pieces model: $pieces" }

    # Start a local stage server and probe it in the same command, then stop it.
    $serverProc = Start-Process -FilePath (Get-Command node).Source -ArgumentList 'stage/show.mjs', '--serve' -WorkingDirectory $repoRoot -PassThru -WindowStyle Hidden
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 200
        try {
            $models = (Invoke-WebRequest -Uri 'http://127.0.0.1:4170/models.json' -UseBasicParsing -TimeoutSec 2).Content
            if ($models -match [regex]::Escape($Name)) {
                $ready = $true
                break
            }
        } catch {}
    }
    if (-not $ready) { throw "The stage did not serve $Name on http://127.0.0.1:4170/models.json" }

    $glbResp = Invoke-WebRequest -Uri "http://127.0.0.1:4170/out/figure/$Name/$Name.glb" -UseBasicParsing -TimeoutSec 5
    if ($glbResp.StatusCode -ne 200 -or $glbResp.RawContentLength -lt 100) {
        throw "Stage GLB fetch failed: status $($glbResp.StatusCode)"
    }
    $magic = [System.Text.Encoding]::ASCII.GetString($glbResp.Content[0..3])
    if ($magic -ne 'glTF') { throw "Stage returned invalid GLB magic: $magic" }

    $movesResp = Invoke-WebRequest -Uri 'http://127.0.0.1:4170/library/parts/humanoid/humanoid.moves' -UseBasicParsing -TimeoutSec 5
    if ($movesResp.StatusCode -ne 200 -or $movesResp.RawContentLength -lt 100) {
        throw "Stage humanoid.moves fetch failed: status $($movesResp.StatusCode)"
    }

    Write-Host "GOOD: $glb, on bones, pieces present, and the stage serves model + humanoid.moves"
} finally {
    if ($serverProc -and -not $serverProc.HasExited) {
        Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
    }
    Pop-Location
}
