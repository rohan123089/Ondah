# Puts the Ondah theme into Seelen UI, or takes it out again.
#   .\install.ps1            put it in (or update it)
#   .\install.ps1 -Remove    take it out
param([switch]$Remove)
$ErrorActionPreference = 'Stop'

# Seelen keeps its data in one of two places: the normal one, or the Microsoft Store one.
$places = @(Join-Path $env:APPDATA 'com.seelen.seelen-ui')
$places += Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Packages') -Directory -Filter '*Seelen*' -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'LocalCache\Roaming\com.seelen.seelen-ui' }
$places = @($places | Where-Object { Test-Path $_ })

if ($places.Count -eq 0) {
    Write-Host 'Seelen UI has not been opened on this laptop yet. Install it, open it once, then run this again.'
    exit 1
}

foreach ($place in $places) {
    $target = Join-Path $place 'themes\ondah'
    if (Test-Path $target) { Remove-Item $target -Recurse -Force }
    if (-not $Remove) {
        New-Item (Join-Path $place 'themes') -ItemType Directory -Force | Out-Null
        Copy-Item (Join-Path $PSScriptRoot 'theme') $target -Recurse
    }
}

if ($Remove) { Write-Host 'Ondah is out. Restart Seelen UI to see its own look again.' }
else { Write-Host 'Ondah is in. Restart Seelen UI, then turn on Ondah in its settings, under themes.' }
