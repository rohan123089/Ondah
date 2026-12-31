# What Ondah Setup and its shortcuts do. Everything is under your own account; only installing Seelen UI asks Windows for permission.
#   setup.ps1 -Do install [-Notes folder]     setup.ps1 -Do extras -Extras handy,t3     setup.ps1 -Do on | off | stop | uninstall [-Seelen]
#   setup.ps1 -Do update -To <Setup's folder>     from the folder a new version was unpacked in; the helper starts this
# Exit codes: 0 done, 3 the notes folder isn't known, 5 Seelen wasn't installed, 1 anything else.
param([Parameter(Mandatory)][ValidateSet('install', 'extras', 'on', 'off', 'stop', 'uninstall', 'update')][string]$Do, [string]$Notes = '', [switch]$Seelen, [string]$Extras = '', [string]$To = '')
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$node = Join-Path $here 'node.exe'
$kept = Join-Path $env:APPDATA 'Ondah'
$memory = Join-Path $kept 'seelen-before.json'
$needs = [version]'2.8.13'
$myKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Ondah'
$uninstallKey = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Seelen UI'

function Say($words) { [Console]::Out.WriteLine($words) }

# Where Seelen is: installed the usual way, or from the Microsoft Store. $null when it isn't there.
function Find-Seelen {
    $r = Get-ItemProperty $uninstallKey -ErrorAction SilentlyContinue
    if ($r -and $r.InstallLocation) {
        $dir = $r.InstallLocation.Trim('"')
        if (Test-Path -LiteralPath (Join-Path $dir 'seelen-ui.exe')) {
            return @{ Dir = $dir; App = (Join-Path $dir 'seelen-ui.exe'); Service = (Join-Path $dir 'slu-service.exe'); Version = [version]($r.DisplayVersion -replace '-.*$'); Store = $false }
        }
    }
    $p = Get-AppxPackage -Name '*Seelen*' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($p) {
        return @{ App = "shell:AppsFolder\$($p.PackageFamilyName)!App"; Service = (Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\slu-service.exe'); Version = [version]$p.Version; Store = $true }
    }
    return $null
}

function Get-Running { @(Get-Process seelen-ui, slu-service -ErrorAction SilentlyContinue) }

# Closes Seelen the way it closes itself, which brings the Windows taskbar back.
function Stop-Seelen($at) {
    if (-not (Get-Running).Count) { return }
    if ($at -and (Test-Path -LiteralPath $at.Service)) {
        $p = Start-Process $at.Service -ArgumentList 'stop' -WindowStyle Hidden -PassThru
        $p.WaitForExit(8000) | Out-Null
    }
    foreach ($try in 1..20) { if (-not (Get-Running).Count) { break }; Start-Sleep -Milliseconds 400 }
    Get-Process seelen-ui -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 800
    Show-Taskbar
}

# In case it stayed hidden: shows it, and only if that isn't enough restarts Explorer.
function Show-Taskbar {
    Add-Type -Namespace Ondah -Name Bar -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] public static extern System.IntPtr FindWindow(string c, string t);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int how);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr h);
'@
    $bar = [Ondah.Bar]::FindWindow('Shell_TrayWnd', $null)
    if ([Ondah.Bar]::IsWindowVisible($bar)) { return }
    [Ondah.Bar]::ShowWindow($bar, 5) | Out-Null
    Start-Sleep -Milliseconds 700
    if (-not [Ondah.Bar]::IsWindowVisible($bar)) { Get-Process explorer -ErrorAction SilentlyContinue | Stop-Process -Force }
}

function Start-Seelen($at) {
    if ($at.Store) { Start-Process explorer.exe -ArgumentList $at.App }
    else { Start-Process $at.App -ArgumentList '--silent' }
}

