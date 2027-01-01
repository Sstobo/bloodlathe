# Installs Blood v0.0.25 and (if missing) portable LLVM 21.1.8 on Windows, per-user, with zero UAC.
# Safe to run again: skips steps whose pinned version is already installed and verified.
#   pwsh -NoProfile -File tools/blood/setup.ps1
#
# Layout:
#   %LOCALAPPDATA%\Programs\Blood\        Blood toolchain (managed solely by tools/blood/install.ps1)
#   %LOCALAPPDATA%\Programs\Blood-LLVM\   Portable LLVM 21.1.8 (kept separate from Blood's manifest)
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$BloodVersion = '0.0.25'
$BloodArchive = "blood-$BloodVersion-windows-x86_64.zip"
$BloodUrl = "https://github.com/anomalyco/blood/releases/download/v$BloodVersion/$BloodArchive"

$LlvmVersion = '21.1.8'
$LlvmArchive = "clang+llvm-$LlvmVersion-x86_64-pc-windows-msvc.tar.xz"
$LlvmSha256 = '749d22f565fcd5718dbed06512572d0e5353b502c03fe1f7f17ee8b8aca21a47'
$LlvmUrl = "https://github.com/llvm/llvm-project/releases/download/llvmorg-$LlvmVersion/$LlvmArchive"

$here = $PSScriptRoot
$localPrograms = Join-Path $env:LOCALAPPDATA 'Programs'
$bloodRoot = Join-Path $localPrograms 'Blood'
$bloodBin = Join-Path $bloodRoot 'bin'
$bloodExe = Join-Path $bloodBin 'blood.exe'
$llvmRoot = Join-Path $localPrograms 'Blood-LLVM'
$llvmBin = Join-Path $llvmRoot 'bin'

function Get-LlvmSearchDirs {
    $isArm64 = ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64')
    $archSub = if ($isArm64) { 'ARM64' } else { 'x64' }
    $dirs = New-Object 'System.Collections.Generic.List[string]'
    $dirs.Add($llvmBin)
    if (-not [string]::IsNullOrWhiteSpace($env:USERPROFILE)) {
        $dirs.Add((Join-Path $env:USERPROFILE 'scoop\apps\llvm\current\bin'))
    }
    $dirs.Add('C:\Program Files\LLVM\bin')
    foreach ($ver in @('18', '2026', '2022')) {
        foreach ($ed in @('BuildTools', 'Community', 'Professional', 'Enterprise', 'Insiders')) {
            $dirs.Add("C:\Program Files\Microsoft Visual Studio\$ver\$ed\VC\Tools\Llvm\$archSub\bin")
            $dirs.Add("C:\Program Files (x86)\Microsoft Visual Studio\$ver\$ed\VC\Tools\Llvm\$archSub\bin")
        }
    }
    $dirs.Add('C:\Program Files (x86)\LLVM\bin')
    return @($dirs)
}

function Find-ToolExe {
    param(
        [string]$ExeName,
        [string]$EnvOverride = ''
    )
    if (-not [string]::IsNullOrWhiteSpace($EnvOverride)) {
        $ov = [System.Environment]::GetEnvironmentVariable($EnvOverride)
        if (-not [string]::IsNullOrWhiteSpace($ov)) {
            if (Test-Path -LiteralPath $ov) { return $ov }
            $ovCmd = Get-Command $ov -ErrorAction SilentlyContinue
            if ($ovCmd) { return $ovCmd.Source }
        }
    }
    $cmd = Get-Command $ExeName -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($dir in (Get-LlvmSearchDirs)) {
        $cand = Join-Path $dir $ExeName
        if (Test-Path -LiteralPath $cand) { return $cand }
    }
    return $null
}

function Test-ClangOk {
    param([string]$ClangPath)
    if (-not $ClangPath -or -not (Test-Path -LiteralPath $ClangPath)) { return $false }
    try {
        $ver = (& $ClangPath -dumpversion 2>$null | Select-Object -First 1).Trim()
        if ($ver -match '^(\d+)') { return ([int]$Matches[1] -ge 16) }
    } catch {}
    return $false
}

# Step A: Ensure LLVM (clang.exe >= 16 and lld-link.exe) is available
$clangPath = Find-ToolExe -ExeName 'clang.exe' -EnvOverride 'BLOOD_CC'
$lldPath = Find-ToolExe -ExeName 'lld-link.exe'
if (-not $lldPath -and $clangPath) {
    $sib = Join-Path ([System.IO.Path]::GetDirectoryName($clangPath)) 'lld-link.exe'
    if (Test-Path -LiteralPath $sib) { $lldPath = $sib }
}

