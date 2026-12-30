# The ink band on every window

Seelen doesn't draw window title bars, so this part uses [Windhawk](https://windhawk.net) and one
Windows setting. Do it after Seelen has been running well for a few days.

## 1. The color

Install Windhawk, then the mod **Auto Custom Titlebar Colors**. In its settings turn on
**Use Hex Input** for both modes and enter:

| | Active window | Inactive window |
|---|---|---|
| Light mode | `1F1B16` | `5A5146` |
| Dark mode | `3D352B` | `2A251E` |

Settings, Calculator and the Store ignore this. Office apps may keep their own color.

To undo: turn the mod off in Windhawk.

## 2. The height

This makes the bar thinner in apps that use the normal Windows bar. Go down in steps. Sign out
and back in after each one, and stop when the title or buttons get cut off.

Run in Terminal:

```
reg add "HKCU\Control Panel\Desktop\WindowMetrics" /v CaptionHeight /t REG_SZ /d -240 /f
```

`-240` is 16 pixels. Windows starts at `-330`, which is 22. The goal is a bar of about 20 pixels
in total, borders included, so the last number is found by trying. Chrome, Explorer, Notepad and
Terminal keep their own height.

To undo: run the same line with `-330`, then sign out and back in.

## 3. The buttons (stage 7)

The pictures in `title-bar/pictures` are made for the mod **Caption Buttons Customizer**. Leave
this for later: the mod has to change the Windows part that draws every window, so it comes last.
