import test from "node:test";
import assert from "node:assert/strict";
import { parseHtml, selectAll, extractText, textOf, normalizeText, matchesSpec, parseSelector } from "../lib/html.js";
import { lineDiff, formatDiff } from "../lib/diff.js";
import { stateKey, webhookKind } from "../lib/state.js";

const PAGE = `<!doctype html>
<html><head><title>Test</title><style>.x{color:red}</style></head>
<body>
  <main class="content">
    <h1>Release notes</h1>
    <p class="version">1.2.3</p>
    <ul id="notes"><li>faster</li><li>safer</li></ul>
    <script>console.log("nope")</script>
  </main>
  <footer><p class="version">footer</p></footer>
</body></html>`;

test("parses a document tree and skips script text", () => {
  const root = parseHtml(PAGE);
  const main = selectAll(root, "main");
  assert.equal(main.length, 1);
  assert.equal(main[0].attrs.class, "content");
  const text = textOf(main[0]);
  assert.match(text, /Release notes/);
  assert.doesNotMatch(text, /console\.log/);
});

test("selector engine supports tags, classes, ids, attributes and combinators", () => {
  const root = parseHtml(PAGE);
  assert.equal(selectAll(root, "p.version").length, 2);
  assert.equal(selectAll(root, "main p.version").length, 1);
  assert.equal(selectAll(root, "main > p").length, 1);
  assert.equal(selectAll(root, "#notes li").length, 2);
  assert.equal(selectAll(root, "ul[id=notes]").length, 1);
  assert.equal(selectAll(root, "ul[id^=not]").length, 1);
  assert.equal(selectAll(root, "p.version, h1").length, 3);
});

test("extractText targets one selector and normalizes whitespace", () => {
  assert.equal(extractText(PAGE, "main .version"), "1.2.3");
  assert.equal(extractText(PAGE, "#notes"), "faster safer");
  assert.equal(normalizeText(" a \n\n  b "), "a\nb");
});

test("compound specs fail when attributes are missing", () => {
  const root = parseHtml(PAGE);
  const [[step]] = parseSelector("main.content");
  assert.equal(matchesSpec(selectAll(root, "main")[0], step.spec), true);
  const [[missing]] = parseSelector("main[data-x=1]");
  assert.equal(matchesSpec(selectAll(root, "main")[0], missing.spec), false);
});

test("lineDiff reports insertions and deletions with context", () => {
  const ops = lineDiff("a\nb\nc", "a\nB\nc");
  assert.equal(formatDiff(ops), "  a\n- b\n+ B\n  c");
  const compact = lineDiff("a\nb\nc\nd\ne", "a\nb\nc\nd\nE", { context: 0 });
  assert.deepEqual(compact.map((op) => op.type), ["-", "+"]);
});

test("state keys and webhook kinds are detected", () => {
  assert.equal(stateKey("https://x.test", ".a"), "https://x.test :: .a");
  assert.equal(webhookKind("https://discord.com/api/webhooks/1/x"), "discord");
  assert.equal(webhookKind("https://hooks.slack.com/services/x"), "slack");
  assert.equal(webhookKind("https://api.telegram.org/bot123/sendMessage"), "telegram");
  assert.equal(webhookKind("https://example.com/hook"), "generic");
});
