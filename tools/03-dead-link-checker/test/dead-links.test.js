import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { extractLinks, headingAnchors, slugify, fenceMask } from "../lib/markdown.js";
import { checkDocs, splitTarget, mapLimit } from "../lib/check.js";

test("slugify matches GitHub heading anchors", () => {
  assert.equal(slugify("Hello, World!"), "hello-world");
  assert.equal(slugify("  Getting Started  "), "getting-started");
  assert.equal(slugify("C++ & Rust: a comparison"), "c--rust-a-comparison");
  assert.equal(slugify("Über uns"), "über-uns");
});

test("heading anchors handle duplicates and HTML anchors", () => {
  const anchors = headingAnchors(`# Title
## Setup
## Setup
<a name="custom"></a>
`);
  assert.deepEqual([...anchors].sort(), ["custom", "setup", "setup-1", "title"]);
});

test("fenced code blocks are ignored", () => {
  const masked = fenceMask("```js\nprocess.env.X\n```\nafter");
  assert.equal(masked[1], "");
  assert.equal(masked[3], "after");
});

test("extracts inline, image, reference, autolink and html links", () => {
  const text = `# Doc
[site](https://example.com) and ![img](./pic.png)
[ref][r1]
<https://auto.example>
<a href="/html-page">x</a>
<img src="/image.png">

[r1]: https://ref.example/page
`;
  const { links } = extractLinks(text);
  const targets = links.map((link) => link.target).sort();
  assert.deepEqual(targets, [
    "./pic.png",
    "/html-page",
    "/image.png",
    "https://auto.example",
    "https://example.com",
    "https://ref.example/page",
  ]);
});

test("splitTarget separates path, query and anchor", () => {
  assert.deepEqual(splitTarget("docs/a%20b.md?x=1#part"), { pathPart: "docs/a%20b.md", hash: "part" });
  assert.deepEqual(splitTarget("#local"), { pathPart: "", hash: "local" });
});

test("mapLimit keeps result order", async () => {
  const out = await mapLimit([1, 2, 3, 4], 2, async (n) => n * 2);
  assert.deepEqual(out, [2, 4, 6, 8]);
});

test("checkDocs finds missing files and bad anchors offline", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dead-links-"));
  await mkdir(path.join(dir, "docs"));
  await writeFile(path.join(dir, "README.md"), `# Home\n\n[ok](./docs/guide.md#install)\n[bad anchor](./docs/guide.md#nope)\n[missing](./docs/nope.md)\n[self](#home)\n[external](https://example.com)\n`);
  await writeFile(path.join(dir, "docs", "guide.md"), `# Guide\n\n## Install\n`);

  const report = await checkDocs(dir, { offline: true });
  const checks = report.files.flatMap((file) => file.checks.map((check) => [check.target, check.status]));
  assert.deepEqual(checks.sort(), [
    ["./docs/guide.md#install", "ok"],
    ["./docs/guide.md#nope", "broken"],
    ["./docs/nope.md", "broken"],
    ["#home", "ok"],
    ["https://example.com", "skipped"],
  ].sort());
  assert.equal(report.summary.broken, 2);
  assert.equal(report.summary.skipped, 1);
});
