#Requires -Version 5.1
# Recreate skill links (Windows): tool directories -> .harness/skills
# NOTE: Keep this file ASCII-only for Windows PowerShell 5.1 compatibility.
# Usage: powershell -ExecutionPolicy Bypass -File .harness/scripts/link-skills.ps1

$ErrorActionPreference = 'Stop'

$HarnessDir = Split-Path -Parent $PSScriptRoot
$Root = Split-Path -Parent $HarnessDir
$Source = Join-Path $HarnessDir 'skills'

if (-not (Test-Path -LiteralPath $Source -PathType Container)) {
    throw "Skill source directory not found: $Source"
}

$linkPaths = @('.workbuddy\skills', '.claude\skills')

foreach ($relative in $linkPaths) {
    $linkPath = Join-Path $Root $relative
    $parent = Split-Path -Parent $linkPath
    New-Item -ItemType Directory -Force -Path $parent | Out-Null

    if (Test-Path -LiteralPath $linkPath) {
        $item = Get-Item -Force -LiteralPath $linkPath
        if ($item.LinkType -in @('Junction', 'SymbolicLink')) {
            # Remove the link itself only; do not recurse into the target.
            [System.IO.Directory]::Delete($linkPath, $false)
        } elseif ($item.PSIsContainer) {
            $children = @(Get-ChildItem -Force -LiteralPath $linkPath)
            if ($children.Count -gt 0) {
                throw "Refuse to overwrite non-empty real directory: $linkPath"
            }
            [System.IO.Directory]::Delete($linkPath, $false)
        } else {
            [System.IO.File]::Delete($linkPath)
        }
    }

    New-Item -ItemType Junction -Path $linkPath -Target $Source | Out-Null
    Write-Host "OK  $relative -> .harness/skills"
}

Write-Host 'Skill links are ready.'
