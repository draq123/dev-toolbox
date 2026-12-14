# page-watch

Watches a page (or one element on it), hashes the text, and tells you when it changes. Fires a Discord, Slack, Telegram or generic JSON webhook, and prints a readable diff in the terminal.

Good for release pages, university portals, government notice boards, price boxes, and "is the job posting still open" checks.

## Usage

```bash
# Store a baseline
node bin/page-watch.js --url https://example.com/releases --selector ".release-notes"

# Check again later (same command)
node bin/page-watch.js --url https://example.com/releases --selector ".release-notes"

# Watch every 5 minutes, ping Discord on change
node bin/page-watch.js \
  --url https://example.com/releases \
  --selector "main .version" \
  --interval 300 \
  --webhook "https://discord.com/api/webhooks/123/abc"

# Test that a webhook works before trusting it
node bin/page-watch.js --test-webhook --webhook "https://hooks.slack.com/services/..."
```

First run stores the baseline. Later runs either report `No change` or print a diff and notify:

```text
↻ Changed 2026-01-14, 09:12
────────────────────────────────────────────
  Release notes
- 1.2.3
- faster safer
+ 1.2.4
+ faster safer prettier
✔ Notified discord (204)
```

## Selector support

A small CSS subset, enough for watching content:

- `tag`, `.class`, `#id`, `[attr]`, `[attr=value]`, `[attr^=]`, `[attr$=]`, `[attr*=]`
- descendant (`main .price`) and child (`main > p`) combinators
- comma lists (`h1, .version`)

Omit `--selector` to hash the whole visible page text (scripts and styles are excluded). If a selector matches nothing, the run fails loudly instead of silently watching an empty string.

## Webhooks

| Endpoint contains | Payload |
|-------------------|---------|
| `discord.com/api/webhooks` | `{ content }` |
| `hooks.slack.com` | `{ text }` |
| `api.telegram.org` | `{ chat_id, text }` — requires `--chat <id>` |
| anything else | `{ text, url, oldHash, newHash, at }` |

## Options

| Flag | Meaning |
|------|---------|
| `--url <url>` | Page to watch (or first positional argument) |
| `--selector <css>` | Only hash text inside this element |
| `--interval <sec>` | Loop forever, checking every N seconds |
| `--webhook <url>` | Where to send changes |
| `--chat <id>` | Telegram chat id |
| `--state <file>` | State file (default `~/.page-watch/state.json`) |
| `--timeout <ms>` | Fetch timeout (default 20000) |
| `--diff-lines <n>` | Context lines in the diff (default 3) |
| `--reset` | Forget the stored baseline before checking |
| `--test-webhook` | Send a test message and exit |
| `--json` | One JSON event per line |

Exit codes: `0` unchanged/changed-and-notified, `1` fetch/webhook error, `2` selector matched nothing.

## Tests

```bash
node --test
```

Covers the mini HTML parser, selector engine, diff output and webhook detection.
