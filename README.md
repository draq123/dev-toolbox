# dev-toolbox

![Five-second demo: env-sync lists the env vars missing from .env, flags an unused one, and regenerates .env.example](docs/demo/demo.gif)

<!-- badges -->
[![CI](https://github.com/draq123/dev-toolbox/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/draq123/dev-toolbox/actions/workflows/ci.yml) ![version](https://img.shields.io/badge/version-1.0.0-blue.svg) ![license](https://img.shields.io/badge/license-MIT-green.svg) ![node](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)
<!-- /badges -->

Ten small, zero-dependency developer tools, one folder each. Every tool runs on plain Node.js (20+), needs no `npm install`, and can be dropped into a repo or a CI job on its own.

<!-- toc -->
**Table of contents**

- [The tools](#the-tools)
- [Requirements](#requirements)
- [Install](#install)
- [Quick start](#quick-start)
- [Repository layout](#repository-layout)
- [Development](#development)
- [License](#license)
<!-- /toc -->

## The tools

| # | Tool | What it does | Run it |
|---|------|--------------|--------|
| 1 | [env-sync](./tools/01-env-sync) | Finds every env var your code reads and diffs it against `.env` / `.env.example`; `--generate` keeps the example fresh. | `node tools/01-env-sync/bin/env-sync.js .` |
| 2 | [port-killer](./tools/02-port-killer) | Lists listening ports with the owning PID/process and kills a stuck server with arrow keys + Enter. | `node tools/02-port-killer/bin/port-killer.js` |
| 3 | [dead-links](./tools/03-dead-link-checker) | Crawls Markdown for 404 URLs, dead `#anchors`, and missing local images. Ships a GitHub Actions example. | `node tools/03-dead-link-checker/bin/dead-links.js .` |
| 4 | [downloads-organizer](./tools/04-downloads-organizer) | Sorts `~/Downloads` into Documents/Images/Archives/Installers, with `--dry-run`, `--watch` and `--undo`. | `node tools/04-downloads-organizer/bin/organize-downloads.js --dry-run` |
| 5 | [page-watch](./tools/05-page-watch) | Hashes one CSS selector (or a whole page), diffs it, and pings Discord/Slack/Telegram on change. | `node tools/05-page-watch/bin/page-watch.js --url ... --selector ...` |
| 6 | [image-squeeze](./tools/06-image-squeeze) | Converts to WebP, downscales large images, and strips EXIF/GPS metadata in batches. | `node tools/06-image-squeeze/bin/image-squeeze.js assets/ --out dist/` |
| 7 | [git-tidy](./tools/07-git-tidy) | Audits many repos at once for merged branches, stale stashes and unpushed commits, then cleans up safely. | `node tools/07-git-tidy/bin/git-tidy.js ~/code` |
| 8 | [tab-session-export](./tools/08-tab-session-export) | A Manifest V3 extension that exports all open tabs as a grouped Markdown checklist or JSON. | Load `tools/08-tab-session-export` as an unpacked extension |
| 9 | [mock-seeder](./tools/09-mock-seeder) | Infers a schema from sample JSON/CSV and generates thousands of realistic fake rows. | `node tools/09-mock-seeder/bin/mock-seeder.js --in sample.json --count 1000` |
| 10 | [readme-toc](./tools/10-readme-toc) | Keeps a README's table of contents and shields.io badges in sync, with a `--check` mode for CI. | `node tools/10-readme-toc/bin/readme-toc.js README.md --write` |

## Requirements

- Node.js **20 or newer** (tests run with the built-in `node:test` runner).
- No dependencies to install. `image-squeeze` uses an optional local encoder (`sharp`, `cwebp`, ImageMagick or ffmpeg) for actual pixel conversion; metadata stripping works without one.

## Install

One line, no clone and no build:

```bash
npm i -g github:draq123/dev-toolbox
```

That installs all nine CLIs in the package. Try one without installing:

```bash
npm exec --yes --package=github:draq123/dev-toolbox -- dead-links .
```

To pin a fixed version, install the release tarball:

```bash
npm i -g https://github.com/draq123/dev-toolbox/releases/download/v1.0.0/dev-toolbox-1.0.0.tgz
```

The browser extension (tool 8) is loaded unpacked, not installed with npm: open `chrome://extensions`, enable Developer mode, click **Load unpacked**, and pick `tools/08-tab-session-export`.

## Quick start

```bash
git clone https://github.com/draq123/dev-toolbox.git
cd dev-toolbox
node --test
```

Then run any tool from the table above. Each tool also has its own `package.json` with a `bin` entry, so you can make one global with:

```bash
cd tools/01-env-sync && npm link
env-sync . --generate
```

## Repository layout

```
dev-toolbox/
├── tools/
│   ├── 01-env-sync/
│   │   ├── bin/          CLI entry points
│   │   ├── lib/          testable logic
│   │   └── test/         node:test suites
│   ├── ...
│   └── 10-readme-toc/
├── .github/workflows/    CI: tests on every push
└── package.json          test + toc scripts
```

Every tool follows the same rules:

- **Zero runtime dependencies.** Node built-ins only.
- **A `--help` flag** and a `--dry-run` where the tool changes files.
- **Exit codes that mean something**, so the tool can gate CI.
- **Tests next to the code**, runnable with `node --test`.

## Development

```bash
node --test                                  # all suites
node tools/10-readme-toc/bin/readme-toc.js README.md --write
```

## License

MIT © 2026 draq123
