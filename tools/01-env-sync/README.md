# env-sync

Finds every environment variable your code reads and compares it against your `.env` and `.env.example`. Missing keys are reported **before** they crash the app, and `--generate` writes a clean example file with all secret values stripped.

## Why

You add `process.env.STRIPE_SECRET` in a PR, it works on your machine, and production explodes because nobody updated the deployment config. env-sync turns that into a CI failure instead of an incident.

## Usage

```bash
# Scan the current directory
node bin/env-sync.js .

# Scan a subproject, fail CI when keys are missing
node bin/env-sync.js apps/api --no-fail=false

# Add every detected key to .env.example (values left empty)
node bin/env-sync.js . --generate

# Preview the generated example without writing it
node bin/env-sync.js . --generate --dry-run
```

Example output:

```text
env-sync /home/me/app
scanned 128 files, found 14 variables

Missing from .env (2):
  STRIPE_SECRET  (src/billing.ts)
  REDIS_URL  (src/cache.ts, src/queue.ts +1)

Missing from .env.example (1):
  STRIPE_SECRET  (src/billing.ts)

Unused in .env (1): LEGACY_TOKEN

✖ 2 variables missing from .env.
```

## What it understands

| Files | Patterns |
|-------|----------|
| `.js .jsx .ts .tsx .mjs .cjs .vue .svelte .astro` | `process.env.KEY`, `process.env["KEY"]`, `import.meta.env.KEY`, `Deno.env.get("KEY")` |
| `.py` | `os.getenv("KEY")`, `os.environ["KEY"]`, `os.environ.get("KEY")` |
| `.go` | `os.Getenv("KEY")`, `os.LookupEnv("KEY")` |
| `.rb` | `ENV["KEY"]`, `ENV.fetch("KEY")` |
| `.php` | `getenv("KEY")`, `$_ENV["KEY"]` |
| `.java .kt .scala` | `System.getenv("KEY")` |
| `.cs` | `Environment.GetEnvironmentVariable("KEY")` |
| `.rs` | `env::var("KEY")` |
| `.sh .bash .zsh .fish .ps1` | `${KEY}`, `$KEY` (uppercase names only) |

Noise directories (`node_modules`, `dist`, `.venv`, `target`, ...) and files over 2 MB are skipped.

## Options

| Flag | Meaning |
|------|---------|
| `--env <file>` | Real env file (default `<dir>/.env`) |
| `--example <file>` | Example env file (default `<dir>/.env.example`) |
| `--generate` | Add missing keys to the example file, values empty |
| `--dry-run` | With `--generate`, print instead of write |
| `--allow a,b` | Extra names to ignore (default ignores `NODE_ENV`, `CI`, `HOME`, `PATH`, ...) |
| `--ignore-dir a,b` | Extra directory names to skip |
| `--no-example` | Skip the example comparison |
| `--no-fail` | Always exit 0 |
| `--json` | Machine-readable report |

Exit code is `1` when variables are missing from the real env file, `0` otherwise.

## CI

```yaml
- run: node tools/01-env-sync/bin/env-sync.js . --json
```

## Tests

```bash
node --test
```
