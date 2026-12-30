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
| `screens/`, `widgets/` | Home, Memo, the study bar and sticky notes | Stages 3 and 4 |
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
   **Ondah Home**, **Memo**, **Study** and **Sticky notes**. Turn off **Seasonal events**, which
   swaps the look on some days.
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

## Study

Press **Start** on Home. A small bar shows the time left, Memo, Pause, Leave and Done. Seelen goes to
a space called Study on every screen and lets only messages from your Windows priority list through.
Done ticks the task in your plan. Leave takes ten seconds, so you can change your mind. Afterwards
the space and messages from before come back.

To also close other websites, install [Focuser](https://github.com/aadeshrao123/Focuser/releases)
and its Chrome extension, then press **Change** on Home and mark the sites you need with **Study**.
Allow the extension in Incognito too, or Focuser closes Chrome. Without a marked site, nothing is
blocked. Ondah never closes your other apps, so work running there goes on.

If sites ever stay closed: open Focuser and turn off the list **Ondah study**.

## Sticky notes

Press **+** at the top of the screen. The first line is the title, and more lines make a list. Typing
the name of a note that is already in Keep offers to pin that one. Three is the most. Unpinning
leaves the note in Keep. Sticky notes and the study bar don't show in shared screens.

The helper writes only in `Inbox`, `Todo`, `Read`, `Keep` and `Plan`. It never deletes or renames a
note. Your settings are in `%APPDATA%\Ondah\settings.json`.

## Take it off

- **Ondah:** run `powershell -ExecutionPolicy Bypass -File .\install.ps1 -Remove`, then restart Seelen UI. Your notes and settings stay.
- **Everything:** quit Seelen UI. The normal Windows taskbar comes back.
- **Chrome:** Settings, Appearance, **Reset to default**.

## Not tried yet

Nothing here has run on a real Windows laptop. What has been checked:

- Seelen's own code loads the theme and all four widgets.
- The widgets run in Chromium with Seelen's widget library and a stand-in for Seelen itself.
- Blocking works with Focuser's own command tool, on a scratch list.
- `install.ps1` works with stand-in folders.

The branch `windows-test` runs all of it on a real Windows machine at GitHub, once Actions can run
for this account.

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
