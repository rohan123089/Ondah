# Parts

What Ondah uses from others. Seelen UI and the Windhawk mods are installed on their own, unchanged.

| Part | Version | License | How it's used |
|---|---|---|---|
| [Seelen UI](https://github.com/eythaann/Seelen-UI) | Checked against commit `63c14f8`; needs 2.8.13 or later | AGPL-3.0 | Installed on its own, unchanged. The theme names its parts and overrides their look |
| [Seelen's widget library](https://www.npmjs.com/package/@seelen-ui/lib) | 2.9.0 | AGPL-3.0 | Built into `dist/widgets`. Sharing those files means sharing their source under the same license |
| [Focuser](https://github.com/aadeshrao123/Focuser) | Checked against 0.11.5 | MIT | Installed on its own, unchanged. The helper asks its command tool to turn one list on and off |
| [Claude Code](https://code.claude.com/docs) | Checked against 2.1.358 | Anthropic's terms | Installed on its own. The helper starts it for one job at a time, with nothing but its own notes reader |
| [T3 Code](https://github.com/pingdotgg/t3code) | Source read at `6cb74ac9` | MIT | Installed on its own, unchanged. Find opens it in the AI space |
| calm ports (rohan123089/calm-ports) | `acac482` | Rohan's own | Memo rules and Kula's file formats, rewritten in JavaScript in `helper/src/memo.mjs` and `helper/src/kula.mjs`. The phone's Memo tests came along |
| [ical.js](https://github.com/kewisch/ical.js) | 2.2.1 | MPL-2.0 | Reads calendars. Built into `dist/helper`, unchanged |
| [Handy](https://github.com/cjpais/Handy) | 0.10.3 | MIT | Its own installer, unchanged, inside Setup as a choice |
| [Node.js](https://nodejs.org) | See `setup/build.sh` | MIT | `node.exe`, unchanged, inside Setup |
| Suggestion for the day, labels | calm ports | Rohan's own | `Guesser.kt` and `LabelSense.kt` rewritten in `helper/src/guess.mjs` and `helper/src/labels.mjs`, checked with the phone's own tests |
| Message sorting | calm ports | Rohan's own | `InboxLogic.kt` and `MessageInbox.kt` rewritten in `screens/messages.js`, checked with the phone's test cases |
| Reader | calm ports | Rohan's own | `Article.kt` and part of `Links.kt` and `ReadList.kt`, rewritten in `helper/src/article.mjs` |
| Find's sums, slips and habits | calm ports | Rohan's own | `QuickCalc.kt`, `UniversalSearch.kt` and `SearchMemory.kt`, rewritten in `screens/find-smart.js` |
| Day plan | calm ports | Rohan's own | One note, the same rules here (`helper/src/kula.mjs`) and there (`PlanNote.kt`) |
| Folder apps | Kula, `electron/folderApps.cjs` | Rohan's own | The same `space.md` and page tools, rewritten for the helper in `helper/src/apps.mjs` |
| Kula's sync | `ba453f8` | Rohan's own | Copied unchanged into `helper/src/kula-sync/` |
| [unpdf](https://github.com/unjs/unpdf) | 0.12.2, with Mozilla's PDF.js inside | MIT, Apache-2.0 | Reads the words in PDFs for Find. Built into `dist/helper/reader.mjs`, unchanged |
| Organizer | `0f9287b` | Rohan's own | How Find looks inside files follows its `text-index.mjs`, rewritten with a database in `helper/src/library.mjs` and `reader.mjs`. Scans come from the store it shares (contract v1), read only |
| Kula | read in December 2026 | Rohan's own | The privacy rules in `helper/src/privacy.mjs` follow its `privacyZones.cjs` |
| [Newsreader](https://github.com/productiontype/Newsreader) | `@fontsource-variable/newsreader` 6.0.2, Latin | OFL-1.1 | Font, inside `theme/shared/_fonts.scss` |
| [IBM Plex Sans](https://github.com/IBM/plex) | `@fontsource-variable/ibm-plex-sans` 6.0.1, Latin | OFL-1.1 | Font, inside `theme/shared/_fonts.scss` |
| [Auto Custom Titlebar Colors](https://windhawk.net/mods/auto-custom-titlebar-colors) | 1.2.0 | See its page | Installed through Windhawk, unchanged |
| [Caption Buttons Customizer](https://windhawk.net/mods/caption-buttons-customizer) | Stage 7 | MIT | Installed through Windhawk, unchanged |
| [grass](https://github.com/connorskees/grass) | 0.13.4 | MIT | Only in `tools/compile`, to check the styles |

Font licenses are in `licenses/`.
