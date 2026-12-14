import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const exec = promisify(execFile);

const MAX_BUFFER = 16 * 1024 * 1024;

export async function git(cwd, args) {
  const { stdout } = await exec("git", args, { cwd, windowsHide: true, maxBuffer: MAX_BUFFER });
  return stdout.trim();
}

async function gitOk(cwd, args) {
  try {
    return await git(cwd, args);
  } catch {
    return null;
  }
}

const SKIP_NAMES = new Set([".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build", "vendor", ".next", ".cache"]);

/** Find git repositories under root, up to `depth` levels deep. */
export async function findRepos(root, { depth = 2 } = {}) {
  const repos = [];
  async function visit(dir, level) {
    if (existsSync(path.join(dir, ".git"))) {
      repos.push(dir);
      return;
    }
    if (level >= depth) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || SKIP_NAMES.has(entry.name)) continue;
      await visit(path.join(dir, entry.name), level + 1);
    }
  }
  await visit(path.resolve(root), 0);
  return repos.sort();
}

function parseAheadBehind(value) {
  if (!value) return { ahead: 0, behind: 0 };
  const [ahead, behind] = value.split(/\s+/).map(Number);
  return { ahead: ahead || 0, behind: behind || 0 };
}

export async function currentBranch(dir) {
  const branch = await gitOk(dir, ["rev-parse", "--abbrev-ref", "HEAD"]);
  return branch && branch !== "HEAD" ? branch : "(detached)";
}

/** The branch merged work is compared against. */
export async function baseBranch(dir) {
  const originHead = await gitOk(dir, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (originHead) return originHead.replace(/^origin\//, "");
  for (const candidate of ["main", "master", "develop"]) {
    if (await gitOk(dir, ["rev-parse", "--verify", "--quiet", candidate])) return candidate;
  }
  return currentBranch(dir);
}

export async function repoInfo(dir) {
  const name = path.basename(dir);
  const branch = await currentBranch(dir);
  const base = await baseBranch(dir);
  const status = await gitOk(dir, ["status", "--porcelain"]) ?? "";
  const dirty = status ? status.split(/\r?\n/).length : 0;
  const lastCommit = await gitOk(dir, ["log", "-1", "--format=%cr|%s"]) ?? "";
  const [relative, subject = ""] = lastCommit.split("|");

  const upstream = await gitOk(dir, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  let ahead = 0;
  let behind = 0;
  let unpushed = 0;
  if (upstream) {
    ({ ahead, behind } = parseAheadBehind(await gitOk(dir, ["rev-list", "--left-right", "--count", `HEAD...@{u}`])));
  } else {
    unpushed = Number(await gitOk(dir, ["rev-list", "--count", "--not", "--remotes", "HEAD"])) || 0;
  }

  const mergedOutput = await gitOk(dir, ["branch", "--merged", base, "--format=%(refname:short)"]) ?? "";
  const protectedNames = new Set([branch, "main", "master", "develop", "dev", "staging", base]);
  const merged = mergedOutput
    .split(/\r?\n/)
    .map((line) => line.replace(/^\*\s*/, "").trim())
    .filter((line) => line && !protectedNames.has(line) && !/^release\//.test(line));

  const stashOutput = await gitOk(dir, ["stash", "list", "--format=%gd|%cr|%s"]) ?? "";
  const stashes = stashOutput.split(/\r?\n/).filter(Boolean).map((line) => {
    const [ref, when, ...rest] = line.split("|");
    return { ref, when, message: rest.join("|") };
  });

  return {
    path: dir,
    name,
    branch,
    base,
    dirty,
    lastCommit: relative || "unknown",
    lastSubject: subject,
    upstream: upstream ?? null,
    ahead,
    behind,
    unpushed,
    merged,
    stashes,
  };
}

export async function deleteMergedBranch(dir, branch) {
  await git(dir, ["branch", "-d", branch]);
}

export async function scanRepos(root, { depth = 2 } = {}) {
  const dirs = await findRepos(root, { depth });
  const repos = [];
  for (const dir of dirs) {
    try {
      repos.push(await repoInfo(dir));
    } catch (err) {
      repos.push({ path: dir, name: path.basename(dir), error: err.message });
    }
  }
  return repos;
}
