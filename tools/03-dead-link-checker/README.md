# dead-links

Checks a folder of Markdown for broken external URLs (404s and timeouts), dead `#anchors`, and missing local images or files. Built for docs repos, digital gardens and static blogs; ships with a GitHub Actions workflow you can copy.

## Usage

```bash
# Check the current repo
node bin/dead-links.js .

# Fast, no network: local files and anchors only
node bin/dead-links.js . --offline

# CI-friendly JSON
node bin/dead-links.js docs --json --concurrency 12
```

Example:

```text
docs/setup.md
     3  ✖ https://old.example.com/guide  (404)
    12  ✖ ./images/arch.png  (missing file images/arch.png)
    27  ✖ ./config.md#tls  (missing anchor #tls in config.md)

4 files, 61 links: 57 ok, 3 broken, 1 warning, 0 skipped
```

Exit code `1` when at least one link is broken, so it can gate a PR.

## What gets checked

- **Inline links and images**: `[text](target)`, `![alt](target)`
- **Reference links** resolved against `[id]: target`
- **Autolinks**: `<https://example.com>`
- **Raw HTML**: `<a href="...">`, `<img src="...">`
- **Anchors**: GitHub-style heading slugs, duplicate-heading suffixes (`#install-1`), plus `<a name>` / `id=""` targets
- **Skips** `mailto:`, `tel:`, `data:`, `javascript:` links
- Fenced code blocks and inline code are ignored, so examples don't produce false positives

External URLs are fetched with `HEAD` and retried with `GET` when a server rejects `HEAD` (400/403/405/501). `401/403/429` are reported as warnings, not failures, because bot protection is not a dead link.

## Options

| Flag | Meaning |
|------|---------|
| `--offline` | No HTTP; still checks files and anchors |
| `--concurrency <n>` | Parallel HTTP requests (default 8) |
| `--timeout <ms>` | Per-request timeout (default 10000) |
| `--skip <regex>` | Ignore matching targets (e.g. `--skip "localhost"`) |
| `--ext <list>` | File extensions (default `.md,.mdx,.markdown`) |
| `--verbose` | Print working links too |
| `--json` | Full report as JSON |
| `--no-fail` | Always exit 0 |

## GitHub Actions

Copy [example-workflow.yml](./example-workflow.yml) to `.github/workflows/link-check.yml`. It runs on push, PRs and weekly, so rot is caught even when nobody edits the docs.

## Tests

```bash
node --test
```

The suite covers link extraction, slug generation (including `C++ & Rust` style headings), target splitting and an offline end-to-end check in a temp folder.
