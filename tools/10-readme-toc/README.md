# readme-toc

Keeps a README's table of contents and shields.io badges in sync with the document and its manifest (`package.json`, `pyproject.toml`, `Cargo.toml` or `go.mod`). Two commands: update it, or check it in CI.

## Usage

```bash
# Insert/replace the TOC
node bin/readme-toc.js README.md --write

# Add a badge block at the top the first time
node bin/readme-toc.js README.md --write --badges

# Preview without writing
node bin/readme-toc.js README.md --dry-run

# Fail CI when the README is stale
node bin/readme-toc.js README.md --check
```

## Markers

The tool owns everything between these comments and leaves the rest of the file alone:

```markdown
<!-- badges -->
<!-- /badges -->

<!-- toc -->
<!-- /toc -->
```

If there are no TOC markers, the generated TOC is inserted directly after the first heading. Badges are only inserted automatically with `--badges`; after that, the markers keep them updated.

Generated TOC:

```markdown
<!-- toc -->
**Table of contents**

- [Install](#install)
  - [From source](#from-source)
- [Usage](#usage)
<!-- /toc -->
```

Generated badges:

```markdown
<!-- badges -->
[![CI](https://github.com/you/repo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/you/repo/actions/workflows/ci.yml) ![version](https://img.shields.io/badge/version-1.0.0-blue.svg) ![license](https://img.shields.io/badge/license-MIT-green.svg) ![node](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)
<!-- /badges -->
```

## Behaviour

- **ATX headings** (`#`, `##`, ...) and **setext headings** (`===` / `---` underlines).
- **Code fences are ignored**, so `# comments` inside examples never become TOC entries.
- Anchors follow GitHub's slugger, including duplicate suffixes (`#install`, `#install-1`) and Unicode letters.
- `--min-level` / `--max-level` control depth (default 2–4, so the page title is not listed).
- Badges come from the manifest next to the README: version, license, language/runtime version, and an npm/PyPI/crates.io link.
- When the manifest has a `repository` on GitHub and a workflow file exists in `.github/workflows`, a live CI badge is added first.
- Running the tool twice is a no-op the second time; `--check` exits 1 exactly when a write would change something.

## Options

| Flag | Meaning |
|------|---------|
| `--write` | Write changes back (default outside `--check`/`--dry-run`) |
| `--check` | Exit 1 when out of date |
| `--dry-run` | Print the TOC that would be written |
| `--min-level <n>` | First heading level included (default 2) |
| `--max-level <n>` | Last heading level included (default 4) |
| `--badges` | Insert a badge block if none exists |
| `--no-badges` | Ignore badges entirely |
| `--json` | Machine-readable result |

Exit codes: `0` success/up to date, `1` out of date in `--check` mode or unreadable file.

## CI

```yaml
- name: README is up to date
  run: node tools/10-readme-toc/bin/readme-toc.js README.md --check
```

## Tests

```bash
node --test
```

Covers heading parsing, fenced-code masking, duplicate slugs, nesting, insertion/replacement, idempotency, badge escaping and manifest reading.
