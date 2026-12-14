#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { extractKeys } from "../lib/scan.js";
import { parseEnv, readEnvFile } from "../lib/envfile.js";

const HELP = `env-sync - find environment variables your code reads and diff them against .env files

Usage:
  env-sync [dir] [options]

Options:
  --env <file>        Path to the real env file            (default: <dir>/.env)
  --example <file>    Path to the example env file        (default: <dir>/.env.example)
  --generate          Add every detected key to the example file (values left empty)
  --dry-run           With --generate, print instead of writing
  --allow <a,b>       Extra variable names to ignore (comma separated)
  --ignore-dir <a,b>  Directory names to skip while scanning
  --no-example        Skip the .env.example comparison
  --no-fail           Always exit 0, even when keys are missing
  --json              Machine-readable output
  --quiet             Only print the summary line
  -h, --help          Show this help
`;

const DEFAULT_ALLOW = ["NODE_ENV", "CI", "HOME", "PATH", "PWD", "USER", "SHELL", "TERM", "TMPDIR", "TMP", "TEMP", "LANG", "LC_ALL", "LC_CTYPE"];

function color(enabled) {
  const wrap = (code) => (text) => (enabled ? `\u001b[${code}m${text}\u001b[0m` : String(text));
  return {
    red: wrap(31),
    green: wrap(32),
    yellow: wrap(33),
    cyan: wrap(36),
    dim: wrap(2),
    bold: wrap(1),
  };
}

function listMap(map, limit = 40) {
  const entries = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const shown = entries.slice(0, limit).map(([key, files]) => {
    const where = [...files].slice(0, 3).join(", ");
    const more = files.size > 3 ? ` +${files.size - 3}` : "";
    return `  ${key}  ${where ? `(${where}${more})` : ""}`;
  });
  if (entries.length > limit) shown.push(`  ... and ${entries.length - limit} more`);
  return shown.join("\n");
}

export async function run(argv = process.argv.slice(2), io = { out: console.log, err: console.error }) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      env: { type: "string" },
      example: { type: "string" },
      generate: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      allow: { type: "string" },
      "ignore-dir": { type: "string" },
      "no-example": { type: "boolean", default: false },
      "no-fail": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      quiet: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    io.out(HELP.trimEnd());
    return 0;
  }

  const root = path.resolve(positionals[0] ?? ".");
  const envFile = path.resolve(root, values.env ?? ".env");
  const exampleFile = path.resolve(root, values.example ?? ".env.example");
  const allow = new Set([...DEFAULT_ALLOW, ...(values.allow ? values.allow.split(",").map((s) => s.trim()).filter(Boolean) : [])]);
  const ignoreDirs = values["ignore-dir"] ? values["ignore-dir"].split(",").map((s) => s.trim()).filter(Boolean) : [];

  const { keys, files } = await extractKeys(root, { ignoreDirs });
  for (const key of allow) keys.delete(key);

  const env = await readEnvFile(envFile);
  const example = values["no-example"] ? null : await readEnvFile(exampleFile);

  const missingFromEnv = new Map();
  for (const [key, refs] of keys) {
    if (!env || !env.has(key)) missingFromEnv.set(key, refs);
  }

  const missingFromExample = new Map();
  if (example) {
    for (const [key, refs] of keys) {
      if (!example.has(key)) missingFromExample.set(key, refs);
    }
  }

  const unused = new Map();
  if (env) {
    for (const key of env.keys()) {
      if (!keys.has(key) && !allow.has(key)) unused.set(key, new Set());
    }
  }

  let generated = null;
  if (values.generate) {
    generated = await generateExample(exampleFile, keys, values["dry-run"]);
  }

  if (values.json) {
    io.out(JSON.stringify({
      root,
      filesScanned: files.length,
      used: [...keys.keys()].sort(),
      missingFromEnv: [...missingFromEnv.keys()].sort(),
      missingFromExample: [...missingFromExample.keys()].sort(),
      unusedInEnv: [...unused.keys()].sort(),
      generated,
    }, null, 2));
  } else {
    const c = color(process.stdout.isTTY && !process.env.NO_COLOR);
    if (!values.quiet) {
      io.out(`${c.bold("env-sync")} ${c.dim(root)}`);
      io.out(`${c.dim("scanned")} ${files.length} files, ${c.dim("found")} ${keys.size} variables\n`);
      if (missingFromEnv.size) {
        io.out(c.red(`Missing from ${path.relative(root, envFile) || envFile} (${missingFromEnv.size}):`));
        io.out(listMap(missingFromEnv));
        io.out("");
      }
      if (missingFromExample.size) {
        io.out(c.yellow(`Missing from ${path.relative(root, exampleFile) || exampleFile} (${missingFromExample.size}):`));
        io.out(listMap(missingFromExample));
        io.out("");
      }
      if (unused.size) {
        io.out(c.dim(`Unused in ${path.basename(envFile)} (${unused.size}): ${[...unused.keys()].sort().join(", ")}`));
        io.out("");
      }
      if (generated) {
        if (generated.changed) {
          io.out(values["dry-run"] ? c.cyan(`Would add ${generated.added.length} keys to ${exampleFile}:`) : c.green(`Added ${generated.added.length} keys to ${exampleFile}:`));
          io.out(`  ${generated.added.join(", ")}`);
        } else {
          io.out(c.green(`${path.basename(exampleFile)} is already up to date.`));
        }
      }
    }
    const problems = missingFromEnv.size;
    io.out(problems === 0
      ? c.green(`✔ All ${keys.size} variables are defined in ${path.basename(envFile)}.`)
      : c.red(`✖ ${problems} variable${problems === 1 ? "" : "s"} missing from ${path.basename(envFile)}.`));
  }

  if (values["no-fail"]) return 0;
  return missingFromEnv.size > 0 ? 1 : 0;
}

export async function generateExample(exampleFile, usedKeys, dryRun) {
  let existing = "";
  try {
    existing = await readFile(exampleFile, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  const present = new Set(parseEnv(existing).keys());
  const added = [...usedKeys.keys()].filter((key) => !present.has(key)).sort();
  if (added.length === 0) return { changed: false, added: [], path: exampleFile };

  let out = existing;
  if (!out) {
    out = "# Copy this file to .env and fill in real values.\n# Generated by env-sync.\n\n";
  } else {
    if (!out.endsWith("\n")) out += "\n";
    out += "\n# Added by env-sync\n";
  }
  out += added.map((key) => `${key}=`).join("\n") + "\n";

  if (!dryRun) await writeFile(exampleFile, out, "utf8");
  return { changed: true, added, path: exampleFile };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  run().then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(err.stack ?? String(err));
    process.exitCode = 1;
  });
}
