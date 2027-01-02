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
| `theme/` | The look of the app menu, Alt+Tab, all windows and small panels | Stage 2 |
| `screens/`, `widgets/` | Home, Memo, the dock and ink drop, the study clock, sticky notes, Find, All windows and Claude's answers | Stages 3 to 6 |
| `helper/` | The only part that touches your notes. Reachable from this laptop only | Stage 3 |
| `dist/` | Home, Memo and the helper, built and ready to install | Stage 3 |
| `chrome/` | The extension: closes other sites while you study, sorts tabs | Stage 7 |
| `chrome-theme/` | A dark ink band for Chrome and a paper new tab page | Stage 2 |
| `title-bar/` | Ink-drop pictures for minimize, maximize, restore and close | Stage 7 |
| `docs/title-bar.md` | How to give every window the dark, thin bar | Stage 2 |
| `setup/` | Makes the one-file Ondah Setup | Any time |
| `tools/` | Checks the theme against Seelen's source and draws the pictures above | Any time |

## Put it on

Download [Ondah-Setup.exe](https://github.com/rohan123089/Ondah/raw/download/Ondah-Setup.exe) and open it. It has everything inside: Seelen UI, Ondah and the Node it runs on.
Handy and T3 Code are choices in Setup. T3 Code comes from the internet, Handy is inside.

1. Windows may say it protected your PC, because the file isn't signed. Choose **More info**, then **Run anyway**.
2. Setup copies your `Inbox`, `Todo`, `Keep` and `Read` folders to `Ondah backup` in your user folder, installs
   Seelen UI if it is missing (Windows asks for permission once), adds Ondah and turns it on.
3. Seelen asks once for each kind of thing Ondah's parts may do. Choose **Allow**.

**To go back:** the shortcut **Back to normal Windows** on the desktop closes it all until you next sign in or choose
**Turn Ondah on** in the Start menu. To take it off for good, remove **Ondah** in Windows Settings under Apps. If the
screen is ever stuck, press Ctrl + Shift + Esc, choose **Run new task** and type `explorer`.

Two extras are still by hand: the [thin dark bar on every window](docs/title-bar.md), and the Chrome look (in
`chrome://extensions` turn on **Developer mode**, choose **Load unpacked**, pick `chrome-theme`).

The first start asks what to call you, what you work toward, which sites you use, where your calendar is, and light or dark. Everything can be
skipped, and changed later in **Ondah settings**, under More in the corner. Light or dark is Windows' own setting.

Day and night follow the Windows light and dark setting.

**To update:** open the ink drop, choose **More**, then **Check for updates** under **Ondah**. It gets the small update from the
`updates` branch on GitHub, checks it, and puts it on in about a minute. If anything goes wrong, the version you had comes back.
It needs no GitHub login.

**To put out a new version:** write what changed in `CHANGES.md`, raise `setup/VERSION`, commit and push `main`, then run
`tools/publish.sh`. It tests, builds and pushes the update. The workflow in `.github/workflows` makes a GitHub release with the
whole Setup; start it by hand.

The Setup file people download is on the branch `download`. Replace it there when it should be newer.

To make the Setup file yourself, see `setup/build.sh`. From this folder without Setup, `install.ps1` still works.

## The dock and the ink drop

There is no bar on top, and nothing takes room from your windows.

- **The dock** is your apps by name. Point at the short line at the bottom of the screen. A dot means open, the orange line is
  the app in front. Point at a name to see its windows live; click one to go there, or close it with ×. Right-click a name to keep it, take it out, close it or quit it completely.
  What is playing sits at its end, with previous, pause and next; click the song for the whole player.
  Names are never cut to make room. When they don't all fit, apps that aren't open wait behind a button such as **4 more**.
- **The ink drop** in the bottom right corner spreads into the time, battery, Wi-Fi, Bluetooth, sound, brightness and messages.
  It turns orange when the battery is low. **Hide the drop** hides it and the short line; the corner and the edge still answer.
  Ctrl+Alt+Q opens it from the keyboard.
- **Drives:** a plugged-in USB drive shows in the drop with **Eject**. If something still uses it, it says so and stays in.
- **App speed:** under **More** in the drop. Choose after how long an unused app runs quietly (Windows' own efficiency mode; it starts **Off**), and which apps to **Leave alone**. Apps that play or use the microphone, browsers and Windows itself are never slowed. **Quit** closes an app's windows first; if one asks to save, Ondah stops there.
- **More** in the drop has every drive and Bluetooth device, where sound comes from, the microphone, airplane mode, the hotspot,
  and doors to Windows' own pages such as night light, second screen, cast and VPN. **Other devices** opens Windows' own list for
  anything that isn't a drive. Airplane mode turns off Wi-Fi and Bluetooth, and later brings back what was on.
- **Messages** in the drop are sorted by who needs an answer, and each says why. Newsletters, other apps and quiet people are
  folded with a count, never left out. Click one to open it, put it off, or mark the person important or quiet. Opening takes
  you to the app; answers are written there. Only names you marked are remembered, never message text. While you study it says
  **Held**, unless somebody important wrote.
- Both follow the mouse to your other screen, and step aside for anything that fills the screen.
- Seelen's own dock stays on without showing. Windows brings its taskbar back when that dock is off.

## Home and Memo

- **What today is for:** when there is no plan yet, Home suggests one thing: a near exam, something due, or rest. **Yes** puts it
  first in the day's plan, **Something else** lets you write your own. It asks once a day and stays quiet at night and during events.
- **Inbox:** correct the words of a new memo and pick its place. Under **Sorted this week** you can move a memo, bring it back or
  delete it. **Undo** takes back the last step, and never overwrites something your phone changed since.
- **Your sites:** open **Pages**, then **Change sites**, to add, rename, reorder or remove one.
- **Your calendar:** in the same place, paste a calendar's private link. Ondah only reads from it.
- **Memo:** press Ctrl+Alt+Space anywhere, type, press Enter. If another app already uses that
  shortcut, change one of them. One clear thing is saved at once. Anything else is shown first, so
  you can pick its place. A memo for ChatGPT, Antigravity or Instinct waits in your Inbox.
- **If the helper is off:** memos wait on this laptop and are saved when it is back.
- **If Home doesn't show in Seelen:** the installer prints a line that opens it in a browser.

## To read and Find

- **To read**, under **Memo** beside the Inbox, is the same list as on your phone. A link opens as only its words, and stays in `Saved/` for
  reading without internet. If a site doesn't give its page, it says so and offers the original. Videos and posts open on their own page.
- Only pages on your list are fetched, with no account or cookies, and never an address on your own network.
- **Find** also does sums (`15% of 84`, Enter copies the answer), offers "call mum tomorrow at 5pm" as a to-do, knows first letters
  (`gc` for Google Calendar), forgives one slip, and learns what you usually pick. What it learns stays on this laptop.

## Your own apps

A folder in your notes with an HTML page and a `space.md`, as in Kula, is an app here too. Understory is one. Type its name in
Find, or press **Open Understory** on Home while you study. In **Ondah settings** you pick which app goes with studying.

- It opens in a window of its own, also when Kula is closed. It can read and change files in its own folder only.
- How a file was before its first change of the day stays for two weeks in `%APPDATA%\Ondah\apps-before`. Kula's History doesn't see these changes.
- Apps that use Kula's shared question record, such as the Practice Map, still open in Kula.

## Give to Claude

![Claude's answers on Home](docs/pictures/claude-answers.png)

Write **Ask Claude to…** in Memo, or type anything in Find and pick **Give to Claude**. Then forget it.
Claude works in the background, one job at a time, and Home says when an answer or a question is
waiting. While you study, nothing about it shows.

This needs [Claude Code](https://code.claude.com/docs/en/setup), signed in once. It uses your Claude
plan and its limits. The helper finds it by itself.

- **What Claude can do:** find and read your notes. That is all. It can't change, send or run anything,
  and it can't use the web. It can't read PDFs or pictures yet, only notes.
- **What it never gets:** any note with a `privacy` other than `open`, and the folders closed in Kula
  under AI access. Until you change those, they are Personal Documents, Records, Photos and Receipts.
  Notes it does read are sent to Anthropic, as when you paste them into Claude.
- **Where it goes:** your request is a note in `Read/Claude/Tasks`, and the answer one in `Read/Claude/Results`.
- **If something goes wrong:** Home says what and offers to try again. A job goes on after a restart.
  One job may take 20 minutes at most.

## AI space

Type **AI space** in Find. It opens a space of its own with [T3 Code](https://github.com/pingdotgg/t3code)
for longer work with Claude, Codex, Antigravity and others. It isn't offered while you study. To set it up:

```
winget install T3Tools.T3Code
setx T3CODE_TELEMETRY_ENABLED false
```

The second line turns off its usage reports. Unlike Give to Claude, agents in T3 Code can change files
and run commands, so check what you allow there.

## Your phone

Keep, your to-dos, the Inbox, To read, your day plan and Claude's answers stay the same on the laptop, in
Kula on the phone and in calm ports. It goes through Kula's own encrypted online copy.

Kula does this only while it is open. So that it also works with Kula closed, connect Ondah once: in Kula,
Settings, **Pair phone or another computer**, **Copy pairing text**. Then open **Ondah settings** (More, in the corner) and paste
it under **Your phone**. Treat that code like a password. Windows locks it to your sign-in.

- **How fast:** the laptop sends a change within a second or two, and looks for changes from the phone
  every minute. The phone looks when you open calm ports or Kula, and about every 15 minutes otherwise.
- **Both changed the same note:** different lines are combined. For the same line the newer one stays, and
  the other copy goes to `_Quarantine/sync-conflicts`.
- **No internet:** everything waits and goes out later. Home says so when it lasts more than an hour.
- **Not included:** PDFs, voice recordings and your other folders. Those still travel the way Kula sends them.
- The day plan is in `Todo/Plan` and Claude's jobs and answers in `Read/Claude`, because Kula syncs only
  `Keep`, `Inbox`, `Todo` and `Read`. calm ports reads and writes the same plan, so filling it
  in on the phone at night puts it on Home in the morning, and a tick or a skip on either shows on both. That needs the calm
  ports version with the shared plan, connected to your Kula folder and to Kula.

## Study

Press **Start** on Home. A small clock beside the ink drop shows the time left. Point at it for Memo, Pause, Leave and Done. Seelen goes to
a space called Study on every screen and lets only messages from your Windows priority list through.
Done ticks the task in your plan. Leave takes ten seconds, so you can change your mind. Afterwards
the space and messages from before come back.

To also close other websites, open **Pages** on Home, then **Change sites**, mark the sites you need with **Study**, and add Ondah to
Chrome with the steps shown there. It also works in Edge and Brave. Then:

- Only your study sites, and signing in with Google or Microsoft, open while the clock runs. Without a marked site, nothing is closed.
- Other tabs fold into a group called **Later**. They are not closed or reloaded, so half-written text stays.
- **I need this to study** lets one more site through until the session ends.
- Pause and Done open everything again. So does Ondah stopping: after about a minute without it, nothing stays closed.
- Private windows are left alone, unless you allow the extension there, which also closes sites in them.

The Ondah button in Chrome sorts tabs into groups and can put them back. Groups you made yourself stay as they are. It also offers to
save tabs nobody opened for three days to **To read**, and closes a tab only once its link is saved. Titles and addresses of open tabs go
to Ondah on this laptop, for Find, and are not written down. Leave Developer mode on in Chrome, or it turns the extension off.
When you take Ondah off, remove the extension in `chrome://extensions` too.

[Focuser](https://github.com/aadeshrao123/Focuser/releases) still works if you have it, but Windows may block it.

## Pages

**Pages** on Home starts empty. **Name and sort** opens it in a window of its own. Paste an address, or choose **Add from open tabs**, and give the page any name. Make groups, and drag pages
between them (Alt and the arrow keys do the same). A click opens the page in a window of its own, signed in as in Chrome; with the
extension, a page that is already open comes forward instead. The group called **Study** also says what stays open while you study.

Open windows follow your sorting: the bottom bar shows them by your names, in your order, and All windows has a shelf for each group.
To tell which window is which page, Ondah needs the Chrome extension, or a page that is the only one from its site.

It is all kept in one note, `Pages/Pages.md`: a heading is a group, a line with a link is a page. You can change it in Kula too.

## Sticky notes

Choose **Sticky note** in the ink drop. Notes hang from the top edge, and nothing is there while you have none. The first line is the title, and more lines make a list. Typing
the name of a note that is already in Keep offers to pin that one. Three is the most. Unpinning
leaves the note in Keep. Sticky notes and the study clock don't show in shared screens.

## Find or open

Press the **Windows key** (or Alt+Space). Left is there at once: windows, apps, pages, files by name and Windows' own settings.
Right fills in a moment later with the words inside your files, scans too. Tab goes across, Enter opens, Ctrl+Enter shows a file in its folder.

- A space parts words. A space at the end means the word is finished. The same spacing comes first.
- It looks in your own folders, your folders on C: and your notes. Change that in **Ondah settings**, Where Find looks.
- A separate reader fills the list at the lowest priority (`helper/src/reader.mjs`). On battery it only reads names. The list is `%LOCALAPPDATA%\OndahIndex`, and goes when Ondah goes.
- Scans come from Organizer's shared store. Without Organizer they are found by name only.
- Not read: files that are only in the cloud, photos, notes marked `privacy: local`, and anything named like a password or key.

The last line on the left always saves what you typed as a memo. Notes open in Kula. While you study, only your study sites show.

It can also do a few things by name: **All windows**, **Show Home**, **Tidy windows**, **New sticky
note**, **Back to Windows** and **Exam mode**. Exam mode closes Seelen, Focuser, Handy and Ondah, and
says if Windhawk is still running. Do a practice run with the exam program before you rely on it.

PowerToys Run also uses Alt+Space. Change one of them if you have both. Seelen asks once before Find
may open files, and once before it may switch windows. Choose Allow.

## All windows

Press Ctrl+Win+W, or press Win+Tab for Seelen's own. Each space is a shelf. Type to find a window,
with a large preview beside the list. While you study, only the study shelf shows. The pictures are the
last ones Seelen took, so a window you haven't looked at for a while can show an older picture.

For the touchpad: Windows Settings, Bluetooth & devices, Touchpad, Advanced gestures. Set the
three-finger swipe up to a custom shortcut and press Ctrl+Win+W. Set left and right to Seelen's space
shortcuts, Ctrl+Win+Left and Ctrl+Win+Right.

The helper writes only in `Inbox`, `Todo`, `Read` and `Keep`. It never renames a note. It removes one only when
you deleted it on another device, and then keeps a copy in `_Quarantine/sync-deleted`.
Your settings are in `%APPDATA%\Ondah\settings.json`.

## Take it off

Remove **Ondah** in Windows Settings, under Apps. It asks whether Seelen UI should go too. Your notes stay.
Without Setup: `powershell -ExecutionPolicy Bypass -File .\install.ps1 -Remove`.

## Not tried yet

On a real Windows laptop, only the look has been seen so far. What has been checked:

- Seelen's own code loads the theme and all seven widgets.
- The widgets run in Chromium with Seelen's widget library and a stand-in for Seelen itself.
- The Chrome extension runs in a real Chromium with made-up sites (`tools/in-chrome.mjs`): closing, covering, coming back, sorting, updating itself.
- Blocking works with Focuser's own command tool, on a scratch list.
- Syncing works between Ondah, Kula's own engine and the phone app's real sync code, with a stand-in online copy,
  also when the connection drops at any point. Not yet with your real online copy, or with Windows locking the code.
- The real Claude Code ran a job against a stand-in for the AI service. It had only the notes reader.
- The plan note is read and written the same way by Ondah and by the phone app's own rules.
- `install.ps1` works with stand-in folders.
- The Setup file holds the right files, and its script handles a new laptop, one that has Seelen, an old Seelen, a refused
  permission and unreadable settings, with stand-ins for Windows. The Setup window itself has not been opened yet.

The branch `windows-test` runs all of it on a real Windows machine at GitHub, once Actions can run
for this account.

## Work on it

```
npm install
npm test
npm run build
node tools/screens.mjs <picture folder>
node tools/dock.mjs <picture folder>
```

## License

Not decided yet. Seelen UI is AGPL-3.0; the built widgets in `dist/`
include its widget library, so sharing them means following that license. See [PARTS.md](PARTS.md).
