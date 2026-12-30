# Runs only on a throwaway Windows machine (see .github/workflows/windows-test.yml).
$ErrorActionPreference = 'Continue'
$out = Join-Path $PWD 'out'
Start-Transcript (Join-Path $out 'log.txt') | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Win {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[Win]::SetProcessDPIAware() | Out-Null
function Shot($name) {
    $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
    $i = New-Object Drawing.Bitmap $b.Width, $b.Height
    $g = [Drawing.Graphics]::FromImage($i)
    try { $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $i.Save((Join-Path $out "$name.png")) } catch { "shot $name failed: $_" }
    $g.Dispose(); $i.Dispose()
}
function Click($x, $y) { [Win]::SetCursorPos($x, $y) | Out-Null; Start-Sleep -Milliseconds 200; [Win]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [Win]::mouse_event(4,0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 500 }
function Keys([byte[]]$k) { foreach ($x in $k) { [Win]::keybd_event($x,0,0,[UIntPtr]::Zero) }; [array]::Reverse($k); Start-Sleep -Milliseconds 80; foreach ($x in $k) { [Win]::keybd_event($x,0,2,[UIntPtr]::Zero) }; Start-Sleep -Milliseconds 700 }
function Type($t) { [Windows.Forms.SendKeys]::SendWait($t); Start-Sleep -Milliseconds 500 }
function Used($label) {
    $p = Get-CimInstance Win32_Process
    $ids = @($p | Where-Object { $_.Name -match '^(seelen-ui|slu-service)\.exe$' } | ForEach-Object ProcessId)
    do { $n = $ids.Count; $ids = @($ids + ($p | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object ProcessId) | Select-Object -Unique) } while ($ids.Count -gt $n)
    $mb = [math]::Round((Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)
    "MEMORY $label : Seelen and its $($ids.Count) processes use $mb MB"
}

Get-CimInstance Win32_OperatingSystem | Format-List Caption, Version, BuildNumber
"Screen: $([Windows.Forms.Screen]::PrimaryScreen.Bounds)  Interactive: $([Environment]::UserInteractive)"
Set-DisplayResolution -Width 1920 -Height 1080 -Force -ErrorAction SilentlyContinue
Shot '0-before'

# ---- Seelen ----
gh release view --repo eythaann/Seelen-UI --json tagName,assets --jq '.tagName, .assets[].name'
gh release download --repo eythaann/Seelen-UI --pattern '*x64*setup.exe' --dir seelen
$setup = Get-ChildItem seelen -Filter *.exe | Select-Object -First 1
"Installing $($setup.Name), signed by: $((Get-AuthenticodeSignature $setup.FullName).SignerCertificate.Subject)"
Start-Process $setup.FullName -ArgumentList '/S' -Wait
$exe = Get-ChildItem "$env:LOCALAPPDATA", "$env:ProgramFiles" -Recurse -Filter 'seelen-ui.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
"Seelen is at $($exe.FullName)"
$slu = Get-ChildItem $exe.DirectoryName -Filter 'slu.exe' | Select-Object -First 1 -ExpandProperty FullName
Start-Process $exe.FullName -ArgumentList '--silent'
Start-Sleep 30
Shot '1-seelen-plain'
Used 'plain'
Get-Process | Where-Object Name -match 'seelen|slu|WebView' | Format-Table Name, Id
$data = Join-Path $env:APPDATA 'com.seelen.seelen-ui'
Get-ChildItem $data | Format-Table Name, Length

# ---- Ondah ----
$notes = 'C:\made-up-notes'
New-Item "$notes\Inbox", "$notes\Todo", "$notes\Keep" -ItemType Directory | Out-Null
$utf8 = New-Object Text.UTF8Encoding $false
[IO.File]::WriteAllText("$notes\Todo\To-do.md", "- [ ] Hypertension lecture and notes`n- [ ] 20 cardiology questions`n", $utf8)
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Notes $notes
"INSTALL exit code $LASTEXITCODE"
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Format-List ProcessId, CommandLine
Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' | Format-List Ondah
$mine = Get-Content "$env:APPDATA\Ondah\settings.json" -Raw | ConvertFrom-Json

# Turn on the theme and both widgets, the way Seelen's settings do.
Get-Process seelen-ui, slu-service -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 3
Shot '2-seelen-stopped'
$file = Join-Path $data 'settings.json'
node -e "const fs=require('fs'),f=process.argv[1];let s={};try{s=JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))}catch{};s.activeThemes=['@default/theme','@ondah/paper'];s.seasonEvents=false;s.byWidget??={};for(const w of ['@ondah/home','@ondah/memo','@ondah/study','@ondah/notes','@ondah/find','@ondah/windows'])s.byWidget[w]={...s.byWidget[w],enabled:true};fs.writeFileSync(f,JSON.stringify(s,null,2))" $file
Start-Process $exe.FullName -ArgumentList '--silent'
Start-Sleep 30
(New-Object -ComObject Shell.Application).MinimizeAll()
Start-Sleep 2
Shot '3-home'
Used 'with Ondah'

# ---- type a plan on Home ----
$w = [Windows.Forms.Screen]::PrimaryScreen.Bounds.Width; $h = [Windows.Forms.Screen]::PrimaryScreen.Bounds.Height
Click ([int]($w * 0.25)) ([int]($h * 0.42))
Type 'Read the renal chapter'
Shot '4-typed-on-home'
Type '{ENTER}'
Start-Sleep 2
Shot '5-plan-set'
Get-ChildItem "$notes\Plan" -ErrorAction SilentlyContinue | ForEach-Object { "PLAN"; Get-Content $_.FullName }

# ---- Memo, by shortcut and by command ----
Keys @(0x11, 0x12, 0x20)
Start-Sleep 2
Shot '6-memo-by-shortcut'
Type 'Buy milk tomorrow'
Shot '7-memo-typed'
Type '{ENTER}'
Start-Sleep 2
Shot '8-memo-saved'
"TODO"; Get-Content "$notes\Todo\To-do.md" -Encoding UTF8
"INBOX"; Get-ChildItem "$notes\Inbox" | Format-Table Name
Type '{ESC}'
& $slu widget trigger '@ondah/memo'
Start-Sleep 3
Shot '9-memo-by-command'
Type 'Something about dots breathing{ENTER}'
Start-Sleep 2
Shot '10-memo-check'
Type '{ESC}{ESC}'

# ---- windows, dock, overview ----
Start-Process notepad; Start-Process explorer 'C:\'
Start-Sleep 5
Shot '11-windows-open'
Keys @(0x5B, 0x09)
Start-Sleep 2
Shot '12-all-windows'
Type '{ESC}'
[Win]::keybd_event(0x12,0,0,[UIntPtr]::Zero); [Win]::keybd_event(9,0,0,[UIntPtr]::Zero); [Win]::keybd_event(9,0,2,[UIntPtr]::Zero); Start-Sleep 1
Shot '13-alt-tab'
[Win]::keybd_event(0x12,0,2,[UIntPtr]::Zero)

# ---- Find and our own overview ----
Keys @(0x12, 0x20)
Start-Sleep 2
Type 'note'
Shot '13b-find'
Type '{ESC}{ESC}'
& $slu widget trigger '@ondah/windows'
Start-Sleep 3
Shot '13c-all-windows-ours'
Type '{ESC}'

# ---- night ----
Set-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' AppsUseLightTheme 0
Set-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' SystemUsesLightTheme 0
(New-Object -ComObject Shell.Application).MinimizeAll()
Start-Sleep 5
Shot '14-night'

# ---- take it off ----
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Remove
"REMOVE exit code $LASTEXITCODE"
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Format-List ProcessId, CommandLine
Get-Process seelen-ui -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 6
Shot '15-after-ending-seelen'

foreach ($d in "$env:LOCALAPPDATA\com.seelen.seelen-ui", $data) {
    Get-ChildItem $d -Recurse -Include *.log -ErrorAction SilentlyContinue | Where-Object Length -lt 5MB | ForEach-Object { Copy-Item $_.FullName (Join-Path $out "seelen-$($_.Name)") }
}
Copy-Item (Join-Path $data 'settings.json') (Join-Path $out 'seelen-settings.json') -ErrorAction SilentlyContinue
Stop-Transcript | Out-Null
exit 0
