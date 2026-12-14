# port-killer

Something is already listening on port 3000 and you cannot remember what. This lists every listening TCP port with its PID and process name, and lets you kill one with the arrow keys and Enter.

## Usage

```bash
# Interactive picker
node bin/port-killer.js

# Just list, no interactivity (good for scripts)
node bin/port-killer.js --list

# Kill whatever holds port 3000
node bin/port-killer.js --kill 3000

# Machine-readable
node bin/port-killer.js --json
```

```
port-killer   ↑/↓ move · enter kill · r refresh · q quit

❯ 3000   5678   node.exe                 127.0.0.1
  5432   9012   postgres.exe             0.0.0.0
  8080   3456   java.exe                 [::]
```

## How it works

| Platform | Source |
|----------|--------|
| Windows | `netstat -ano` + `tasklist /FO CSV` for names |
| macOS / Linux | `lsof -nP -iTCP -sTCP:LISTEN`, falling back to `ss -ltnp` |

Kills are graceful first (`SIGTERM`, or `taskkill /T` on Windows). If the port stays open after ~3 seconds, it escalates to `SIGKILL` / `taskkill /F`. Use `--force` to skip the polite attempt.

## Options

| Flag | Meaning |
|------|---------|
| `--list` | Print the table and exit |
| `--kill <port>` | Kill the process on that port |
| `--force` | Skip the graceful signal |
| `--json` | JSON array of `{ port, pid, process, address }` |
| `--no-color` | Plain output |

## Safety

- Only the process listening on the chosen port is targeted.
- Privileged ports (80, 443, ...) still need an elevated shell; the tool reports the OS error instead of retrying blindly.
- If the port belongs to an unknown PID (`0`), the kill is refused.

## Tests

Parser tests for `netstat`, `lsof` and `ss` run without touching your machine's processes:

```bash
node --test
```
