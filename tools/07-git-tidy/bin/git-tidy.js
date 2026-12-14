#!/usr/bin/env node
import { parseArgs } from "node:util";
import readline from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { scanRepos, deleteMergedBranch } from "../lib/git.js";

const HELP = `git-tidy - audit local repos for merged branches, stashes and unpushed work

Usage:
  git-tidy [folders...] [options]

Options:
  --depth <n>     How deep to look for .git folders          (default: 2)
  --dry-run       Show what would be deleted, change nothing
  --yes           Delete merged branches without asking
  --json          Machine-readable report
  --no-color      Disable ANSI colors
  -h, --help      Show this help

Safety: only merged branches are offered, and they are removed with
"git branch -d" (never -D). main/master/develop/release branches and the
current branch are always skipped.
`;

const col = (code) => (text) => (process.env.NO_COLOR || !process.stdout.isTTY ? String(text) : `\u001b[${code}m${text}\u001b[0m`);
const bold = col(1), dim = col(2), green = col(32), red = col(31), yellow = col(33), cyan = col(36);

function printRepo(repo) {
  if (repo.error) {
    console.log(`${red("✖")} ${repo.name} ${dim(repo.error)}`);
    return;
  }
  const parts = [bold(repo.name), dim(repo.branch)];
  if (repo.ahead) parts.push(green(`↑${repo.ahead}`));
  if (repo.behind) parts.push(yellow(`↓${repo.behind}`));
  if (!repo.upstream && repo.unpushed) parts.push(yellow(`${repo.unpushed} unpushed`));
  if (repo.dirty) parts.push(yellow(`${repo.dirty} changed`));
  if (repo.merged.length) parts.push(cyan(`${repo.merged.length} merged`));
  if (repo.stashes.length) parts.push(yellow(`${repo.stashes.length} stash${repo.stashes.length === 1 ? "" : "es"}`));
  console.log(parts.join("  "));
  console.log(dim(`   ${repo.lastCommit} · ${repo.lastSubject}`));
  if (repo.merged.length) console.log(dim(`   branches: ${repo.merged.join(", ")}`));
  if (repo.stashes.length) {
    for (const stash of repo.stashes) console.log(dim(`   ${stash.ref} · ${stash.when} · ${stash.message}`));
  }
  if (!repo.upstream && repo.unpushed) console.log(yellow(`   ⚠ ${repo.unpushed} commit(s) not on any remote — push before deleting anything`));
}

export async function run(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      depth: { type: "string", default: "2" },
      "dry-run": { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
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

  const roots = positionals.length ? positionals : ["."];
  const depth = Math.max(0, Number(values.depth) || 2);
  const repos = [];
  for (const root of roots) repos.push(...await scanRepos(root, { depth }));

  if (values.json) {
    console.log(JSON.stringify({ repos, dryRun: values["dry-run"] }, null, 2));
    return 0;
  }

  if (repos.length === 0) {
    console.log(dim("No git repositories found. Try --depth 3 or pass a folder."));
    return 0;
  }

  console.log(`${bold("git-tidy")} ${dim(`${repos.length} repo${repos.length === 1 ? "" : "s"}`)}\n`);
  for (const repo of repos) {
    printRepo(repo);
    console.log("");
  }

  const candidates = repos.filter((repo) => !repo.error && repo.merged.length > 0);
  const totalMerged = candidates.reduce((sum, repo) => sum + repo.merged.length, 0);
  const stashTotal = repos.reduce((sum, repo) => sum + (repo.stashes?.length ?? 0), 0);
  const unpushed = repos.filter((repo) => !repo.error && ((repo.ahead ?? 0) > 0 || (!repo.upstream && (repo.unpushed ?? 0) > 0)));

  if (unpushed.length) {
    console.log(yellow(`⚠ ${unpushed.length} repo(s) have commits that are not pushed: ${unpushed.map((repo) => repo.name).join(", ")}`));
  }
  if (stashTotal) {
    console.log(yellow(`⚠ ${stashTotal} stash${stashTotal === 1 ? "" : "es"} lingering. Review with: git stash list`));
  }
  if (totalMerged === 0) {
    console.log(green("✔ Nothing to clean: no merged local branches."));
    return 0;
  }

  if (values["dry-run"]) {
    console.log(`\n${cyan("Dry run:")} would delete ${totalMerged} merged branch${totalMerged === 1 ? "" : "es"}:`);
    for (const repo of candidates) {
      console.log(`  ${repo.name}: ${repo.merged.join(", ")}`);
    }
    return 0;
  }

  const interactive = process.stdin.isTTY && !values.yes;
  const rl = interactive ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
  const deleted = [];
  const failed = [];

  try {
    for (const repo of candidates) {
      let go = values.yes;
      if (interactive) {
        const answer = await rl.question(`${bold(repo.name)}: delete ${repo.merged.length} merged branch${repo.merged.length === 1 ? "" : "es"} (${repo.merged.join(", ")})? [y/N] `);
        go = /^y(es)?$/i.test(answer.trim());
      }
      if (!go) continue;
      for (const branch of repo.merged) {
        try {
          await deleteMergedBranch(repo.path, branch);
          deleted.push({ repo: repo.name, branch });
        } catch (err) {
          failed.push({ repo: repo.name, branch, error: err.message.split("\n")[0] });
        }
      }
    }
  } finally {
    rl?.close();
  }

  console.log("");
  for (const item of deleted) console.log(green(`✔ ${item.repo}: deleted ${item.branch}`));
  for (const item of failed) console.log(red(`✖ ${item.repo}: could not delete ${item.branch} (${item.error})`));
  if (deleted.length === 0 && failed.length === 0) console.log(dim("Nothing deleted."));
  return failed.length ? 1 : 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  run().then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(red(err.stack ?? String(err)));
    process.exitCode = 1;
  });
}
