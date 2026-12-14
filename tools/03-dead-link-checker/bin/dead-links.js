#!/usr/bin/env node
import { parseArgs } from "node:util";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { checkDocs } from "../lib/check.js";

const HELP = `dead-links - check Markdown for broken URLs, dead anchors and missing assets

Usage:
  dead-links [dir] [options]

Options:
  --offline           Skip external HTTP checks (local files and anchors only)
  --concurrency <n>   Parallel HTTP requests                      (default: 8)
  --timeout <ms>      Per-request timeout                         (default: 10000)
  --skip <regex>      Ignore targets matching this regex
  --ext <list>        Extra extensions, comma separated           (default: .md,.mdx,.markdown)
  --verbose           Show working links too
  --json              Machine-readable report
  --no-fail           Always exit 0
  --no-color          Disable ANSI colors
  -h, --help          Show this help

Exit codes:
  0  every link resolved (or only warnings)
  1  at least one broken link, file or anchor
`;

const col = (code) => (text) => (process.env.NO_COLOR || !process.stdout.isTTY ? String(text) : `\u001b[${code}m${text}\u001b[0m`);
const bold = col(1), dim = col(2), green = col(32), red = col(31), yellow = col(33), cyan = col(36);

const ICONS = { ok: green("✔"), broken: red("✖"), warn: yellow("!"), skipped: dim("·") };

export async function run(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      offline: { type: "boolean", default: false },
      concurrency: { type: "string", default: "8" },
      timeout: { type: "string", default: "10000" },
      skip: { type: "string" },
      ext: { type: "string" },
      verbose: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      "no-fail": { type: "boolean", default: false },
      "no-color": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values["no-color"]) process.env.NO_COLOR = "1";
  if (values.help) {
    console.log(HELP.trimEnd());
    return 0;
  }

  const root = path.resolve(positionals[0] ?? ".");
  const exts = values.ext
    ? values.ext.split(",").map((ext) => (ext.startsWith(".") ? ext.trim().toLowerCase() : `.${ext.trim().toLowerCase()}`))
    : undefined;

  const report = await checkDocs(root, {
    offline: values.offline,
    concurrency: Math.max(1, Number(values.concurrency) || 8),
    timeout: Math.max(1000, Number(values.timeout) || 10_000),
    skip: values.skip ? new RegExp(values.skip) : null,
    verbose: values.verbose,
    exts,
  });

  if (values.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    let printed = 0;
    for (const file of report.files) {
      console.log(`\n${bold(file.file)}`);
      for (const check of file.checks) {
        console.log(`  ${String(check.line).padStart(4)}  ${ICONS[check.status]} ${check.target}${check.detail && check.status !== "ok" ? dim(`  (${check.detail})`) : ""}`);
        printed += 1;
      }
    }
    const s = report.summary;
    const summary = `${s.files} file${s.files === 1 ? "" : "s"}, ${s.links} link${s.links === 1 ? "" : "s"}: ${green(`${s.ok} ok`)}, ${s.broken ? red(`${s.broken} broken`) : `${s.broken} broken`}, ${s.warn ? yellow(`${s.warn} warning${s.warn === 1 ? "" : "s"}`) : "0 warnings"}, ${s.skipped} skipped`;
    console.log(`\n${printed ? "" : dim("No problems found. ")}${summary}`);
    if (s.links === 0) console.log(cyan(`Tip: no Markdown links found under ${root}`));
  }

  if (values["no-fail"]) return 0;
  return report.summary.broken > 0 ? 1 : 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  run().then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(red(err.stack ?? String(err)));
    process.exitCode = 1;
  });
}
