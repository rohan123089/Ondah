# Ondah

A calm look and a quieter way of working on Windows. Paper by day, warm ink by night.

Ondah sits on top of [Seelen UI](https://github.com/eythaann/Seelen-UI), which replaces the
Windows taskbar, app menu, Alt+Tab and notifications. Windows itself stays as it is underneath.

![The desktop by day](docs/pictures/desktop-day.png)
![All windows by night](docs/pictures/all-windows-night.png)

These pictures are drawn from Seelen's own styles, not taken on a real laptop.

## What is here

| Folder | What it is | Used from |
|---|---|---|
| `theme/` | The look of the top bar, dock, app menu, Alt+Tab, all windows and small panels | Stage 2 |
| `chrome-theme/` | A dark ink band for Chrome and a paper new tab page | Stage 2 |
| `title-bar/` | Ink-drop pictures for minimize, maximize, restore and close | Stage 7 |
| `docs/title-bar.md` | How to give every window the dark, thin bar | Stage 2 |
| `tools/` | Checks the theme against Seelen's source and draws the pictures above | Any time |

## Put it on

1. Install Seelen UI from the Microsoft Store, version 2.8.13 or later, and open it once.
2. On this page choose **Code**, then **Download ZIP**, and unzip it.
3. In that folder, right-click an empty spot, choose **Open in Terminal**, and run:

   ```
   powershell -ExecutionPolicy Bypass -File .\install.ps1
   ```

4. Restart Seelen UI. In its settings, under themes, turn on **Ondah**.
5. For Chrome: open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**
   and pick the `chrome-theme` folder. Keep that folder; Chrome reads it from there.
6. For the thin dark bar on every window, follow [docs/title-bar.md](docs/title-bar.md).

Day and night follow the Windows light and dark setting.

## Take it off

- **The look:** run `powershell -ExecutionPolicy Bypass -File .\install.ps1 -Remove`, then restart Seelen UI.
- **Everything:** quit Seelen UI. The normal Windows taskbar comes back.
- **Chrome:** Settings, Appearance, **Reset to default**.

## Not tried yet

The styles compile with the same compiler version Seelen uses, and every name in them exists in
Seelen's source. Nothing here has run on a real Windows laptop yet, including `install.ps1`.

## License

Not decided yet. Seelen UI is AGPL-3.0; Ondah doesn't include any of its code. See [PARTS.md](PARTS.md).
