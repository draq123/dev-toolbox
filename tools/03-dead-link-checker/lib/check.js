import { readdir, readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { extractLinks, headingAnchors } from "./markdown.js";

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "out", "coverage", ".next", "vendor", ".venv", "__pycache__"]);

export async function findMarkdownFiles(root, exts = [".md", ".mdx", ".markdown"]) {
  const files = [];
  async function visit(dir) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) await visit(full);
      } else if (entry.isFile() && exts.includes(path.extname(entry.name).toLowerCase())) {
        files.push(full);
      }
    }
  }
  await visit(root);
  return files.sort();
}

export function isExternal(target) {
  return /^https?:\/\//i.test(target);
}

/** Split "file.md#anchor?x=1" into its parts. */
export function splitTarget(target) {
  const hashIndex = target.indexOf("#");
  const hash = hashIndex === -1 ? "" : target.slice(hashIndex + 1);
  const beforeHash = hashIndex === -1 ? target : target.slice(0, hashIndex);
  const queryIndex = beforeHash.indexOf("?");
  const pathPart = queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex);
  return { pathPart, hash };
}

export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function fetchStatus(url, { timeout = 10_000 } = {}) {
  const request = async (method) => {
    const res = await fetch(url, {
      method,
      redirect: "follow",
      signal: AbortSignal.timeout(timeout),
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; dead-links/1.0; +https://github.com)",
        accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      },
    });
    try {
      await res.arrayBuffer();
    } catch {
      /* body may be empty or streamed away */
    }
    return res.status;
  };

  let status = await request("HEAD");
  if ([400, 403, 405, 501].includes(status)) status = await request("GET");
  return status;
}

async function localAnchors(file, cache) {
  if (cache.has(file)) return cache.get(file);
  let anchors = null;
  if (existsSync(file)) anchors = headingAnchors(await readFile(file, "utf8"));
  cache.set(file, anchors);
  return anchors;
}

/**
 * Check every link in every Markdown file under `root`.
 * Returns a structured report.
 */
export async function checkDocs(root, options = {}) {
  const {
    offline = false,
    concurrency = 8,
    timeout = 10_000,
    skip = null,
    verbose = false,
  } = options;

  const files = await findMarkdownFiles(root, options.exts);
  const reports = [];
  const anchorCache = new Map();
  const externalUrls = new Map();

  for (const file of files) {
    const text = await readFile(file, "utf8");
    const { links } = extractLinks(text);
    const checks = [];
    for (const link of links) {
      if (!link.target || link.target.startsWith("<")) continue;
      if (/^(mailto|tel|data|javascript):/i.test(link.target)) {
        checks.push({ ...link, status: "skipped", detail: "non-http scheme" });
        continue;
      }
      if (skip && skip.test(link.target)) {
        checks.push({ ...link, status: "skipped", detail: "matched --skip" });
        continue;
      }
      if (isExternal(link.target)) {
        if (offline) {
          checks.push({ ...link, status: "skipped", detail: "offline mode" });
        } else {
          externalUrls.set(link.target, null);
          checks.push({ ...link, status: "pending" });
        }
        continue;
      }
      if (link.target.startsWith("#")) {
        const anchors = await localAnchors(file, anchorCache);
        const hash = link.target.slice(1);
        checks.push({
          ...link,
          status: anchors?.has(hash) ? "ok" : "broken",
          detail: anchors?.has(hash) ? "anchor" : `missing anchor #${hash}`,
        });
        continue;
      }

      const { pathPart, hash } = splitTarget(link.target);
      const decoded = safeDecode(pathPart);
      const targetFile = path.resolve(path.dirname(file), decoded);
      if (!existsSync(targetFile)) {
        checks.push({ ...link, status: "broken", detail: `missing file ${path.relative(root, targetFile)}` });
        continue;
      }
      const info = await stat(targetFile);
      if (info.isDirectory()) {
        checks.push({ ...link, status: "ok", detail: "directory" });
        continue;
      }
      if (hash && /\.(md|mdx|markdown)$/i.test(targetFile)) {
        const anchors = await localAnchors(targetFile, anchorCache);
        checks.push({
          ...link,
          status: anchors?.has(hash) ? "ok" : "broken",
          detail: anchors?.has(hash) ? "anchor" : `missing anchor #${hash} in ${path.relative(root, targetFile)}`,
        });
        continue;
      }
      checks.push({ ...link, status: "ok", detail: "file" });
    }
    reports.push({ file: path.relative(root, file) || path.basename(file), checks });
  }

  if (externalUrls.size) {
    const urls = [...externalUrls.keys()];
    const statuses = await mapLimit(urls, concurrency, async (url) => {
      try {
        return { url, status: await fetchStatus(url, { timeout }) };
      } catch (err) {
        return { url, error: err.name === "TimeoutError" ? "timeout" : err.message };
      }
    });
    for (const result of statuses) externalUrls.set(result.url, result);
  }

  let counts = { ok: 0, broken: 0, warn: 0, skipped: 0 };
  for (const report of reports) {
    for (const check of report.checks) {
      if (check.status === "pending") {
        const result = externalUrls.get(check.target);
        if (result?.error) {
          check.status = "broken";
          check.detail = result.error;
        } else if (result && result.status < 400) {
          check.status = "ok";
          check.detail = String(result.status);
        } else if (result && [401, 403, 429].includes(result.status)) {
          check.status = "warn";
          check.detail = `${result.status} (blocked or rate-limited)`;
        } else if (result) {
          check.status = "broken";
          check.detail = String(result.status);
        } else {
          check.status = "skipped";
          check.detail = "not checked";
        }
      }
      if (!verbose && check.status === "ok") continue;
      counts[check.status] = (counts[check.status] ?? 0) + 1;
    }
  }
  // Count all results (including hidden ok rows) for an accurate summary.
  counts = { ok: 0, broken: 0, warn: 0, skipped: 0 };
  let total = 0;
  for (const report of reports) {
    for (const check of report.checks) {
      counts[check.status] = (counts[check.status] ?? 0) + 1;
      total += 1;
    }
  }

  return {
    root,
    files: reports.filter((report) => options.verbose || report.checks.some((check) => check.status !== "ok")),
    summary: { files: reports.length, links: total, ...counts },
  };
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
