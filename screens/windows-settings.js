// Windows' own settings, by the words people use for them.
const P = "ms-settings:";
export const SETTINGS = [
  ["File extensions", "Show the .pdf or .docx at the end of names", "show hide file name extensions types hidden files explorer folder options", "control.exe folders"],
  ["Default apps", "What opens which file", "default apps open with program file type browser", `${P}defaultapps`],
  ["Display", "Size, brightness, screens", "display screen resolution scale brightness monitor external", `${P}display`],
  ["Night light", "", "night light blue warm", `${P}nightlight`], ["Sound", "", "sound volume speaker microphone output input", `${P}sound`],
  ["Wi-Fi", "", "wifi wireless internet network", `${P}network-wifi`], ["VPN", "", "vpn", `${P}network-vpn`], ["Bluetooth and devices", "", "bluetooth headphones devices pair", `${P}bluetooth`],
  ["Printers and scanners", "", "printer scanner print", `${P}printers`], ["Mouse", "", "mouse pointer scroll", `${P}mousetouchpad`], ["Touchpad", "", "touchpad gestures swipe", `${P}devices-touchpad`],
  ["Typing", "", "typing keyboard autocorrect spelling", `${P}typing`], ["Language", "", "language region keyboard layout", `${P}regionlanguage`], ["Date and time", "", "date time clock zone", `${P}dateandtime`],
  ["Notifications", "", "notifications do not disturb focus", `${P}notifications`], ["Power and battery", "", "power battery sleep saver", `${P}powersleep`], ["Storage", "What takes up room", "storage space disk full clean", `${P}storagesense`],
  ["Installed apps", "Remove or change an app", "installed apps uninstall remove program", `${P}appsfeatures`], ["Startup apps", "What starts with Windows", "startup apps start boot", `${P}startupapps`],
  ["Windows Update", "", "windows update updates", `${P}windowsupdate`], ["Windows Security", "", "security virus defender firewall threat protection", "windowsdefender:"], ["Privacy", "", "privacy permissions camera location", `${P}privacy`],
  ["Accounts", "", "account sign in password email user", `${P}yourinfo`], ["Sign-in options", "", "pin fingerprint face password hello sign in", `${P}signinoptions`], ["Colors", "Light and dark", "colors theme dark light mode accent", `${P}colors`],
  ["Background", "", "background wallpaper picture", `${P}personalization-background`], ["Fonts", "", "fonts typeface", `${P}fonts`], ["Clipboard", "History of what you copied", "clipboard history copy paste", `${P}clipboard`],
  ["About this laptop", "", "about system specs ram processor name version", `${P}about`], ["Accessibility", "", "accessibility text size magnifier narrator", `${P}easeofaccess`], ["Recovery", "", "recovery reset restore", `${P}recovery`],
  ["Task Manager", "", "task manager processes memory cpu", "taskmgr.exe"], ["Device Manager", "", "device manager drivers", "devmgmt.msc"], ["Control Panel", "The older settings", "control panel", "control.exe"],
].map(([name, more, words, open]) => ({ name, more, words: `${name} ${words}`, open }));
