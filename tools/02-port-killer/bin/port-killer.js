#!/usr/bin/env node
import { parseArgs } from "node:util";
import readline from "node:readline";
import { pathToFileURL } from "node:url";
import { listListening, killProcess, waitForPortToClose } from "../lib/ports.js";

const HELP = `port-killer - find (and kill) whatever is holding your localhost ports

Usage:
  port-killer                 Interactive picker
  port-killer --list          Print listening ports and exit
  port-killer --kill 3000     Kill whatever listens on port 3000
  port-killer --json          Machine-readable output

Options:
  --list              Non-interactive table
  --kill <port>       Kill the process on this port
  --force             Use SIGKILL / taskkill /F
  --json              JSON output
  --no-color          Disable ANSI colors
  -h, --help          Show this help
`;

const c = (code) => (text) => (process.env.NO_COLOR || !process.stdout.isTTY ? String(text) : `\u001b[${code}m${text}\u001b[0m`);
const bold = c(1);
const dim = c(2);
const cyan = c(36);
const green = c(32);
const red = c(31);
const yellow = c(33);

function table(rows) {
  if (rows.length === 0) return "No listening TCP ports found.";
  const headers = ["PORT", "PID", "PROCESS", "ADDRESS"];
  const data = rows.map((r) => [String(r.port), String(r.pid || "?"), r.process, r.address]);
  const widths = headers.map((h, i) => Math.max(h.length, ...data.map((d) => d[i].length)));
  const line = (cells) => cells.map((cell, i) => cell.padEnd(widths[i])).join("  ");
  return [dim(line(headers)), ...data.map((d) => line(d))].join("\n");
}

async function kill(port, { force, quiet = false }) {
  const rows = await listListening();
  const target = rows.find((row) => row.port === Number(port));
  if (!target) {
    if (!quiet) console.log(yellow(`Nothing is listening on port ${port}.`));
    return false;
  }

  let closed = false;
  try {
    await killProcess(target.pid, { force });
    closed = await waitForPortToClose(target.port, 3000);
    if (!closed && !force) {
      await killProcess(target.pid, { force: true });
      closed = await waitForPortToClose(target.port, 3000);
    }
  } catch (err) {
    if (!quiet) console.error(red(`Could not kill PID ${target.pid}: ${err.message}`));
    return false;
  }

  if (!quiet) {
    console.log(closed
      ? green(`✔ Killed ${target.process} (PID ${target.pid}) on port ${target.port}.`)
      : yellow(`Sent signal to PID ${target.pid}, but port ${target.port} is still listening.`));
  }
  return closed;
}

async function interactive() {
  if (!process.stdin.isTTY) {
    console.log(table(await listListening()));
    return 0;
  }
  let rows = await listListening();
  let index = 0;
  let status = "";
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdout.write("\u001b[?25l");

  return new Promise((resolve) => {
    const draw = () => {
      const lines = [bold("port-killer") + dim("   ↑/↓ move · enter kill · r refresh · q quit"), ""];
      if (rows.length === 0) lines.push("No listening TCP ports.");
      rows.forEach((row, i) => {
        const marker = i === index ? cyan("❯") : " ";
        const line = `${marker} ${String(row.port).padEnd(6)} ${String(row.pid).padEnd(7)} ${row.process.padEnd(24)} ${dim(row.address)}`;
        lines.push(i === index ? cyan(line) : line);
      });
      lines.push("", status);
      process.stdout.write("\u001b[H\u001b[2J" + lines.join("\n"));
    };

    const cleanup = () => {
      process.stdout.write("\u001b[?25h\n");
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener("keypress", onKey);
    };

    const onKey = async (_str, key) => {
      if (key.ctrl && key.name === "c") {
        cleanup();
        resolve(0);
        return;
      }
      if (key.name === "q" || key.name === "escape") {
        cleanup();
        resolve(0);
        return;
      }
      if (key.name === "up" || key.name === "k") index = (index - 1 + rows.length) % rows.length;
      else if (key.name === "down" || key.name === "j") index = (index + 1) % rows.length;
      else if (key.name === "r") {
        rows = await listListening();
        index = Math.min(index, Math.max(rows.length - 1, 0));
        status = dim("refreshed");
      } else if (key.name === "return") {
        const target = rows[index];
        if (!target) return;
        status = dim(`killing PID ${target.pid}...`);
        draw();
        const ok = await kill(target.port, { force: false, quiet: true });
        if (ok) {
          status = green(`✔ Killed ${target.process} (PID ${target.pid}) on port ${target.port}.`);
          rows = await listListening();
          index = Math.min(index, Math.max(rows.length - 1, 0));
        } else {
          status = red(`✖ Could not free port ${target.port}. Retry with --force?`);
        }
      }
      draw();
    };

    process.stdin.on("keypress", onKey);
    draw();
  });
}

export async function run(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: {
      list: { type: "boolean", default: false },
      kill: { type: "string" },
      force: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      "no-color": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values["no-color"]) process.env.NO_COLOR = "1";
  if (values.help) {
    console.log(HELP.trimEnd());
    return 0;
  }
  if (values.json) {
    console.log(JSON.stringify(await listListening(), null, 2));
    return 0;
  }
  if (values.kill) {
    const ok = await kill(values.kill, { force: values.force, quiet: false });
    return ok ? 0 : 1;
  }
  if (values.list || !process.stdin.isTTY) {
    console.log(table(await listListening()));
    return 0;
  }
  return interactive();
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  run().then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(red(err.stack ?? String(err)));
    process.exitCode = 1;
  });
}
