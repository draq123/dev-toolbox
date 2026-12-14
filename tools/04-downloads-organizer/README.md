# downloads-organizer

Turns a chaotic `~/Downloads` folder into `Documents/`, `Images/`, `Archives/`, `Installers/`, and friends. Preview first, sort when ready, and undo the whole batch if you change your mind.

## Usage

```bash
# Always look before you leap
node bin/organize-downloads.js --dry-run

# Sort the real Downloads folder
node bin/organize-downloads.js

# Sort a different folder, only files older than 7 days
node bin/organize-downloads.js ~/Desktop/dump --age 7

# Keep watching and sort new downloads as they arrive
node bin/organize-downloads.js --watch

# Put everything from the last run back
node bin/organize-downloads.js --undo
```

```text
Images (3)
  ✔ screenshot-2026-01-02.png → Images/
  ✔ logo-final-final.png → Images/
Documents (1)
  ✔ invoice-1042.pdf → Documents/

Moved: 4 files (undo with --undo)
```

## Categories

| Folder | Extensions (defaults) |
|--------|----------------------|
| `Images` | jpg, jpeg, png, gif, webp, svg, bmp, heic, tiff, avif, psd |
| `Documents` | pdf, doc(x), xls(x), ppt(x), txt, md, rtf, csv, epub, odt, pages |
| `Archives` | zip, rar, 7z, tar, gz, bz2, xz, tgz, iso |
| `Installers` | exe, msi, dmg, pkg, deb, rpm, appimage, apk, msix |
| `Audio` | mp3, wav, flac, aac, ogg, m4a, wma, opus |
| `Video` | mp4, mkv, mov, avi, webm, wmv, flv, m4v |
| `Code` | js, ts, py, go, rs, java, c/cpp/h, json, yml, html, css, sh, ps1, sql |
| `Other` | everything else |

Override the mapping with `--config rules.json`:

```json
{
  "categories": {
    "Screenshots": [".png", ".jpg"],
    "Books": [".epub", ".pdf"],
    "Torrents": [".torrent"]
  }
}
```

## Safety

- **`--dry-run`** prints every planned move without touching a file.
- **`--undo`** replays the journal (`~/.downloads-organizer/journal.jsonl`) backwards and removes empty category folders.
- Name collisions get a numbered suffix: `report (1).pdf`.
- Hidden files are skipped unless you pass `--include-hidden`.
- Files still open in another program (`EBUSY`/`EPERM`) are left for the next run instead of failing the batch.

## Options

| Flag | Meaning |
|------|---------|
| `--dir <path>` | Folder to organize (default `~/Downloads`) |
| `--dry-run` | Preview only |
| `--age <days>` | Only touch files older than N days |
| `--watch` | Keep running, sort new arrivals (1.5s debounce) |
| `--undo` | Restore the last run |
| `--config <file>` | Custom category JSON |
| `--journal <file>` | Where to remember moves |
| `--include-hidden` | Include dotfiles |
| `--json` | Machine-readable moves |

## Tests

```bash
node --test
```

Uses temp directories, including an apply-then-undo round trip and a collision check.
