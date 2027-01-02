# Looks for every program Bloodlathe needs on native Windows and lists all that are missing at once,
# each with how to get it. Installs nothing. Exits with 1 if something is missing.
#   pwsh -File tools/blood/needs.ps1          before setup.ps1: Clang/LLVM is checked only with -After
#   pwsh -File tools/blood/needs.ps1 -After   Clang 16+ and lld-link.exe must be present now
[CmdletBinding()]
param(
    [switch]$After
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$missing = New-Object 'System.Collections.Generic.List[string]'

function Add-Missing {
    param([string]$Message)
    $missing.Add("  $Message")
}

function Sort-VersionDirsDesc {
    param([System.IO.DirectoryInfo[]]$Dirs)
    if ($null -eq $Dirs -or $Dirs.Count -eq 0) { return @() }
    return @($Dirs | Sort-Object -Descending -Property @(
        @{
            Expression = {
                $v = $null
                if ([Version]::TryParse($_.Name, [ref]$v)) { $v } else { [Version]'0.0' }
            }
        },
        @{ Expression = { $_.Name } }
    ))
}

function Get-LlvmSearchDirs {
    $isArm64 = ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64')
    $archSub = if ($isArm64) { 'ARM64' } else { 'x64' }
    $dirs = New-Object 'System.Collections.Generic.List[string]'
    if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
        $dirs.Add((Join-Path $env:LOCALAPPDATA 'Programs\Blood-LLVM\bin'))
    }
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

function Get-ClangMajor {
    param([string]$ClangPath)
    if (-not $ClangPath -or -not (Test-Path -LiteralPath $ClangPath)) { return 0 }
    try {
        $ver = (& $ClangPath -dumpversion 2>$null | Select-Object -First 1).Trim()
        if ($ver -match '^(\d+)') { return [int]$Matches[1] }
    } catch {}
    return 0
}

# 1. Core utilities
if (-not (Get-Command 'git' -ErrorAction SilentlyContinue)) {
    Add-Missing 'git: winget install Git.Git'
}
if (-not (Get-Command 'curl.exe' -ErrorAction SilentlyContinue)) {
    Add-Missing 'curl.exe: built into Windows 10/11 (ensure System32 is on PATH)'
}
if (-not (Get-Command 'tar.exe' -ErrorAction SilentlyContinue)) {
    Add-Missing 'tar.exe: built into Windows 10/11 (ensure System32 is on PATH)'
}

# 2. Node 22+
$nodeVer = 'none'
$nodeMajor = 0
$nodeCmd = Get-Command 'node' -ErrorAction SilentlyContinue
if ($nodeCmd) {
    try {
        $out = (& $nodeCmd.Source -p 'process.versions.node' 2>$null | Select-Object -First 1).Trim()
        if ($out -match '^(\d+)\.') {
            $nodeVer = $out
            $nodeMajor = [int]$Matches[1]
        }
    } catch {}
}
if ($nodeMajor -lt 22) {
    Add-Missing "Node 22 or newer, and here is ${nodeVer}: winget install OpenJS.NodeJS.LTS (or https://nodejs.org/en/download)"
}

# 3. Visual Studio C++ Build Tools (MSVC x64)
$isArm64 = ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64')
$libArch = if ($isArm64) { 'arm64' } else { 'x64' }

$hasMsvc = $false
$vsRoots = New-Object 'System.Collections.Generic.List[string]'
$vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
if (Test-Path -LiteralPath $vswhere) {
    $vsInst = @(& $vswhere -all -prerelease -products * -property installationPath 2>$null)
    foreach ($p in $vsInst) {
        if (-not [string]::IsNullOrWhiteSpace($p) -and -not $vsRoots.Contains($p.Trim())) {
            $vsRoots.Add($p.Trim())
        }
    }
}
foreach ($ver in @('18', '2026', '2022')) {
    foreach ($pf in @('C:\Program Files', 'C:\Program Files (x86)')) {
        foreach ($ed in @('BuildTools', 'Community', 'Professional', 'Enterprise', 'Insiders')) {
            $candVs = Join-Path $pf "Microsoft Visual Studio\$ver\$ed"
            if ((Test-Path -LiteralPath $candVs) -and -not $vsRoots.Contains($candVs)) {
                $vsRoots.Add($candVs)
            }
        }
    }
}
foreach ($vsRoot in $vsRoots) {
    $vcBase = Join-Path $vsRoot 'VC\Tools\MSVC'
    if (-not (Test-Path -LiteralPath $vcBase)) { continue }
    $vcDirs = Sort-VersionDirsDesc -Dirs @(Get-ChildItem -LiteralPath $vcBase -Directory -ErrorAction SilentlyContinue)
    foreach ($vc in $vcDirs) {
        if (Test-Path -LiteralPath (Join-Path $vc.FullName "lib\$libArch\msvcrt.lib")) {
            $hasMsvc = $true
            break
        }
    }
    if ($hasMsvc) { break }
}
if (-not $hasMsvc) {
    Add-Missing "Visual Studio C++ Build Tools (msvcrt.lib for $libArch): winget install Microsoft.VisualStudio.2022.BuildTools --override `"--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended`""
}

# 4. Windows 10/11 SDK (kernel32.lib + ucrt.lib)
$hasWinSdk = $false
$sdkLibBase = 'C:\Program Files (x86)\Windows Kits\10\Lib'
if (Test-Path -LiteralPath $sdkLibBase) {
    $sdkDirs = Sort-VersionDirsDesc -Dirs @(Get-ChildItem -LiteralPath $sdkLibBase -Directory -ErrorAction SilentlyContinue)
    foreach ($sdk in $sdkDirs) {
        if ((Test-Path -LiteralPath (Join-Path $sdk.FullName "um\$libArch\kernel32.lib")) -and
            (Test-Path -LiteralPath (Join-Path $sdk.FullName "ucrt\$libArch\ucrt.lib"))) {
            $hasWinSdk = $true
            break
        }
    }
}
if (-not $hasWinSdk) {
    Add-Missing "Windows 10/11 SDK (kernel32.lib / ucrt.lib for $libArch): install via Visual Studio Installer (C++ Build Tools workload, recommended Windows SDK)"
}

# 5. LLVM (clang.exe >= 16 and lld-link.exe) — checked after setup.ps1 runs
if ($After) {
    $clangPath = Find-ToolExe -ExeName 'clang.exe' -EnvOverride 'BLOOD_CC'
    $clangMajor = Get-ClangMajor -ClangPath $clangPath
    if (-not $clangPath -or $clangMajor -lt 16) {
        $found = if ($clangPath) { "version $clangMajor ($clangPath)" } else { 'none' }
        Add-Missing "Clang 16 or newer, and here is ${found}: winget install LLVM.LLVM, or re-run pwsh -File tools/blood/setup.ps1, or set BLOOD_CC"
    }
    $lldPath = Find-ToolExe -ExeName 'lld-link.exe'
    if (-not $lldPath -and $clangPath) {
        $sib = Join-Path ([System.IO.Path]::GetDirectoryName($clangPath)) 'lld-link.exe'
        if (Test-Path -LiteralPath $sib) { $lldPath = $sib }
    }
    if (-not $lldPath) {
        Add-Missing 'lld-link.exe: included with LLVM (winget install LLVM.LLVM, or re-run pwsh -File tools/blood/setup.ps1)'
    }
}

if ($missing.Count -gt 0) {
    $text = "Before it can go on, this is missing:`n" + ($missing -join "`n") + "`n`nThen run .\bloodlathe.cmd setup again"
    [Console]::Error.WriteLine($text)
    exit 1
}
exit 0
