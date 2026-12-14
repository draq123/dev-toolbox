#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseHeadings, updateToc, updateBadges, TOC_START, BADGES_START } from "../lib/toc.js";
import { readManifest } from "../lib/manifest.js";

const HELP = `readme-toc - keep the README table of contents and badges in sync

Usage:
  readme-toc [README.md] [options]

Options:
  --write          Write changes back (default when not checking)
  --check          Exit 1 if the file is out of date (for CI)
  --dry-run        Print what would change, write nothing
  --min-level <n>  Smallest heading level in the TOC        (default: 2)
  --max-level <n>  Largest heading level in the TOC         (default: 4)
  --badges         Add a badge block at the top if none exists yet
  --no-badges      Only manage the table of contents
  --json           Machine-readable result
  --no-color       Disable ANSI colors
  -h, --help       Show this help

Markers:
  ${TOC_START} ... <!-- /toc -->
  ${BADGES_START} ... <!-- /badges -->

Without markers, the TOC is inserted directly after the first heading.
`;

const col = (code) => (text) => (process.env.NO_COLOR || !process.stdout.isTTY ? String(text) : `\u001b[${code}m${text}\u001b[0m`);
const bold = col(1), dim = col(2), green = col(32), red = col(31), yellow = col(33), cyan = col(36);

export async function run(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      write: { type: "boolean", default: false },
      check: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "min-level": { type: "string", default: "2" },
      "max-level": { type: "string", default: "4" },
      badges: { type: "boolean", default: false },
      "no-badges": { type: "boolean", default: false },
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

  const file = path.resolve(positionals[0] ?? "README.md");
  let markdown;
  try {
    markdown = await readFile(file, "utf8");
  } catch (err) {
    console.error(red(`Cannot read ${file}: ${err.message}`));
    return 1;
  }

  const dir = path.dirname(file);
  const manifest = values["no-badges"] ? null : await readManifest(dir);
  const options = {
    minLevel: Math.max(1, Math.min(6, Number(values["min-level"]) || 2)),
    maxLevel: Math.max(1, Math.min(6, Number(values["max-level"]) || 4)),
  };
  if (options.minLevel > options.maxLevel) [options.minLevel, options.maxLevel] = [options.maxLevel, options.minLevel];

  const headings = parseHeadings(markdown);

  let next = markdown;
  let badgesChanged = false;
  let tocChanged = false;

  if (manifest && !values["no-badges"]) {
    const badgeResult = updateBadges(next, manifest, { force: Boolean(values.badges) });
    next = badgeResult.markdown;
    badgesChanged = badgeResult.changed;
  }

  const tocResult = updateToc(next, options);
  next = tocResult.markdown;
  tocChanged = tocResult.changed;

  const changed = next !== markdown;

  if (values.json) {
    console.log(JSON.stringify({
      file,
      changed,
      tocChanged,
      badgesChanged,
      headings: headings.filter((h) => h.level >= options.minLevel && h.level <= options.maxLevel).length,
      manifest: manifest ? { kind: manifest.kind, name: manifest.name, version: manifest.version, license: manifest.license } : null,
    }, null, 2));
  } else if (values.check) {
    console.log(changed
      ? red(`✖ ${path.basename(file)} is out of date (TOC${badgesChanged ? " + badges" : ""}). Run: readme-toc ${path.basename(file)} --write`)
      : green(`✔ ${path.basename(file)} is up to date.`));
  } else if (values["dry-run"]) {
    console.log(`${bold("readme-toc")} ${dim(file)}`);
    console.log(dim(`${headings.length} headings, ${headings.filter((h) => h.level >= options.minLevel && h.level <= options.maxLevel).length} in TOC`));
    console.log("");
    console.log(tocResult.toc || dim("(no headings in range)"));
    if (badgesChanged) console.log(`\n${cyan("badges would be updated")}`);
    if (!changed) console.log(yellow("\nNo changes needed."));
  } else {
    if (changed) {
      await writeFile(file, next, "utf8");
      console.log(green(`✔ Updated ${path.relative(process.cwd(), file)}`) + dim(` (${tocChanged ? "TOC" : ""}${tocChanged && badgesChanged ? " + " : ""}${badgesChanged ? "badges" : ""})`));
    } else {
      console.log(green(`✔ ${path.basename(file)} is already up to date.`));
    }
  }

  if (values.check) return changed ? 1 : 0;
  return 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  run().then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(red(err.stack ?? String(err)));
    process.exitCode = 1;
  });
}