# Seelen's folder for themes and settings. The Store version has its own once it was opened.
function Get-Place {
    $store = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Packages') -Directory -Filter '*Seelen*' -ErrorAction SilentlyContinue |
        ForEach-Object { Join-Path $_.FullName 'LocalCache\Roaming\com.seelen.seelen-ui' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if ($store) { return $store }
    $usual = Join-Path $env:APPDATA 'com.seelen.seelen-ui'
    if (-not (Test-Path -LiteralPath $usual)) { New-Item $usual -ItemType Directory -Force | Out-Null }
    return $usual
}

function Set-Switches($how) {
    $file = Join-Path (Get-Place) 'settings.json'
    $copy = Join-Path (Get-Place) 'settings.before-ondah.json'
    if ($how -eq 'on' -and (Test-Path -LiteralPath $file) -and -not (Test-Path -LiteralPath $copy)) { Copy-Item -LiteralPath $file -Destination $copy }
    & $node (Join-Path $here 'switches.mjs') $how $file $memory
    if ($LASTEXITCODE) { throw 'Seelen''s settings could not be changed.' }
}

function Stop-Helper {
    # Only the helper that Ondah started, found by its own file.
    $helper = Join-Path $env:LOCALAPPDATA 'Ondah\helper.mjs'
    Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($helper) } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

# A copy of the four folders Ondah writes in, before it runs. Older copies stay.
function Copy-Notes($from) {
    $to = Join-Path $env:USERPROFILE "Ondah backup\$(Get-Date -Format 'yyyy-MM-dd HH.mm.ss')"
    $some = $false
    foreach ($name in 'Inbox', 'Todo', 'Keep', 'Read') {
        $dir = Join-Path $from $name
        if (Test-Path -LiteralPath $dir) {
            New-Item $to -ItemType Directory -Force | Out-Null
            Copy-Item -LiteralPath $dir -Destination (Join-Path $to $name) -Recurse
            $some = $true
        }
    }
    if ($some) { Say "Copied your notes to $to" }
}

# The two apps by others. None of them stops Setup: each says how it went.
function Add-Handy {
    foreach ($dir in "$env:LOCALAPPDATA\Handy", "$env:ProgramFiles\Handy") { if (Test-Path -LiteralPath (Join-Path $dir 'handy.exe')) { Say 'Handy was already here'; return } }
    Say 'Installing Handy'
    $p = Start-Process (Join-Path $here 'handy-setup.exe') -ArgumentList '/S' -Wait -PassThru
    if ($p.ExitCode) { throw "it stopped with code $($p.ExitCode)" }
    Say 'Handy is here. Open it once to choose a voice model'
}
function Add-T3 {
    $winget = (Get-Command winget.exe -ErrorAction SilentlyContinue).Source
    if (-not $winget) { throw 'this Windows has no winget. Get it from https://t3.codes/download' }
    # Its usage reports are off before it first starts.
    [Environment]::SetEnvironmentVariable('T3CODE_TELEMETRY_ENABLED', 'false', 'User')
    & $winget list --id T3Tools.T3Code --exact --accept-source-agreements --disable-interactivity | Out-Null
    if (-not $LASTEXITCODE) { Say 'T3 Code was already here'; return }
    Say 'Getting T3 Code from the internet. This can take a few minutes'
    & $winget install --id T3Tools.T3Code --exact --silent --accept-package-agreements --accept-source-agreements --disable-interactivity | Out-Null
    if ($LASTEXITCODE) { throw ('winget stopped with code 0x{0:X8}' -f $LASTEXITCODE) }
    Say 'T3 Code is here. Type AI space in Find to open it'
}

function Add-Ondah($notes) {
    & (Join-Path $here 'install.ps1') -Notes $notes -Node $node -Quiet
    if ($LASTEXITCODE) { throw 'Ondah could not be added.' }
    Set-Switches 'on'
}

# Everything an update replaces. The programs Setup brought stay.
$pieces = 'dist', 'theme', 'licenses', 'install.ps1', 'setup.ps1', 'switches.mjs', 'VERSION', 'LICENSE.txt', 'ondah.ico', 'back.ico'
function Move-Pieces($from, $into, [switch]$Copy) {
    New-Item $into -ItemType Directory -Force | Out-Null
    foreach ($p in $pieces) {
        $a = Join-Path $from $p; $b = Join-Path $into $p
        if (-not (Test-Path -LiteralPath $a)) { continue }
        if (Test-Path -LiteralPath $b) { Remove-Item -LiteralPath $b -Recurse -Force }
        if ($Copy) { Copy-Item -LiteralPath $a -Destination $b -Recurse } else { Move-Item -LiteralPath $a -Destination $b }
    }
}
function Write-Result($ok, $version, $words) {
    New-Item $kept -ItemType Directory -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $kept 'update.json'), (ConvertTo-Json -Compress @{ ok = $ok; version = $version; words = $words }))
}

