import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { findRepos, repoInfo, deleteMergedBranch } from "../lib/git.js";

const exec = promisify(execFile);
const hasGit = await exec("git", ["--version"]).then(() => true).catch(() => false);

async function gitIn(cwd, args) {
  await exec("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd });
}

test("finds repositories without descending into them", { skip: !hasGit }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "git-tidy-"));
  await exec("git", ["init", "-b", "main", path.join(root, "one")]);
  await exec("git", ["init", "-b", "main", path.join(root, "nested", "two")]);
  const repos = await findRepos(root, { depth: 3 });
  assert.deepEqual(repos.map((repo) => path.basename(repo)).sort(), ["one", "two"]);
});

test("reports merged branches, dirtiness and stashes", { skip: !hasGit }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "git-tidy-repo-"));
  await exec("git", ["init", "-b", "main", dir]);
  await writeFile(path.join(dir, "file.txt"), "one");
  await gitIn(dir, ["add", "."]);
  await gitIn(dir, ["commit", "-m", "initial"]);

  await gitIn(dir, ["checkout", "-b", "feature/done"]);
  await writeFile(path.join(dir, "feature.txt"), "two");
  await gitIn(dir, ["add", "."]);
  await gitIn(dir, ["commit", "-m", "feature work"]);
  await gitIn(dir, ["checkout", "main"]);
  await gitIn(dir, ["merge", "--no-ff", "-m", "merge feature", "feature/done"]);

  await gitIn(dir, ["checkout", "-b", "feature/open"]);
  await writeFile(path.join(dir, "open.txt"), "three");
  await gitIn(dir, ["add", "."]);
  await gitIn(dir, ["commit", "-m", "open work"]);
  await gitIn(dir, ["checkout", "main"]);

  await writeFile(path.join(dir, "dirty.txt"), "uncommitted");
  await writeFile(path.join(dir, "stash.txt"), "to stash");
  await gitIn(dir, ["add", "stash.txt"]);
  await gitIn(dir, ["stash", "push", "-m", "leftover work"]);

  const info = await repoInfo(dir);
  assert.equal(info.branch, "main");
  assert.equal(info.base, "main");
  assert.deepEqual(info.merged, ["feature/done"]);
  assert.equal(info.dirty, 1);
  assert.equal(info.stashes.length, 1);
  assert.match(info.stashes[0].message, /leftover work/);

  await deleteMergedBranch(dir, "feature/done");
  const after = await repoInfo(dir);
  assert.deepEqual(after.merged, []);
});
