#!/usr/bin/env node
import { parseArgs } from "node:util";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { extractText } from "../lib/html.js";
import { lineDiff, formatDiff } from "../lib/diff.js";
import { defaultStateFile, loadState, saveState, sendWebhook, stateKey, webhookKind } from "../lib/state.js";

const HELP = `page-watch - watch a page (or one CSS selector) and get pinged when it changes

Usage:
  page-watch --url <url> --webhook <discord|slack|telegram|generic url> [options]

Options:
  --url <url>          Page to watch (positional argument also works)
  --selector <css>     Only hash the text inside this element (e.g. "main .price")
  --interval <sec>     Re-check every N seconds         (default: run once)
  --webhook <url>      Discord / Slack / Telegram / any JSON endpoint
  --chat <id>          Telegram chat id (required for Telegram)
  --state <file>       State file              (default: ~/.page-watch/state.json)
  --timeout <ms>       Request timeout                         (default: 20000)
  --diff-lines <n>     Unchanged context lines in the diff          (default: 3)
  --reset              Forget the stored baseline before checking
  --test-webhook       Send a test message and exit
  --json               One JSON object per event
  --no-color           Disable ANSI colors
  -h, --help           Show this help
`;

const col = (code) => (text) => (process.env.NO_COLOR || !process.stdout.isTTY ? String(text) : `\u001b[${code}m${text}\u001b[0m`);
const bold = col(1), dim = col(2), green = col(32), red = col(31), yellow = col(33), cyan = col(36);

const MAX_STORED_TEXT = 20_000;

async function fetchPage(url, timeout) {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(timeout),
    headers: {
      "user-agent": "Mozilla/5.0 (compatible; page-watch/1.0)",
      accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      "accept-language": "en",
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

function hash(text) {
  return createHash("sha256").update(text).digest("hex");
}

export async function run(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      url: { type: "string" },
      selector: { type: "string" },
      interval: { type: "string" },
      webhook: { type: "string" },
      chat: { type: "string" },
      state: { type: "string" },
      timeout: { type: "string", default: "20000" },
      "diff-lines": { type: "string", default: "3" },
      reset: { type: "boolean", default: false },
      "test-webhook": { type: "boolean", default: false },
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

  if (values["test-webhook"]) {
    if (!values.webhook) {
      console.error(red("--test-webhook needs --webhook <url>"));
      return 1;
    }
    const result = await sendWebhook(values.webhook, "page-watch test: your webhook works.");
    console.log(result.ok ? green(`✔ ${result.kind} webhook responded ${result.status}`) : red(`✖ ${result.kind} webhook responded ${result.status}`));
    return result.ok ? 0 : 1;
  }

  const url = values.url ?? positionals[0];
  if (!url) {
    console.error(red("Missing --url <url>. Try --help."));
    return 1;
  }

  const stateFile = values.state ? path.resolve(values.state) : defaultStateFile();
  const key = stateKey(url, values.selector);
  const timeout = Math.max(1000, Number(values.timeout) || 20_000);
  const context = Math.max(0, Number(values["diff-lines"]) || 0);
  const intervalMs = values.interval ? Math.max(10, Number(values.interval)) * 1000 : 0;

  if (values.reset) {
    const state = await loadState(stateFile);
    delete state[key];
    await saveState(state, stateFile);
    if (!values.json) console.log(dim(`Reset baseline for ${key}`));
  }

  let stopping = false;
  const stop = () => { stopping = true; };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  const check = async () => {
    const html = await fetchPage(url, timeout);
    const text = extractText(html, values.selector);
    if (!text) {
      const message = values.selector
        ? `Selector "${values.selector}" matched nothing on ${url}`
        : `No readable text found on ${url}`;
      if (values.json) console.log(JSON.stringify({ url, event: "empty", message }));
      else console.error(yellow(`! ${message}`));
      return 2;
    }

    const digest = hash(text);
    const state = await loadState(stateFile);
    const previous = state[key];

    if (!previous) {
      state[key] = { hash: digest, text: text.slice(0, MAX_STORED_TEXT), at: new Date().toISOString() };
      await saveState(state, stateFile);
      if (values.json) console.log(JSON.stringify({ url, selector: values.selector ?? null, event: "baseline", hash: digest, chars: text.length }));
      else console.log(`${green("✔ Baseline stored")} ${dim(`(${text.length} chars, ${digest.slice(0, 12)})`)}`);
      return 0;
    }

    if (previous.hash === digest) {
      if (values.json) console.log(JSON.stringify({ url, selector: values.selector ?? null, event: "unchanged", hash: digest }));
      else console.log(`${dim("• No change")} ${dim(new Date().toLocaleTimeString())}`);
      return 0;
    }

    const ops = lineDiff(previous.text ?? "", text, { context });
    const diffText = formatDiff(ops);
    const title = `Page changed: ${url}${values.selector ? ` (${values.selector})` : ""}`;

    if (values.json) {
      console.log(JSON.stringify({ url, selector: values.selector ?? null, event: "changed", oldHash: previous.hash, newHash: digest, diff: ops, at: new Date().toISOString() }));
    } else {
      console.log(`\n${bold(yellow("↻ Changed"))} ${dim(new Date().toLocaleString())}`);
      console.log(dim("─".repeat(Math.min(60, process.stdout.columns ?? 60))));
      console.log(diffText);
    }

    if (values.webhook) {
      const message = `${title}\n\n${diffText}`;
      const result = await sendWebhook(values.webhook, message, {
        chatId: values.chat,
        payload: { text: message, url, oldHash: previous.hash, newHash: digest, at: new Date().toISOString() },
      }).catch((err) => ({ ok: false, error: err.message }));
      if (!values.json) {
        console.log(result.ok
          ? green(`✔ Notified ${webhookKind(values.webhook)} (${result.status})`)
          : red(`✖ Webhook failed: ${result.error ?? result.status}`));
      }
    }

    state[key] = { hash: digest, text: text.slice(0, MAX_STORED_TEXT), at: new Date().toISOString() };
    await saveState(state, stateFile);
    return 0;
  };

  if (!intervalMs) return check();

  if (!values.json) console.log(`${bold("Watching")} ${cyan(url)} ${dim(`every ${intervalMs / 1000}s — Ctrl+C to stop`)}`);
  // Allow `while (!stopping)` to run until interrupted.
  for (;;) {
    try {
      await check();
    } catch (err) {
      console.error(red(`! ${err.message}`));
    }
    if (stopping) break;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    if (stopping) break;
  }
  return 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  run().then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(red(err.stack ?? String(err)));
    process.exitCode = 1;
  });
}
