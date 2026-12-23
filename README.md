# Orbit — Personal browser

Orbit is a small personal browser. It has a compact, Brave-style window: a horizontal tab strip, one toolbar, a start page with a search box and top sites, a shields panel, bookmarks, history and a simple settings page. The interface is plain HTML, CSS and JavaScript. An optional Electron runtime loads real web pages.

## Install Orbit

Grab a ready build from the [Releases](https://github.com/Sp20078/Personal-browser/releases) page:

- **Windows** — run `Orbit-Setup-2.1.0-win-x64.exe` to install Orbit with a Start menu and desktop shortcut. `Orbit-2.1.0-win-x64.exe` is a portable copy that runs without installing. The builds are not code-signed, so Windows SmartScreen may ask you to confirm.
- **Linux** — download `Orbit-2.1.0-linux-x86_64.AppImage`, make it executable (`chmod +x Orbit-2.1.0-linux-x86_64.AppImage`), then run it. If FUSE is missing, start it with `./Orbit-2.1.0-linux-x86_64.AppImage --appimage-extract-and-run`.

The installers are made by electron-builder. To build them yourself:

```bash
npm install
npm run dist:linux   # AppImage in dist/
npm run dist:win     # NSIS installer and portable .exe in dist/ (needs Wine on Linux)
```

Pushing a tag like `v2.1.0` runs the `Build installers` GitHub Actions workflow, which builds both files and attaches them to the release.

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

## Features

- **Tabs** — horizontal tab strip with favicons, close buttons, a loading spinner, reopen closed tab and a private tab that is not saved to history.
- **Toolbar** — back, forward, reload, new tab, an omnibox with history/bookmark suggestions, a bookmark star, shields, extensions and a menu.
- **Start page** — search box that uses the default search engine, top sites with add and remove.
- **Search engines** — DuckDuckGo, Brave Search, Startpage, Google and Bing. Import more from an OpenSearch XML address or add one by hand with a `%s` search template in Settings.
- **Orbit Shields** — shows blocked trackers and ads per site and this session, with switches for tracker blocking and HTTPS-only, and a "Forget this site" button.
- **History and bookmarks** — saved on this device, with simple lists, open and remove.
- **Find in page** (`Ctrl/⌘ F`) and **zoom** (`Ctrl/⌘` +/−/0, or the menu).
- **Extensions** — in the desktop app, load unpacked Chrome extensions and keep them between restarts. "Open Chrome Web Store" opens the store in a tab.

## Extensions and the Chrome Web Store

Chrome Web Store does not let other browsers install extensions with its "Add to Chrome" button. Orbit supports Chrome extensions in the Electron runtime by loading an **unpacked extension folder**:

1. Download the extension folder (or unzip the `.crx` file) somewhere on disk. The folder must contain `manifest.json`.
2. Open Orbit, click the extensions button, then **Load unpacked extension**.
3. Pick the folder. Orbit loads it and remembers it for the next start.

Electron supports a subset of Chrome extension APIs, and Manifest V3 support is partial, so some store extensions will not work. Each extension runs with the permissions Orbit already denies to pages (camera, microphone, location and notifications are blocked by default).

The loader is in `electron/main.cjs` (`loadUnpackedExtension`, `removeExtensionById`, `loadStoredExtensions`); the list is saved to `orbit-extensions.json` in Electron's user data folder.

## Search engine import

Settings → **Import search engine**:

- Paste an OpenSearch XML address (for example `https://example.com/opensearch.xml`) and press **Fetch engine from XML**. Orbit runs the request from the desktop process (the web preview uses `fetch`, which some sites block with CORS).
- Or type a name and a search address that contains `%s`, such as `https://example.com/search?q=%s`.
- The new engine becomes the default right away and appears in the search engine list. Remove it from Settings.

The parser is `parseOpenSearch` in `lib/core.js`.

## Files

- `index.html` — window shell (tab strip, toolbar, popovers, content)
- `styles.css` — compact Brave-style dark layout
- `app.js` — state, tabs, navigation, keyboard shortcuts and start
- `ui.js` — view markup, popovers and toolbar/chrome updates
- `bridge.js` — dialogs, find in page, zoom and the Electron bridge
- `lib/core.js` — pure helpers shared with Electron main: URL/search resolution, OpenSearch parsing, tracker host list, time and byte labels
- `electron/main.cjs` — window, isolated page views, shields request filter, find, zoom, popups as new tabs, extension loader, search import
- `electron/preload.cjs` — safe `window.orbit` bridge
- `build/` — app icon used by the installers
- `.github/workflows/release.yml` — builds the Windows and Linux installers on a tag
- `tests/` — runtime contract tests and core unit tests

## Shortcuts

- `Ctrl/⌘ + T` new tab, `Ctrl/⌘ + W` close tab, `Ctrl/⌘ + Shift + T` reopen closed tab, `Ctrl/⌘ + Shift + P` private tab
- `Ctrl/⌘ + L` or `/` focus the address bar, `Ctrl/⌘ + F` find in page, `Ctrl/⌘ + D` bookmark
- `Ctrl + Tab` / `Ctrl + Shift + Tab` next and previous tab, `Alt + ←/→` back and forward, `F5` or `Ctrl/⌘ + R` reload
- `Ctrl/⌘` `+`, `−`, `0` zoom in, out and reset; `Esc` closes dialogs, panels and the find bar

## Notes

- The web preview shows search and page states and saves data in localStorage (`orbit:v3`). Live pages, tracker blocking, extension loading and OpenSearch import through the desktop process work in Electron.
- Electron does not support Chrome Web Store "Add to Chrome" installs. Only unpacked extension folders can be loaded.
- Installers are not code-signed. Windows may show a SmartScreen warning.

## License

MIT
