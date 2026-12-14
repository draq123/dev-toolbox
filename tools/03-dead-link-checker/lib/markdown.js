/**
 * Small, dependency-free Markdown link extractor.
 * Understands inline links, images, reference definitions, bare autolinks
 * and raw HTML href/src attributes. Fenced code blocks are ignored.
 */

export function fenceMask(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  let fence = null;
  for (const line of lines) {
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      if (open && open[1][0] === fence[0] && open[1].length >= fence.length) fence = null;
      out.push("");
      continue;
    }
    if (open) {
      fence = open[1];
      out.push("");
      continue;
    }
    out.push(line);
  }
  return out;
}

export function inlineText(raw) {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*_~]{1,3}/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

/** GitHub-flavoured heading slug. */
export function slugify(heading) {
  return heading
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

export function headingAnchors(text) {
  const anchors = new Set();
  const counts = new Map();
  const source = fenceMask(text);
  for (const line of source) {
    const m = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (!m) continue;
    const base = slugify(inlineText(m[2]));
    if (!base) continue;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    anchors.add(seen === 0 ? base : `${base}-${seen}`);
  }
  for (const line of source) {
    for (const m of line.matchAll(/<a\s[^>]*(?:name|id)\s*=\s*["']([^"']+)["']/gi)) anchors.add(m[1]);
    for (const m of line.matchAll(/<[^>]+\sid\s*=\s*["']([^"']+)["']/gi)) anchors.add(m[1]);
  }
  return anchors;
}

const INLINE_LINK = /!?\[[^\]]*\]\(\s*<?([^()\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
const REF_DEF = /^\s{0,3}\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s+["'(].*)?$/;
const REF_LINK = /!?\[([^\]]+)\]\[([^\]]*)\]/g;
const SHORTCUT_REF = /!?\[([^\]]+)\](?![([])/g;
const AUTOLINK = /<((?:https?|mailto):[^>\s]+)>/g;
const HTML_HREF = /<a\s[^>]*href\s*=\s*["']([^"']+)["']/gi;
const HTML_SRC = /<img\s[^>]*src\s*=\s*["']([^"']+)["']/gi;

export function extractLinks(text) {
  const lines = fenceMask(text);
  const defs = new Map();
  const headings = [];
  const links = [];
  const seen = new Set();

  const push = (target, line, kind) => {
    const key = `${line}|${target}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ target, line, kind });
  };

  const defLines = new Set();
  lines.forEach((line, index) => {
    const def = line.match(REF_DEF);
    if (def) {
      defs.set(def[1].trim().toLowerCase(), def[2]);
      defLines.add(index);
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) headings.push({ level: heading[1].length, text: inlineText(heading[2]), line: index + 1 });
  });

  lines.forEach((line, index) => {
    if (defLines.has(index)) return;
    const clean = line.replace(/`[^`]*`/g, "");
    const lineNo = index + 1;

    for (const m of clean.matchAll(INLINE_LINK)) push(m[1], lineNo, "inline");
    for (const m of clean.matchAll(AUTOLINK)) push(m[1], lineNo, "autolink");
    for (const m of clean.matchAll(HTML_HREF)) push(m[1], lineNo, "html");
    for (const m of clean.matchAll(HTML_SRC)) push(m[1], lineNo, "html");

    for (const m of clean.matchAll(REF_LINK)) {
      const id = (m[2] || m[1]).trim().toLowerCase();
      const target = defs.get(id);
      if (target) push(target, lineNo, "reference");
    }
    for (const m of clean.matchAll(SHORTCUT_REF)) {
      const target = defs.get(m[1].trim().toLowerCase());
      if (target) push(target, lineNo, "reference");
    }
  });

  return { links, headings, defs };
}
