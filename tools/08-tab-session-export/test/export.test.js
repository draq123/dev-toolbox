import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "../export.js";

const { buildMarkdown, buildJson, domainOf, escapeTitle, escapeUrl, usable } = globalThis.TabExport;
const here = path.dirname(fileURLToPath(import.meta.url));

const tab = (title, url, extra = {}) => ({ title, url, pinned: false, active: false, index: 0, ...extra });

test("domainOf strips www and handles junk", () => {
  assert.equal(domainOf("https://www.github.com/a/b"), "github.com");
  assert.equal(domainOf("https://docs.google.com/document/d/1"), "docs.google.com");
  assert.equal(domainOf("not a url"), "other");
});

test("usable filters browser-internal pages", () => {
  assert.equal(usable(tab("a", "https://example.com")), true);
  assert.equal(usable(tab("new tab", "chrome://newtab/")), false);
  assert.equal(usable(tab("ext", "chrome-extension://abc/popup.html")), false);
  assert.equal(usable(tab("blank", "")), false);
});

test("markdown groups tabs by domain with a single window heading omitted", () => {
  const windows = [{ tab: 1, tabs: [tab("Repo", "https://github.com/x/y"), tab("Issues", "https://github.com/x/y/issues"), tab("Docs", "https://example.com/docs")] }];
  const { markdown, count } = buildMarkdown(windows, { groupDomains: true, exportedAt: new Date("2026-01-02T03:04:00Z") });
  assert.equal(count, 3);
  assert.doesNotMatch(markdown, /## Window 1/);
  assert.match(markdown, /### example\.com/);
  assert.match(markdown, /### github\.com/);
  assert.match(markdown, /- \[Repo\]\(https:\/\/github\.com\/x\/y\)/);
  assert.match(markdown, /3 tabs exported 2026-01-02 03:04/);
  assert.ok(markdown.indexOf("### example.com") < markdown.indexOf("### github.com"));
});

test("markdown labels multiple windows and escapes titles", () => {
  const windows = [
    { tab: 1, tabs: [tab("Weird [title]", "https://a.test/path with space")] },
    { tab: 2, tabs: [tab("Plain", "https://b.test/"), tab("Hidden", "about:blank")] },
  ];
  const { markdown, count } = buildMarkdown(windows, { groupDomains: false, exportedAt: new Date("2026-01-02T03:04:00Z") });
  assert.equal(count, 2);
  assert.match(markdown, /## Window 1 — 1 tab/);
  assert.match(markdown, /## Window 2 — 1 tab/);
  assert.match(markdown, /Weird \\\[title\\\]/);
  assert.match(markdown, /<https:\/\/a\.test\/path with space>/);
});

test("json snapshot counts tabs and skips empty windows", () => {
  const windows = [
    { tabs: [tab("One", "https://one.test", { pinned: true })] },
    { tabs: [tab("Blank", "chrome://newtab")] },
  ];
  const { json, count } = buildJson(windows, { exportedAt: new Date("2026-01-02T03:04:00Z") });
  const parsed = JSON.parse(json);
  assert.equal(count, 1);
  assert.equal(parsed.totalTabs, 1);
  assert.equal(parsed.windows.length, 1);
  assert.equal(parsed.windows[0].tabs[0].pinned, true);
  assert.equal(parsed.exportedAt, "2026-01-02T03:04:00.000Z");
});

test("escape helpers", () => {
  assert.equal(escapeTitle("a [b] c"), "a \\[b\\] c");
  assert.equal(escapeUrl("https://x.test/a(b)"), "<https://x.test/a(b)>");
  assert.equal(escapeUrl("https://x.test/plain"), "https://x.test/plain");
});

test("generated icons are valid PNGs", () => {
  for (const size of [16, 48, 128]) {
    const file = path.join(here, "..", "icons", `icon${size}.png`);
    const buffer = readFileSync(file);
    assert.deepEqual([...buffer.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(buffer.readUInt32BE(16), size);
    assert.equal(buffer.readUInt32BE(20), size);
  }
});
