# Orbit — Personal browser

Orbit is a calm personal browser with a plain HTML/CSS/JavaScript interface and an optional Electron desktop runtime. Version 2 adds vertical tabs, spaces, a real history and bookmark store, shields, a filterable command palette, a find bar, zoom, private tabs and a bigger set of keyboard shortcuts.

## Run locally

For the full desktop browser, install dependencies and start Electron:

```bash
npm install
npm start
```

For a UI-only preview, use any static file server:

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

The UI-only preview saves your data in the browser and shows search and page states. Live pages, tracker blocking and site-data clearing work in the Electron runtime.

## Tests

```bash
npm test
```

The tests use Node's built-in test runner: URL/search resolution, tracker matching, time labels and source contracts for the UI and the Electron runtime.

## What is new in version 2

### Design and features taken from Brave

- **Orbit Shields**: a toolbar panel that shows how many trackers and ads were blocked on the current site and this session. The desktop runtime cancels requests to known ad and analytics hosts (see `TRACKER_HOSTS` in `lib/core.js`).
- **HTTPS only**: typed `http://` addresses upgrade to `https://` before loading (on by default, switch in Shields or Settings).
- **Trackers are off until you allow them**: camera, microphone, location, notifications and display capture are denied by default in the desktop runtime.
- **Private tabs**: a private tab is not written to history and is not saved or restored after a restart.
- **Forget this site**: removes the site from history and, in the desktop app, clears its cookies and storage.
- **Default private search**: DuckDuckGo is the default engine, with Brave Search, Startpage, Google and Bing in Settings.

### Design and features taken from Zen Browser

- **Vertical tabs sidebar** with an Essentials section for pinned tabs that stay visible in every space.
- **Spaces**: named, colour-coded workspaces. Each has its own tabs; add and delete spaces from the sidebar or Settings.
- **Focus mode**: hides the sidebar and side panel for a single, quiet column.
- **Collapsible sidebar** for compact use.
- **Command palette** (`Ctrl/⌘ K`) that filters commands, open tabs, bookmarks, history and a web-search fallback as you type, with arrow-key and Enter control.
- **Five accent themes**: Nebula, Aurora, Solar, Rose and Tide.
- **Calm dark glass look**: soft aurora blobs, quiet borders and one accent colour per space.

### Design and features taken from Firefox

- **Working History view**: grouped by day, searchable, with one-click open and remove, plus Clear history.
- **Bookmarks**: star button in the toolbar (`Ctrl/⌘ D`), saved list in the Saved view.
- **Address bar suggestions**: open tabs and the current entry are suggested; bookmarks, quick links and history appear as you type.
- **Find in page** (`Ctrl/⌘ F`) with match counts in the desktop app.
- **Zoom** (`Ctrl/⌘` +/−/0) with the current level shown in the status bar.
- **Tab search**: palette lists open tabs when you type.
- **Reopen closed tab** (`Ctrl/⌘ Shift T`), private tab (`Ctrl/⌘ Shift P`), next/previous tab (`Ctrl+Tab` / `Ctrl+Shift+Tab`).
- **Links that ask for a new window open in a new Orbit tab** instead of replacing the current page.

### General improvements

- Tabs, spaces, history, bookmarks, quick links, settings and zoom persist in local storage (`orbit:v2`).
- Home page shows real recent activity and real local-data usage.
- Quick links can be added and removed in Settings; the "Customize" button jumps there.
- Real back/forward history in the preview, per-tab loading rings and a loading bar.
- Quick links and spaces can be created from small in-app dialogs (no browser `prompt`, which Electron does not support).
- Keyboard focus styles, ARIA roles on tabs, switches and listboxes, and reduced-motion support.

## Controls

- Submit the omnibox to search with the chosen engine or load an HTTP/HTTPS URL.
- Select `+` in the sidebar to add a tab; click a tab or its `×` to switch and close. Click `◇` to pin a tab to Essentials.
- Click a space pill to switch space; `＋` creates a new space.
- Click a quick-launch card to open it in the active tab.
- Use `Ctrl/⌘ K` for the command palette, `Ctrl/⌘ L` for the address bar, `Ctrl/⌘ F` to find in page, `Ctrl/⌘ B` to toggle the sidebar, `Ctrl/⌘ D` to bookmark, and `Ctrl/⌘ Shift F` for focus mode.
- The full shortcut list is in Settings.

## Files

- `index.html` — page shell
- `styles.css` — layout, themes and views
- `app.js` — state, tabs, spaces, navigation, palette, find, shortcuts and the desktop bridge
- `views.js` — view markup and rendering helpers (home, page, history, bookmarks, settings, tabs, activity)
- `panels.js` — shields panel and the small dialogs for spaces, quick links and data clearing
- `lib/core.js` — pure helpers shared by the UI and Electron main (URL resolution, tracker list, time and byte labels)
- `electron/main.cjs` — window, isolated views, shields request filter, find, zoom, permissions
- `electron/preload.cjs` — safe `window.orbit` bridge
- `tests/` — runtime contract tests and core unit tests

## Notes

- In the UI-only preview, tracker blocking, live page loading and real find-in-page are not active; the controls are saved so the same settings apply when you start the desktop app.
- The project repositories were not changed. This site only links to and describes them.

## License

MIT
