#!/usr/bin/env node
import { parseArgs } from "node:util";
import { watch } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { defaultJournal, loadRules, planMoves, applyMoves, undo } from "../lib/organize.js";

const HELP = `organize-downloads - sort ~/Downloads into Documents, Images, Archives, Installers...

Usage:
  organize-downloads [dir] [options]

Options:
  --dir <path>       Folder to organize                  (default: ~/Downloads)
  --dry-run          Preview every move without touching files
  --age <days>       Only touch files older than N days      (default: 0 = all)
  --watch            Keep running and sort new files as they arrive
  --undo             Move everything from the last run back
  --config <file>    JSON file with custom categories
  --journal <file>   Where the undo journal lives
  --include-hidden   Also sort dotfiles
  --json             Machine-readable output
  --no-color         Disable ANSI colors
  -h, --help         Show this help

Config file format:
  { "categories": { "Screenshots": [".png"], "Books": [".epub", ".pdf"] } }
`;

const col = (code) => (text) => (process.env.NO_COLOR || !process.stdout.isTTY ? String(text) : `\u001b[${code}m${text}\u001b[0m`);
const bold = col(1), dim = col(2), green = col(32), red = col(31), yellow = col(33), cyan = col(36);

function report(moves, { dryRun, json }) {
  if (json) {
    console.log(JSON.stringify({ dryRun, moves: moves.map(({ category, from, to }) => ({ category, from, to })) }, null, 2));
    return;
  }
  if (moves.length === 0) {
    console.log(dim("Nothing to organize."));
    return;
  }
  const byCategory = new Map();
  for (const move of moves) {
    if (!byCategory.has(move.category)) byCategory.set(move.category, []);
    byCategory.get(move.category).push(move);
  }
  for (const [category, items] of [...byCategory.entries()].sort()) {
    console.log(`\n${bold(category)} ${dim(`(${items.length})`)}`);
    for (const item of items) {
      console.log(`  ${dryRun ? yellow("→") : green("✔")} ${path.basename(item.from)}${dim(` → ${category}/`)}`);
    }
  }
  console.log(`\n${dryRun ? yellow("Dry run:") : green("Moved:")} ${moves.length} file${moves.length === 1 ? "" : "s"}${dryRun ? "" : ` ${dim(`(undo with --undo)`)}`}`);
}

export async function run(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      dir: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      age: { type: "string", default: "0" },
      watch: { type: "boolean", default: false },
      undo: { type: "boolean", default: false },
      config: { type: "string" },
      journal: { type: "string" },
      "include-hidden": { type: "boolean", default: false },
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

  const dir = path.resolve(values.dir ?? positionals[0] ?? path.join(os.homedir(), "Downloads"));
  const journal = values.journal ? path.resolve(values.journal) : defaultJournal();

  if (values.undo) {
    const { restored, missing } = await undo({ journal });
    if (values.json) console.log(JSON.stringify({ restored, missing }, null, 2));
    else {
      console.log(green(`✔ Restored ${restored.length} file${restored.length === 1 ? "" : "s"}.`));
      if (missing) console.log(dim(`${missing} recorded file(s) were no longer in their category folder.`));
    }
    return 0;
  }

  const rules = await loadRules(values.config ? path.resolve(values.config) : null);
  const options = {
    rules,
    ageDays: Math.max(0, Number(values.age) || 0),
    includeHidden: values["include-hidden"],
  };

  const once = async () => {
    const moves = await planMoves(dir, options);
    if (!values["dry-run"]) await applyMoves(moves, { journal });
    if (!values.json) console.log(`${bold("downloads-organizer")} ${dim(dir)}`);
    report(moves, { dryRun: values["dry-run"], json: values.json });
  };

  if (!values.watch) return once().then(() => 0);

  console.log(`${bold("Watching")} ${dim(dir)} ${dim("(Ctrl+C to stop)")}`);
  let busy = false;
  let timer = null;
  const trigger = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      if (busy) return trigger();
      busy = true;
      try {
        const moves = await planMoves(dir, { ...options, ageDays: 0 });
        if (moves.length) {
          await applyMoves(moves, { journal });
          if (!values.json) report(moves, { dryRun: false, json: false });
        }
      } catch (err) {
        console.error(red(err.message));
      } finally {
        busy = false;
      }
    }, 1500);
  };

  const watcher = watch(dir, { persistent: true }, trigger);
  try {
    await once();
    await new Promise((resolve) => {
      const stop = () => resolve();
      process.on("SIGINT", stop);
      process.on("SIGTERM", stop);
    });
  } finally {
    watcher.close();
  }
  return 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  run().then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(red(err.stack ?? String(err)));
    process.exitCode = 1;
  });
}
