# Tab Session → Markdown

A tiny Manifest V3 extension that turns all your open tabs into a clean, grouped Markdown checklist or a JSON snapshot. No account, no cloud, no "sync" service: everything happens locally and leaves as a file or the clipboard.

## Install

### Chrome, Edge, Brave, Opera

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder (`tools/08-tab-session-export`).
4. Pin the extension, then click its icon.

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and pick `manifest.json` in this folder.

Firefox treats temporary add-ons as session-only; for a permanent install it needs to be signed (or loaded as an unsigned extension in Developer Edition).

## What you get

The popup shows a live preview with these controls:

- **All windows** — include tabs from every browser window, not just the current one.
- **Group by domain** — collapse a hundred tabs into `### github.com`, `### docs.google.com`, ...
- **Skip pinned** — leave pinned tabs out of the export.
- **Copy Markdown** — puts the checklist on your clipboard.
- **`.md` / `.json`** — downloads a file named `tabs-<timestamp>.md|json`.

Markdown output looks like:

```markdown
# Tab session — 2026-01-14 09:12

### example.com

- [Release notes](https://example.com/releases)
- [Status](https://example.com/status)

### github.com

- [draq123/dev-toolbox](https://github.com/draq123/dev-toolbox)

_5 tabs exported 2026-01-14 09:12._
```

Browser-internal pages (`chrome://`, `about:`, `chrome-extension://`, ...) are skipped automatically. Titles are escaped and URLs containing spaces or parentheses are wrapped in `<...>` so the Markdown stays valid.

JSON output:

```json
{
  "exportedAt": "2026-01-14T09:12:00.000Z",
  "windows": [
    { "window": 1, "tabs": [{ "title": "Release notes", "url": "https://example.com/releases", "pinned": false, "active": true }] }
  ],
  "totalTabs": 5
}
```

## Privacy

- The only permission requested is `tabs`, which is what lets the popup read titles and URLs.
- No network requests. No analytics. No storage of your session.
- Files are created with a local Blob URL and the normal browser download flow.

## Files

```
manifest.json   MV3 manifest (Chrome + Firefox metadata)
popup.html      Popup layout
popup.css       Styling
popup.js        Tab collection, preview, copy/download
export.js       Pure formatting helpers (also unit-tested in Node)
icons/          Generated PNG icons (16/48/128)
scripts/        Icon generator (node scripts/make-icons.mjs)
test/           Node tests for the formatters
```

## Development

```bash
# Regenerate icons (pure zlib, no dependencies)
node scripts/make-icons.mjs

# Test the Markdown/JSON formatters
node --test
```

After editing `popup.js` or `export.js`, reload the extension from the extensions page.
