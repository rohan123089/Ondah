# Puts Ondah on this laptop, or takes it off again.
#   .\install.ps1                     put it on, or update it
#   .\install.ps1 -Notes "D:\Kula"    the same, saying where your notes are
#   .\install.ps1 -LookOnly           only the theme, without Home and Memo
#   .\install.ps1 -Remove             take it off. Your notes and settings stay
# Ondah Setup passes -Node, its own copy of Node, and -Quiet, so nothing waits for an answer nobody can give.
param([string]$Notes = '', [switch]$LookOnly, [switch]$Remove, [string]$Node = '', [switch]$Quiet)
$ErrorActionPreference = 'Stop'
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$app = Join-Path $env:LOCALAPPDATA 'Ondah'
$helper = Join-Path $app 'helper.mjs'

$widgets = 'ondah-home', 'ondah-memo', 'ondah-study', 'ondah-notes', 'ondah-find', 'ondah-windows', 'ondah-edge'

function Stop-Helper {
    # Only the helper this script started, found by its own file.
    Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($helper) } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

# Replaces one of Ondah's own folders inside Seelen, and nothing else.
function Set-Piece($from, $to) {
    if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Recurse -Force }
    if ($from) {
        New-Item (Split-Path $to) -ItemType Directory -Force | Out-Null
        Copy-Item -LiteralPath $from -Destination $to -Recurse
    }
}

# Seelen keeps its data in one of two places: the normal one, or the Microsoft Store one.
$places = @(Join-Path $env:APPDATA 'com.seelen.seelen-ui')
$places += Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Packages') -Directory -Filter '*Seelen*' -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'LocalCache\Roaming\com.seelen.seelen-ui' }
$places = @($places | Where-Object { Test-Path -LiteralPath $_ })

if ($Remove) {
    foreach ($place in $places) {
        Set-Piece $null (Join-Path $place 'themes\ondah')
        foreach ($name in $widgets) { Set-Piece $null (Join-Path $place "widgets\$name") }
    }
    Remove-ItemProperty $run -Name 'Ondah' -ErrorAction SilentlyContinue
    Stop-Helper
    if (-not $Node) { $Node = (Get-Command node -ErrorAction SilentlyContinue).Source }
    if ($Node -and (Test-Path -LiteralPath $helper)) { & $node $helper --unblock }
    Set-Piece $null $app
    if (-not $Quiet) { Write-Host 'Ondah is off. Restart Seelen UI. Your notes and settings are still there.' }
    exit 0
}

if ($places.Count -eq 0) {
    Write-Host 'Seelen UI has not been opened on this laptop yet. Install it, open it once, then run this again.'
    exit 1
}

foreach ($place in $places) { Set-Piece (Join-Path $PSScriptRoot 'theme') (Join-Path $place 'themes\ondah') }
if ($LookOnly) {
    Write-Host 'The look is on. Restart Seelen UI, then turn on Ondah in its settings, under themes.'
    exit 0
}

# ---- Home and Memo need the helper ----

if (-not $Node) { $Node = (Get-Command node -ErrorAction SilentlyContinue).Source }
$version = if ($node) { [int]((& $node --version).TrimStart('v').Split('.')[0]) } else { 0 }
if ($version -lt 20) {
    Write-Host 'The look is on, but Home and Memo need Node 20 or later. Get it from https://nodejs.org, then run this again.'
    exit 1
}

Stop-Helper
Set-Piece (Join-Path $PSScriptRoot 'dist\helper') $app
$answer = & $node $helper --setup $Notes
if ($LASTEXITCODE -eq 3) {
    if ($Quiet) { exit 3 }
    $Notes = Read-Host 'Where is your Kula folder? Paste its full path'
    $answer = & $node $helper --setup $Notes
}
if ($LASTEXITCODE -ne 0) { Write-Host 'That folder was not found, so Home and Memo are not set up. Run this again.'; exit 1 }
$setup = $answer | ConvertFrom-Json

foreach ($place in $places) {
    foreach ($name in $widgets) {
        $to = Join-Path $place "widgets\$name"
        Set-Piece (Join-Path $PSScriptRoot "dist\widgets\$name") $to
        $js = Join-Path $to 'index.js'
        $code = [IO.File]::ReadAllText($js).Replace('__ONDAH_PORT__', [string]$setup.port).Replace('__ONDAH_KEY__', $setup.key)
        [IO.File]::WriteAllText($js, $code, (New-Object Text.UTF8Encoding $false))
    }
}

# Starts at sign-in, without a window.
$start = "conhost.exe --headless `"$node`" `"$helper`""
Set-ItemProperty $run -Name 'Ondah' -Value $start
Start-Process conhost.exe -ArgumentList "--headless `"$node`" `"$helper`"" -WindowStyle Hidden

$up = $false
foreach ($try in 1..20) {
    Start-Sleep -Milliseconds 300
    try {
        Invoke-RestMethod "http://127.0.0.1:$($setup.port)/today" -Headers @{ 'x-ondah-key' = $setup.key } -TimeoutSec 5 | Out-Null
        $up = $true
        break
    } catch { }
}
if (-not $up) { Write-Host "The helper did not start. To see why, run: node `"$helper`""; exit 1 }

Write-Host "Ondah is on, with the notes in $($setup.notes)."
if ($Quiet) { exit 0 }
Write-Host 'Restart Seelen UI. In its settings, turn on the Ondah theme, then the widgets Ondah Home, Memo, Study, Sticky notes, Find, All windows, and Dock and ink drop. Turn off the toolbar, and set the dock to hide always.'
Write-Host "To see Home in a browser instead, run: node `"$helper`" --open"
