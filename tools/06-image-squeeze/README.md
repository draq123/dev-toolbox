# image-squeeze

Batch-shrinks images for the web: converts to WebP, downscales anything wider than a limit, and strips EXIF/GPS/camera metadata for privacy. Metadata stripping and PNG/JPEG container surgery are pure JavaScript; pixel conversion uses the best encoder available on your machine.

## Usage

```bash
# Convert a folder to WebP (max 1920px wide, quality 82)
node bin/image-squeeze.js assets/ --out dist/

# Recursive, with a tighter budget
node bin/image-squeeze.js public/ --recursive --max-width 1200 --quality 75 --out public-optimized/

# Privacy pass only: strip GPS/camera data, keep the original format and pixels
node bin/image-squeeze.js photos/ --strip-only --format original --out cleaned/

# See what would happen
node bin/image-squeeze.js assets/ --out dist/ --dry-run
```

```text
✔ hero.jpg → hero.webp
   2.41 MB → 184.2 KB (-92%)
```

## Encoders

First one found wins:

| Encoder | Install |
|---------|---------|
| `sharp` | `cd tools/06-image-squeeze && npm install sharp` |
| `cwebp` | `brew install webp`, `choco install webp`, or your package manager |
| ImageMagick | `brew install imagemagick`, `choco install imagemagick` |
| ffmpeg | `brew install ffmpeg`, `choco install ffmpeg` |

No encoder? The tool still works with `--strip-only --format original`, and tells you exactly what to install if you ask for WebP.

## What gets stripped

- **JPEG**: APP1 (EXIF/XMP), APP13 (IPTC/Photoshop), COM comments. JFIF and ICC colour profile are preserved, so colours do not shift.
- **PNG**: `eXIf`, `tEXt`, `zTXt`, `iTXt`, `tIME` chunks.
- **WebP/AVIF** output from every encoder above is metadata-free by default.

GPS coordinates, camera make/model, and timestamps are removed without re-encoding, so there is no quality loss in strip-only mode.

## Options

| Flag | Meaning |
|------|---------|
| `--out <dir>` | Output folder (default: `name.min.webp` next to each input) |
| `--max-width <px>` | Downscale wider images only (default 1920) |
| `--quality <1-100>` | Encoder quality (default 82) |
| `--format <fmt>` | `webp`, `jpeg`, `png`, `original` |
| `--strip-only` | Metadata only, no re-encode |
| `--recursive` | Walk input folders |
| `--no-strip` | Keep metadata from the source |
| `--force` | Overwrite existing outputs |
| `--dry-run` | Print the plan |
| `--json` | Machine-readable results |

## Tests

```bash
node --test
```

Builds synthetic JPEG and PNG files, strips them, and asserts that EXIF/comments/text chunks are gone while pixel data and JFIF survive.