# Puts a new version in place of the old one. If anything goes wrong, the old one comes back.
function Update-Ondah($at) {
    $new = $here
    $version = (Get-Content -LiteralPath (Join-Path $new 'VERSION') -TotalCount 1).Trim()
    $old = Join-Path $To 'before-update'
    $script:here = $To
    $script:node = Join-Path $To 'node.exe'
    if (-not (Test-Path -LiteralPath $node)) { Write-Result $false $version 'Setup''s folder was not found, so nothing was changed.'; exit 1 }
    try {
        $setup = & $node (Join-Path $env:LOCALAPPDATA 'Ondah\helper.mjs') '--setup'
        if ($LASTEXITCODE) { throw 'the notes folder is not known' }
        Copy-Notes ($setup | ConvertFrom-Json).notes
        if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force }
        Stop-Helper
        Stop-Seelen $at
        Move-Pieces $To $old
        Move-Pieces $new $To -Copy
        Add-Ondah ''
        Write-Result $true $version ''
        if (Test-Path $myKey) { Set-ItemProperty $myKey -Name 'DisplayVersion' -Value $version }
    } catch {
        $why = $_.Exception.Message
        $end = 'Nothing was changed'
        if (Test-Path -LiteralPath $old) {
            try { Stop-Helper; Move-Pieces $old $To; Add-Ondah ''; $end = 'The version you had is back' } catch { $end = "Run Ondah Setup again: the version you had did not come back ($($_.Exception.Message))" }
        }
        Write-Result $false $version "$end. The reason: $why"
        Start-Seelen $at
        exit 1
    }
    Start-Seelen $at
    Remove-Item -LiteralPath $old -Recurse -Force -ErrorAction SilentlyContinue
}

try {
    $at = Find-Seelen
    switch ($Do) {
        'stop' { Stop-Helper }
        'off' { Stop-Seelen $at }
        'on' { if ($at) { Start-Seelen $at } }
        'update' { Update-Ondah $at }
        'extras' {
            $missed = 0
            foreach ($name in $Extras.Split(',', [StringSplitOptions]::RemoveEmptyEntries)) {
                $title = @{ handy = 'Handy'; t3 = 'T3 Code' }[$name]
                try { switch ($name) { 'handy' { Add-Handy } 't3' { Add-T3 } } }
                catch { $missed++; Say "$title is not here: $($_.Exception.Message)" }
            }
            exit $missed
        }
        'install' {
            Say 'Looking for your notes'
            $ask = @((Join-Path $here 'dist\helper\helper.mjs'), '--setup')
            if ($Notes) { $ask += $Notes }
            $answer = & $node $ask
            if ($LASTEXITCODE) { exit 3 }
            $found = ($answer | ConvertFrom-Json).notes
            Say "Your notes are in $found"
            Copy-Notes $found

            if ($at -and $at.Store -and $at.Version -lt $needs) {
                Say 'Seelen UI from the Microsoft Store is too old. Update it there, then run this again.'
                exit 5
            }
            if (-not $at -or $at.Version -lt $needs) {
                Say 'Installing Seelen UI. Windows will ask for permission'
                New-Item $kept -ItemType Directory -Force | Out-Null
                $new = -not $at
                try { $p = Start-Process (Join-Path $here 'seelen-setup.exe') -ArgumentList '/S' -Verb RunAs -Wait -PassThru }
                catch { Say 'Windows did not get permission to install Seelen UI, and Ondah needs it.'; exit 5 }
                $at = Find-Seelen
                if ($p.ExitCode -or -not $at) { Say "Seelen UI could not be installed (code $($p.ExitCode))."; exit 5 }
                if ($new) { Set-Content -LiteralPath (Join-Path $kept 'installed-seelen') -Value 'yes' }
            }
            Say "Seelen UI $($at.Version) is here"

            Stop-Seelen $at
            Get-Place | Out-Null
            Say 'Adding Ondah'
            Add-Ondah $found
            Start-Seelen $at
            Say 'Ondah is on'
        }
        'uninstall' {
            Stop-Seelen $at
            Set-Switches 'off'
            & (Join-Path $here 'install.ps1') -Remove -Node $node -Quiet
            # What Find knew about your files. The reader may need a moment to let go of it.
            $index = Join-Path $env:LOCALAPPDATA 'OndahIndex'
            for ($i = 0; $i -lt 10 -and (Test-Path -LiteralPath $index); $i++) { Remove-Item -LiteralPath $index -Recurse -Force -ErrorAction SilentlyContinue; if (Test-Path -LiteralPath $index) { Start-Sleep -Milliseconds 600 } }
            if ($Seelen -and $at -and -not $at.Store) {
                Say 'Removing Seelen UI. Windows will ask for permission'
                try { Start-Process (Join-Path $at.Dir 'uninstall.exe') -ArgumentList '/S' -Verb RunAs -Wait } catch { Say 'Seelen UI is still there. You can remove it in Windows Settings.' }
            } elseif ($at) { Start-Seelen $at }
            Remove-Item -LiteralPath (Join-Path $kept 'installed-seelen') -ErrorAction SilentlyContinue
            Say 'Ondah is off. Your notes are where they were'
        }
    }
    exit 0
} catch {
    Say "Something went wrong: $($_.Exception.Message)"
    exit 1
}
