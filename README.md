# Ondah

A calm look and a quieter way of working on Windows. Paper by day, warm ink by night.

Ondah sits on top of [Seelen UI](https://github.com/eythaann/Seelen-UI), which replaces the
Windows taskbar, app menu, Alt+Tab and notifications. Windows itself stays as it is underneath.

![Home by day](docs/pictures/home-day.png)
![The desktop by day](docs/pictures/desktop-day.png)
![All windows by night](docs/pictures/all-windows-night.png)

Home is the real screen with made-up notes, opened in a browser. The other two are drawn from
Seelen's own styles. None were taken on a real laptop yet.

## What is here

| Folder | What it is | Used from |
|---|---|---|
| `theme/` | The look of the top bar, dock, app menu, Alt+Tab, all windows and small panels | Stage 2 |
| `screens/`, `widgets/` | Home and Memo | Stage 3 |
| `helper/` | The only part that touches your notes. Reachable from this laptop only | Stage 3 |
| `dist/` | Home, Memo and the helper, built and ready to install | Stage 3 |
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

   Add `-LookOnly` at the end to put on the theme without Home and Memo. Those two need
   [Node](https://nodejs.org) 20 or later. **Back up your notes folder before the first time.**

4. Restart Seelen UI. In its settings, turn on the theme **Ondah**, then the widgets
   **Ondah Home** and **Ondah Memo**.
5. For Chrome: open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**
   and pick the `chrome-theme` folder. Keep that folder; Chrome reads it from there.
6. For the thin dark bar on every window, follow [docs/title-bar.md](docs/title-bar.md).

Day and night follow the Windows light and dark setting.

## Home and Memo

- **Your sites:** press **Change** beside them to add, rename, reorder or remove one.
- **Your calendar:** in the same place, paste a calendar's private link. Ondah only reads from it.
- **Memo:** press Ctrl+Alt+Space anywhere, type, press Enter. If another app already uses that
  shortcut, change one of them. One clear thing is saved at once. Anything else is shown first, so
  you can pick its place. A memo for Claude or another assistant waits in your Inbox until stage 6.
- **If the helper is off:** memos wait on this laptop and are saved when it is back.
- **If Home doesn't show in Seelen:** the installer prints a line that opens it in a browser.

The helper writes only in `Inbox`, `Todo`, `Read`, `Keep` and `Plan`. It never deletes or renames a
note. Your settings are in `%APPDATA%\Ondah\settings.json`.

## Take it off

- **Ondah:** run `powershell -ExecutionPolicy Bypass -File .\install.ps1 -Remove`, then restart Seelen UI. Your notes and settings stay.
- **Everything:** quit Seelen UI. The normal Windows taskbar comes back.
- **Chrome:** Settings, Appearance, **Reset to default**.

## Not tried yet

Nothing here has run on a real Windows laptop. What has been checked: the styles against Seelen's
source, Home and Memo in Chromium with made-up notes, and `install.ps1` with stand-in folders. The
first things to find out are whether Seelen lets a widget reach the helper, and whether you can type
in Home.

## Work on it

```
npm install
npm test
npm run build
node tools/screens.mjs <picture folder>
```

## License

Not decided yet. Seelen UI is AGPL-3.0; the built widgets in `dist/`
include its widget library, so sharing them means following that license. See [PARTS.md](PARTS.md).
