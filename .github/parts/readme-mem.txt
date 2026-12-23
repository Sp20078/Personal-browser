
## Memory

The ▤ button in the toolbar (or Menu → Memory) opens the Memory view. It lists saved pages, selections, images and notes on this device.

Ways to save:

- **Page**: click **Save current tab page** in the Memory view, or right-click a page in any tab and pick **Save page to memory**. Orbit stores the title, address and up to 20,000 characters of page text.
- **Selection**: select text on a page, then right-click and pick **Save selection to memory**, or click **Save selection** in the Memory view while the page is still in the tab.
- **Image**: right-click an image on a page and pick **Save image to memory**. The image is downloaded (or decoded from a page data URL) and saved as a file in `orbit-memory/` in Electron's user data folder. Images must be 3 MB or smaller and one of PNG, JPEG, GIF, WebP, SVG, AVIF or BMP.
- **Note**: type in the quick note box in the Memory view and click **Add note**.

Each saved item has a title, a note, tags and an optional collection. Open **Edit note, tags and collection** on an item to change them. Create collections and click a collection or tag chip to filter the list. The search box matches all words in a query and ranks matches in this order: title, tags, note, address, page text.

**Export JSON** (in the Memory view) opens a save dialog and writes a file with `format: "orbit-memory"`, `version: 1`, the collections and the items. Saved images are included inside the export as base64 `dataUrl` values.

- Items and collections live in `orbit-store.json` under `memory` (up to 2,000 items and 60 collections). Image files live in `orbit-memory/` and are removed when you delete the item.
- Right-click saves send a change event to the open Memory view, so the list updates at once.
- Memory needs the desktop app. In the web preview the view opens but only shows a hint.
- Limits: page text is cut to 20,000 characters and notes to 4,000. Pages with no readable text (canvas apps, PDFs) cannot be saved as pages yet. There is no sync between devices.
- Files: `lib/memory-core.js` (pure helpers: item checks, tags, search, export shape), `electron/memory.cjs` (store access, image files, export), `lib/memory-ui.js` (Memory view). Tests: `tests/memory-core.test.cjs`, `tests/memory.test.cjs`, `tests/memory-ui.test.cjs`.