if (-not (Test-ClangOk -ClangPath $clangPath) -or -not $lldPath) {
    Write-Host "Installing portable LLVM $LlvmVersion to $llvmRoot ..."
    $tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("blood-llvm-" + [Guid]::NewGuid().ToString('N'))
    $stageDir = Join-Path $localPrograms (".stage-blood-llvm-" + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
    New-Item -ItemType Directory -Force -Path $stageDir | Out-Null
    try {
        $archivePath = Join-Path $tmpDir $LlvmArchive
        & curl.exe -fsSL --proto '=https' --retry 3 --retry-delay 3 -o $archivePath $LlvmUrl
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to download LLVM $LlvmVersion from $LlvmUrl"
        }
        $actualSha = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actualSha -ne $LlvmSha256.ToLowerInvariant()) {
            throw "SHA-256 mismatch for ${LlvmArchive}: expected $LlvmSha256, got $actualSha"
        }
        Write-Host "Verified SHA-256 for $LlvmArchive. Extracting ..."
        & tar.exe -xf $archivePath --strip-components=1 -C $stageDir
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to extract $LlvmArchive"
        }
        foreach ($req in @('clang.exe', 'lld-link.exe', 'LLVM-C.dll')) {
            $reqPath = Join-Path (Join-Path $stageDir 'bin') $req
            if (-not (Test-Path -LiteralPath $reqPath)) {
                throw "Missing expected LLVM binary after extraction: $reqPath"
            }
        }
        if (Test-Path -LiteralPath $llvmRoot) {
            Remove-Item -LiteralPath $llvmRoot -Recurse -Force
        }
        Move-Item -LiteralPath $stageDir -Destination $llvmRoot
        $clangPath = Join-Path $llvmBin 'clang.exe'
        $lldPath = Join-Path $llvmBin 'lld-link.exe'
        Write-Host "Installed portable LLVM $LlvmVersion to $llvmRoot"
    } finally {
        if (Test-Path -LiteralPath $tmpDir) { Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue }
        if (Test-Path -LiteralPath $stageDir) { Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

$activeLlvmBin = [System.IO.Path]::GetDirectoryName($clangPath)
if ($activeLlvmBin -and (Test-Path -LiteralPath $activeLlvmBin)) {
    $env:PATH = "$activeLlvmBin;$env:PATH"
    if ([string]::IsNullOrWhiteSpace($env:BLOOD_CC)) {
        $env:BLOOD_CC = $clangPath
    }
    $candDll = Join-Path $activeLlvmBin 'LLVM-C.dll'
    if ([string]::IsNullOrWhiteSpace($env:BLOOD_LLVM_DLL) -and (Test-Path -LiteralPath $candDll)) {
        $env:BLOOD_LLVM_DLL = $candDll
    }
}

# Step B: Ensure Blood v0.0.25 is installed (using official tools/blood/install.ps1)
$bloodOk = $false
if (Test-Path -LiteralPath $bloodExe) {
    try {
        $verLine = (& $bloodExe --version 2>$null | Select-Object -First 1).Trim()
        if ($verLine -like "blood $BloodVersion*" ) {
            $bloodOk = $true
        }
    } catch {}
}

if (-not $bloodOk) {
    Write-Host "Downloading Blood $BloodVersion ($BloodArchive) ..."
    $tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("blood-setup-" + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
    try {
        $zipPath = Join-Path $tmpDir $BloodArchive
        & curl.exe -fsSL --proto '=https' --retry 3 --retry-delay 3 -o $zipPath $BloodUrl
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to download Blood $BloodVersion from $BloodUrl"
        }
        $sumsPath = Join-Path $here 'SHA256SUMS.txt'
        & (Join-Path $here 'install.ps1') `
            -Version $BloodVersion `
            -ArchivePath $zipPath `
            -ChecksumsPath $sumsPath `
            -InstallRoot $bloodRoot
        if ($LASTEXITCODE -ne 0) {
            throw "Blood installer failed with exit code $LASTEXITCODE"
        }
    } finally {
        if (Test-Path -LiteralPath $tmpDir) { Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

if (Test-Path -LiteralPath $bloodBin) {
    $env:PATH = "$bloodBin;$env:PATH"
}

& $bloodExe --version
& $clangPath --version | Select-Object -First 1
