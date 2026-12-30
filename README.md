# Orbit — Personal browser

Orbit is a small personal browser. It has a compact, Brave-style window: a horizontal tab strip, one toolbar, a start page with a search box and top sites, a shields panel, bookmarks, history and a simple settings page. The interface is plain HTML, CSS and JavaScript. An optional Electron runtime loads real web pages.

## Install Orbit

Grab a ready build from the [Releases](https://github.com/Sp20078/Personal-browser/releases) page (current version: **2.2.0**):

| System | File | Notes |
| --- | --- | --- |
| Windows, installer | `Orbit-Setup-2.2.0-x64.exe` | Adds Start menu and desktop shortcuts. Updates itself. |
| Windows, portable | `Orbit-2.2.0-win-x64.exe` | Runs without installing. Does not update itself. |
| Linux | `Orbit-2.2.0-linux-x86_64.AppImage` | Run `chmod +x Orbit-2.2.0-linux-x86_64.AppImage`, then start it. Updates itself. |

- If FUSE is missing on Linux, start the AppImage with `./Orbit-2.2.0-linux-x86_64.AppImage --appimage-extract-and-run`.
- The builds are not code-signed yet. Windows SmartScreen may ask you to confirm. See [Code signing](#code-signing).
- Each release has a `SHA256SUMS.txt` file with the SHA-256 checksum of every `.exe` and `.AppImage` file.

Check a download before you run it:

```bash
# Linux (put SHA256SUMS.txt in the same folder)
sha256sum -c SHA256SUMS.txt
```

```powershell
# Windows PowerShell: compare the output with the line in SHA256SUMS.txt
Get-FileHash .\Orbit-Setup-2.2.0-x64.exe -Algorithm SHA256
```

## Auto-update

The Windows installer and the Linux AppImage check GitHub Releases for a new version about 4 seconds after start. When a new version is ready, Orbit downloads it in the background, then asks you to restart. On "Restart now" it installs the update and starts again. Updates need a release with `latest.yml` (Windows) or `latest-linux.yml` (Linux) attached. The build workflow attaches these files when a `v*` tag is pushed.

The portable Windows `.exe` cannot update itself. Download the new file by hand.

## Build the installers

The installers are made by electron-builder. To build them yourself:

```bash
npm install
npm run dist:linux   # AppImage in dist/
npm run dist:win     # NSIS installer and portable .exe in dist/ (needs Wine on Linux)
```

Pushing a tag like `v2.2.0` runs the `Build installers` GitHub Actions workflow. The workflow runs the unit tests (`test` job), opens Orbit on a virtual display for the GUI smoke check (`smoke` job), builds the Linux and Windows files, and attaches the installers, update files (`latest.yml`, `latest-linux.yml`), blockmap and `SHA256SUMS.txt` to the release.

## Run locally

```bash
npm install
npm start
```

For the web preview (no live pages, no tracker blocking):

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

## Tests

```bash
npm test
```

GUI smoke check: it starts Electron, loads the window, checks the preload bridge and the shields channel, runs scripted clicks in the Memory view (save, error text, undo, long note, edit form, right-click menu and duplicate toast, sync overwrite list and Restore old copy), checks AI Memory mode against a local test provider, then loads, reloads and removes a temporary unpacked extension.

```bash
npm run smoke                       # needs a display
xvfb-run -a npm run smoke           # headless Linux (what CI runs)
```

## Features

- **Tabs** — horizontal tab strip with favicons, close buttons, a loading spinner, reopen closed tab and a private tab that is not saved to history. The browser menu also has **Duplicate tab** and **Reopen closed tab**.
- **Toolbar** — back, forward, reload, new tab, an omnibox with history/bookmark suggestions, a bookmark star, shields, extensions and a menu.
- **Start page** — search box that uses the default search engine, top sites with add and remove.
- **Search engines** — DuckDuckGo, Brave Search, Startpage, Google and Bing. Import more from an OpenSearch XML address or add one by hand with a `%s` search template in Settings.
- **Orbit Shields** — shows blocked trackers and ads per site and this session, with switches for tracker blocking and HTTPS-only, and a "Forget this site" button.
- **History and bookmarks** — saved on this device, with simple lists, open and remove.
- **Find in page** (`Ctrl/⌘ F`) and **zoom** (`Ctrl/⌘` +/−/0, or the menu).
- **Extensions** — in the desktop app, load unpacked Chrome extensions, reload them after you edit the folder, and keep them between restarts. "Open Chrome Web Store" opens the store in a tab.
- **Auto-update** — the Windows installer and the Linux AppImage update from GitHub Releases.
- **New tab and home buttons** — the plus button in the tab strip or the toolbar opens a new tab. The home button returns to the Orbit start page in the current tab.
- **Wallpapers** — the start page has nine built-in wallpapers (Aurora, Midnight, Sunset, Ocean, Forest, Ember, Violet haze, Slate and None). Pick one in Settings → Appearance. They are pure CSS, so they work offline.

## Extensions and the Chrome Web Store

Chrome Web Store does not let other browsers install extensions with its "Add to Chrome" button. Orbit supports Chrome extensions in the Electron runtime by loading an **unpacked extension folder**:

1. Download the extension folder (or unzip the `.crx` file) somewhere on disk. The folder must contain `manifest.json`.
2. Open Orbit, click the extensions button, then **Load unpacked extension**.
3. Pick the folder. Orbit loads it and remembers it for the next start.
4. After you change files in the folder, click ↻ on the extension to load it again. Click × to remove it.

### What works and what does not

Electron supports a part of the Chrome extension APIs. Orbit cannot make a Chrome-only extension work. Current limits (see the [Electron extension docs](https://electronjs.org/docs/latest/api/extensions)):

| Feature | Status in Orbit |
| --- | --- |
| Load an unpacked folder (`.crx` files do not load) | Works |
| Remember, list, reload, remove loaded extensions | Works |
| Manifest V3 | Partial — Electron supports a subset of MV3 APIs |
| `content_scripts`, `host_permissions`, `chrome.scripting`, `chrome.runtime`, `chrome.storage`, `chrome.tabs`, `chrome.webRequest` | Supported with limits listed in the Electron docs |
| `chrome.action` toolbar button and popup | Not supported — Orbit has no extension toolbar |
| Chrome Web Store "Add to Chrome" install | Not supported by Electron |
| Camera, microphone, location, notifications, display capture | Denied by default for all pages and extensions |
| Extension sync across devices | No — extensions and `chrome.storage.sync` stay on one device |

Each extension runs with the permissions Orbit already denies to pages. Some store extensions will not load or will work only in part.

The loader is in `electron/main.cjs` (`loadUnpackedExtension`, `loadStoredExtensions`, `reloadExtensionById`, `removeExtensionById`); the list is saved to `orbit-extensions.json` in Electron's user data folder.

## Search engine import

Settings → **Import search engine**:

- Paste an OpenSearch XML address (for example `https://example.com/opensearch.xml`) and press **Fetch engine from XML**. Orbit runs the request from the desktop process (the web preview uses `fetch`, which some sites block with CORS).
- Or type a name and a search address that contains `%s`, such as `https://example.com/search?q=%s`.
- The new engine becomes the default right away and appears in the search engine list. Remove it from Settings.

The parser is `parseOpenSearch` in `lib/core.js`.

## Code signing

The Windows and Linux builds are not code-signed yet. To sign the Windows installer (the NSIS setup file and the portable `.exe`), add two repository secrets to `Sp20078/Personal-browser`:

- `WINDOWS_CSC_LINK` — your code-signing certificate (`.pfx`/`.p12`) as base64 text, or a URL to it.
- `WINDOWS_CSC_KEY_PASSWORD` — the password for that certificate.

The `windows` job in `.github/workflows/release.yml` passes these secrets to electron-builder. When both are set, electron-builder signs the files with `signtool`. When they are empty, the job builds unsigned files as before. A certificate comes from a certificate authority, or from a free program for open-source projects such as SignPath Foundation. Linux AppImage files are not code-signed; use `SHA256SUMS.txt` to check them.

## Files

- `index.html` — window shell (tab strip, toolbar, popovers, content)
- `styles.css` — compact Brave-style dark layout
- `extras.css` — start page wallpapers and the plus / home button styles
- `app.js` — state, tabs, navigation, keyboard shortcuts and start
- `ui.js` — view markup, popovers and toolbar/chrome updates
- `bridge.js` — dialogs, find in page, zoom and the Electron bridge
- `lib/core.js` — pure helpers shared with Electron main: URL/search resolution, OpenSearch parsing, tracker host list, time and byte labels
- `electron/main.cjs` — window, isolated page views, shields request filter, find, zoom, popups as new tabs, extension loader, search import
- `electron/preload.cjs` — safe `window.orbit` bridge
- `electron/updater.cjs` — checks GitHub Releases and asks to restart after an update downloads
- `electron/smoke.cjs`, `scripts/smoke.cjs` — GUI smoke check (`npm run smoke`)
- `tests/` — runtime contract tests, core unit tests and the renderer script order test

## Shortcuts

- `Ctrl/⌘ + T` new tab, `Ctrl/⌘ + W` close tab, `Ctrl/⌘ + Shift + T` reopen closed tab, `Ctrl/⌘ + Shift + P` private tab
- `Ctrl/⌘ + L` or `/` focus the address bar, `Ctrl/⌘ + F` find in page, `Ctrl/⌘ + D` bookmark
- `Ctrl + Tab` / `Ctrl + Shift + Tab` next and previous tab, `Alt + ←/→` back and forward, `F5` or `Ctrl/⌘ + R` reload
- `Ctrl/⌘` `+`, `−`, `0` zoom in, out and reset; `Esc` closes dialogs, panels and the find bar

## Notes

- The web preview shows search and page states and saves data in localStorage (`orbit:v3`). Live pages, tracker blocking, extension loading and OpenSearch import through the desktop process work in Electron.
- Electron does not support Chrome Web Store "Add to Chrome" installs. Only unpacked extension folders can be loaded.

## License

MIT

## AI assistant

The ✦ button in the toolbar opens the assistant side panel. It can summarize the active page, list key points, explain the page simply, summarize selected text, compare all open tabs and answer a question about the page. Page text goes to the provider you choose only when you ask.

To ask about saved Memory, click **Use Memory** (it stays pressed), type a question and press **Ask**. Or click **Summarize Memory** for a short overview of saved items. The mode searches saved Memory items for the words in the question and sends up to 8 items to your provider only when you ask. Each item includes its title, address, text, note and tags, cut to 2,500 characters. If no word matches, it uses the most recent saved items. Answers cite item titles: a saved page title opens the page, and a note title shows as plain text.

Click ⚙ in the panel to set up a provider:

| Provider | Key | Address |
| --- | --- | --- |
| OpenAI | Yes | Fixed (`https://api.openai.com/v1`) |
| OpenRouter | Yes | Fixed (`https://openrouter.ai/api/v1`) |
| Ollama (local) | No | Fixed (`http://127.0.0.1:11434/v1`) |
| Custom OpenAI-compatible | Optional | An `https://` address, or `http://localhost` |

- The AI settings (provider, model, address) are saved in `orbit-store.json` in Electron's user data folder. The file has a schema version, and old files are upgraded on load. A file that cannot be read is kept as `orbit-store.json.broken` and Orbit starts with a fresh store.
- The API key stays in the Electron main process, in `orbit-ai-key.json`. When the system key store is available, Electron's `safeStorage` encrypts it. Web pages, the chat and the store file never contain the key.
- Page text is read in the main process, cut to about 12,000 characters, and sent with a system prompt that marks page text as untrusted data (so text on a page cannot give the AI orders). The page title and URL go with it so answers can name their source.
- Chat history stays in memory for the current run only. Nothing from the chat is saved.
- Limits: answers can be wrong. Sites without readable text (canvas apps, PDFs, most video pages) give no summary yet. Memory mode needs at least one saved item and an AI provider. The assistant needs the desktop app; the web preview only shows a hint.
- Files: `lib/store-core.js`, `lib/ai-core.js`, `lib/assistant-ui.js`, `electron/store.cjs`, `electron/ai.cjs`. Tests: `tests/store.test.cjs`, `tests/ai-provider.test.cjs`, `tests/ai-core.test.cjs`, `tests/ai-ui.test.cjs`.

## Memory

The ▤ button in the toolbar (or Menu → Memory) opens the Memory view. It lists saved pages, selections, images and notes on this device.

Ways to save:

- **Page**: click **Save current tab page** in the Memory view, or right-click a page in any tab and pick **Save page to memory**. Orbit stores the title, address and up to 20,000 characters of page text.
- **Selection**: select text on a page, then right-click and pick **Save selection to memory**, or click **Save selection** in the Memory view while the page is still in the tab.
- **Image**: right-click an image on a page and pick **Save image to memory**. The image is downloaded (or decoded from a page data URL) and saved as a file in `orbit-memory/` in Electron's user data folder. Images must be 3 MB or smaller and one of PNG, JPEG, GIF, WebP, SVG, AVIF or BMP.
- **Note**: type in the quick note box in the Memory view and click **Add note**.

Each saved item has a title, a note, tags and an optional collection. Open **Edit note, tags and collection** on an item to change them. The form stays open after **Save**. Use the × button on an item row to remove the item. Create collections and click a collection or tag chip to filter the list. The search box matches all words in a query and ranks matches in this order: title, tags, note, address, page text.

Deleting an item or a collection shows an **Undo** button in the toast for about 6 seconds. A deleted image file stays until that window ends. After that the delete is final.

**Export JSON** (in the Memory view) opens a save dialog and writes a file with `format: "orbit-memory"`, `version: 1`, the collections and the items. Saved images are included inside the export as base64 `dataUrl` values.

**Import JSON** opens a file picker and reads a file written by **Export JSON**. It adds items and collections that are not in Memory yet. It skips an item with the same id or the same content (same page address, note, selection or image). Collections with the same name merge into one. A bad file shows an error and leaves Memory unchanged. Duplicate items count as skipped in the result message.

### Sync Memory through a folder

Click **Choose sync folder** and pick a folder that a file sync tool keeps on both computers (for example a Dropbox, OneDrive, iCloud, Syncthing or Nextcloud folder). Orbit writes `orbit-memory-sync.json` in that folder. It syncs after each change and when the Memory view opens: it reads the file, merges both copies and writes the merged copy back. The file includes saved images as base64 data. **Sync now** runs a sync by hand.

Before each sync, Orbit saves a backup in `orbit-memory-backups/` in the sync folder. The backup has the local copy and the sync file copy from before the merge. Orbit keeps the 10 newest backups and any backup needed by a listed conflict.

When a sync replaces or removes a local item because another device has a newer copy or a delete mark, the Memory view lists that item as overwritten. Click **Restore old copy** to put the local version back from the backup. The restored copy gets a new saved time, so the next sync sends it to the other device. For a clock conflict (see the sync rules), the local copy was kept, so **Restore old copy** puts the other computer's copy back instead. Click **Dismiss** to clear the list without restoring.

Sync rules:

- Items match by id. When both computers changed the same item, the newer saved time wins.
- When the two saved times of a changed item are more than 5 minutes apart, the clocks may differ. Orbit keeps the local copy and lists the item as a conflict. It does not pick one copy. The backup holds both copies.
- Items that exist on only one computer are kept.
- Two items with the same content are kept once (the newer one wins).
- A delete reaches the other computer through a deletion mark. An edit made after the delete keeps the item.
- Collections match by id or name; a collection removed on one computer is removed on the other.
- Let the folder finish syncing before you use the other computer. Before Orbit writes the sync file, it checks the file again. If another computer changed the file after Orbit read it, Orbit reads the fresh copy and merges again. If the file keeps changing, Orbit stops without a change and shows an error.
- Sync uses a folder, not an Orbit account. The folder needs a local file path that keeps file times.

Memory shows the first 40 matches. When there are more, **Show more** adds 40 at a time. Images load only for cards on screen, so a large Memory list stays light.

Keyboard and screen readers: filter chips expose a pressed state, the item count and errors are live regions, the item list takes focus after a delete or undo, and every button and icon has a label. Text fields, summaries and links show a focus ring.

- Items and collections live in `orbit-store.json` under `memory` (up to 2,000 items and 60 collections). Image files live in `orbit-memory/` and are removed when you delete the item.
- Right-click saves show a message such as “Page saved to memory”. A duplicate shows “already in memory”. Right-click saves also send a change event to the open Memory view, so the list updates at once.
- Right-click menu: drawn inside the page with dark colours, so its text stays readable on light and dark themes. Escape or a click outside closes it.
- Duplicate saves: saving the same page again refreshes its text and keeps its note, tags and collection. A repeated note, selection or image reuses the existing item.
- Memory needs the desktop app. In the web preview the view opens but only shows a hint.
- Limits: page text is cut to 20,000 characters and notes to 4,000. Pages with no readable text (canvas apps, PDFs) cannot be saved as pages yet. Folder sync is not an Orbit account, and it needs a local file path that keeps file times.
- Files: `lib/memory-core.js` (pure helpers: item checks, tags, search, export shape), `electron/memory.cjs` (store access, image files, export and sync backups), `lib/memory-ui.js` (Memory view), `lib/page-menu.js` and `electron/tab-preload.cjs` (right-click menu). Tests: `tests/memory-core.test.cjs`, `tests/memory.test.cjs`, `tests/memory-ui.test.cjs`.
