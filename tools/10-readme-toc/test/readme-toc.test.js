import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseHeadings, buildToc, updateToc, updateBadges, replaceBlock, TOC_START, TOC_END } from "../lib/toc.js";
import { readManifest } from "../lib/manifest.js";

const DOC = `# Project

Intro text.

## Install
### With npm
### From source

## Usage
Use it.

## Install

\`\`\`md
# not a heading
\`\`\`
`;

test("parses headings, skips fenced code and de-duplicates slugs", () => {
  const headings = parseHeadings(DOC);
  assert.deepEqual(headings.map((h) => [h.level, h.text]), [
    [1, "Project"],
    [2, "Install"],
    [3, "With npm"],
    [3, "From source"],
    [2, "Usage"],
    [2, "Install"],
  ]);
  const installs = headings.filter((h) => h.text === "Install");
  assert.deepEqual(installs.map((h) => h.slug), ["install", "install-1"]);
});

test("buildToc nests by level and honours min/max", () => {
  const toc = buildToc(DOC, { minLevel: 2, maxLevel: 3 });
  assert.equal(toc, `**Table of contents**

- [Install](#install)
  - [With npm](#with-npm)
  - [From source](#from-source)
- [Usage](#usage)
- [Install](#install-1)`);
});

test("updateToc inserts after the first heading and is idempotent", () => {
  const once = updateToc(DOC);
  assert.equal(once.changed, true);
  assert.ok(once.markdown.startsWith("# Project\n\n" + TOC_START));
  assert.ok(once.markdown.includes("- [Usage](#usage)"));
  const twice = updateToc(once.markdown);
  assert.equal(twice.changed, false);
  assert.equal(twice.markdown, once.markdown);
});

test("updateToc replaces the content between existing markers", () => {
  const doc = `# T\n\n${TOC_START}\nstale\n${TOC_END}\n\n## Keep\n`;
  const result = updateToc(doc);
  assert.equal(result.changed, true);
  assert.match(result.markdown, /- \[Keep\]\(#keep\)/);
  assert.doesNotMatch(result.markdown, /stale/);
});

test("replaceBlock reports absence cleanly", () => {
  assert.equal(replaceBlock("# x", TOC_START, TOC_END, "body"), null);
});

test("badges are generated from a manifest and stay stable", () => {
  const manifest = {
    version: "1.2.3",
    license: "MIT",
    language: { label: "node", value: ">=20" },
    ci: {
      image: "https://github.com/o/r/actions/workflows/ci.yml/badge.svg?branch=main",
      link: "https://github.com/o/r/actions/workflows/ci.yml",
    },
  };
  const first = updateBadges("# T", manifest, { force: true });
  assert.equal(first.changed, true);
  assert.match(first.markdown, /^<!-- badges -->\n\[!\[CI\]\(https:\/\/github\.com\/o\/r\/actions\/workflows\/ci\.yml\/badge\.svg\?branch=main\)\]/);
  assert.match(first.markdown, /img\.shields\.io\/badge\/version-1\.2\.3-blue/);
  assert.match(first.markdown, /license-MIT-green/);
  assert.match(first.markdown, /node-%3E%3D20-brightgreen/);
  const second = updateBadges(first.markdown, manifest);
  assert.equal(second.changed, false);
});

test("readManifest understands package.json", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "readme-toc-"));
  await writeFile(path.join(dir, "package.json"), JSON.stringify({
    name: "demo", version: "0.4.0", license: "MIT", engines: { node: ">=20" },
    repository: "git+https://github.com/draq123/demo.git",
  }));
  const manifest = await readManifest(dir);
  assert.equal(manifest.kind, "node");
  assert.equal(manifest.version, "0.4.0");
  assert.equal(manifest.language.value, ">=20");
  assert.equal(manifest.repository, "https://github.com/draq123/demo");
  assert.deepEqual(manifest.github, { owner: "draq123", repo: "demo" });
  assert.equal(manifest.ci, null);
  assert.equal(manifest.registry.name, "demo");
});

test("readManifest finds a workflow and builds a CI badge", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "readme-toc-"));
  await writeFile(path.join(dir, "package.json"), JSON.stringify({
    name: "demo", version: "0.4.0", repository: "https://github.com/draq123/demo.git",
  }));
  await mkdir(path.join(dir, ".github", "workflows"), { recursive: true });
  await writeFile(path.join(dir, ".github", "workflows", "ci.yml"), "name: CI\n");
  const manifest = await readManifest(dir);
  assert.equal(manifest.ci.workflow, "ci.yml");
  assert.equal(manifest.ci.branch, "main");
  assert.match(manifest.ci.image, /^https:\/\/github\.com\/draq123\/demo\/actions\/workflows\/ci\.yml\/badge\.svg\?branch=main$/);
  assert.match(manifest.ci.link, /\/actions\/workflows\/ci\.yml$/);
});
