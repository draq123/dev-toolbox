# git-tidy

You have twenty repos in `~/code`. Some have merged branches nobody deleted, stashes from 2023, and commits that were never pushed. This audits all of them in one pass and offers to delete the merged branches safely.

## Usage

```bash
# Audit everything two levels under the current folder
node bin/git-tidy.js .

# Audit a projects folder
node bin/git-tidy.js ~/code ~/work --depth 3

# Show what would be deleted, change nothing
node bin/git-tidy.js ~/code --dry-run

# Delete every merged branch without prompting
node bin/git-tidy.js ~/code --yes

# JSON for dashboards
node bin/git-tidy.js ~/code --json
```

```text
git-tidy 4 repos

api-server  main  ↑2  3 changed  1 merged
   2 hours ago · fix: retry webhooks
   branches: feature/old-auth
   stash@{0} · 3 weeks ago · WIP rate limiter

webapp  feature/new-nav  ↑0 ↓4  12 changed
   ...
⚠ 1 repo(s) have commits that are not pushed: api-server
⚠ 1 stash lingering. Review with: git stash list
```

## What is reported

- Current branch and base branch (`origin/HEAD`, else `main`/`master`/`develop`)
- Ahead/behind relative to the upstream
- Commits that exist on no remote when there is no upstream
- Uncommitted changes count
- Local branches already merged into the base
- Stashes with age and message
- Last commit age and subject

## Safety

- Only **merged** branches are offered, deleted with `git branch -d` (never `-D`).
- `main`, `master`, `develop`, `dev`, `staging`, `release/*`, the base branch and the current branch are always skipped.
- Stashes are reported, not dropped. You decide.
- `--dry-run` lists the branches and stops.
- Interactive mode asks per repository; `--yes` skips prompts but keeps the same branch filters.

## Options

| Flag | Meaning |
|------|---------|
| `--depth <n>` | How deep to search for `.git` folders (default 2) |
| `--dry-run` | Show candidates only |
| `--yes` | Delete merged branches without asking |
| `--json` | Machine-readable report |
| `--no-color` | Plain output |

## Tests

```bash
node --test
```

Creates throwaway repositories in a temp folder: one merged branch, one open branch, a stash and an uncommitted file. Skips automatically when `git` is not installed.
