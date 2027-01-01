# Assignment Tracker

A Chrome new tab page for deadlines, upcoming events, and a reading list. Edit tasks like a spreadsheet, see what you finished this week, and keep paper notes in Markdown.

![Dashboard with an editable assignment table, four upcoming events, and progress by topic](docs/dashboard.png)

[Install](#install) · [Keyboard shortcuts](#keyboard-shortcuts) · [Calendar](#google-calendar) · [Markdown notes](#markdown-notes)

## Install

1. [Download the source](https://github.com/blobotic/assignment-tracker/archive/refs/heads/main.zip) and unzip it into a folder you plan to keep, or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Open a new tab. Click inside the page to use the keyboard shortcuts.

There’s no build step. The extension uses Manifest V3, plain JavaScript, and CSS.

**Updating an existing install?** Keep the same folder and Chrome profile. Save any local notes path customization, update the files in place, restore that setting, and click **Reload** on the existing extension. Removing the extension can erase its local data.

## Dashboard

Press **N**, type an assignment, and press **Enter**. New tasks start with today’s date and topic `N/A`. Click the date for a calendar, or select the cell with the arrow keys and type a date.

| Type | Result |
| --- | --- |
| `3/14` or `Mar 14` | The next March 14, including today |
| `2027-03-14` | That exact date |
| `tomorrow`, `next fri`, or `+2w` | A date relative to today |

Click a status to cycle through **Not Started → In Progress → Done**. Right-click to flag a quiz or exam, then right-click again to restore the previous status. **All** includes completed rows.

Click a statistic or project bar to filter the table. Finished topics drop out of Project progress. Tasks more than three weeks away fade until you hover over or select them.

## Activity

The heatmap shows 28 weeks of completions. Click a day to filter the list, or click a completed assignment to reopen it. A completion without a recorded date stays in the list but doesn’t count toward a heatmap day.

![Activity with a green 28-week heatmap and dated completion history](docs/activity.png)

## Reading Log

Paste an article, arXiv link, or X/Twitter post into the view. Drag **TO READ** rows to line up what’s next. Click **TO READ** to record the date and move the entry into the read section, newest first.

arXiv entries can fill in the title, authors, categories, and publication date automatically. Other links start with information from the URL. Double-click a title to edit it.

![Reading Log showing a draggable queue above previously read articles, with publication dates and Markdown notes](docs/reading-log.png)

*All three screenshots use fictional examples. A new installation starts empty.*

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| **Ctrl + ← / →** | Switch views |
| **Arrow keys** or **Tab / Shift + Tab** | Move between cells |
| **Enter** / **Esc** | Edit or confirm / cancel |
| **N** | Add an assignment or reading entry |
| **Space** | Toggle assignment completion |
| **F** | Toggle focus mode on the Dashboard |
| **Ctrl + Z** | Undo an assignment change |
| **Delete** | Remove the selected row when outside a text editor |
| **Ctrl + P** | Focus the link field in the Reading Log |
| **Ctrl + C** | Copy the selected reading cell |
| **Page Up / Page Down** | Move through the table or completion history |

## Optional connections

### Google Calendar

Use **＋ Add** for local events, or choose **Schedule → Connect** to show an upcoming agenda from Google Calendar.

1. In [Google Calendar settings](https://calendar.google.com/calendar/r/settings), select a calendar and open **Integrate calendar**.
2. Copy its **Secret address in iCal format**. Paste it directly into the extension and choose **Connect**.
3. Allow access to `calendar.google.com` when prompted. Repeat for additional calendars.

The agenda combines feeds, shows four upcoming events by default, and refreshes about every five minutes while a tracker tab is visible. Choose **Calendar** to change the count, refresh, or disconnect. Disconnecting all feeds brings back local events.

**Keep the feed address private.** Anyone with the secret link can read that calendar. If it leaks, reset it in Google Calendar. Some managed accounts disable these links. [Google’s setup guide](https://support.google.com/calendar/answer/37648?hl=en) explains the options.

### Markdown notes

The notes workflow currently expects a Windows folder. Before using **Notes**, set `notesDirectory` in [background.js](background.js) to match Chrome’s download location. Use forward slashes and a trailing slash, for example `C:/Papers/`. Reload the extension after editing.

Click the filename to create a Markdown note from the template or open a previously registered file. The extension checks the download path before registering a new note. Removing a reading entry leaves the file on disk.

## Data and privacy

Assignments, completion history, reading entries, preferences, and optional calendar links live in the Chrome profile’s local extension storage. Calendar previews use session storage. Notes are separate files on disk.

The tracker sends paper identifiers to arXiv for metadata and fetches connected calendar feeds directly from Google. It has no application server or analytics. Keep private links, notes, exports, and local path changes out of commits.

## License

[MIT](LICENSE). The bundled [ical.js 2.2.1](https://github.com/kewisch/ical.js/tree/v2.2.1) calendar parser is distributed under [MPL 2.0](ical-LICENSE.txt).
