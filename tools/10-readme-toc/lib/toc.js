export const TOC_START = "<!-- toc -->";
export const TOC_END = "<!-- /toc -->";
export const BADGES_START = "<!-- badges -->";
export const BADGES_END = "<!-- /badges -->";

function maskFences(markdown) {
  const lines = markdown.split("\n");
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

export function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

export function stripInline(text) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*_~]{1,3}/g, "")
    .trim();
}

/** All Markdown headings, with GitHub-style anchors. */
export function parseHeadings(markdown) {
  const lines = maskFences(markdown);
  const headings = [];
  const counts = new Map();
  const push = (level, raw) => {
    const text = stripInline(raw);
    if (!text) return;
    const base = slugify(text);
    if (!base) return;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    headings.push({ level, text, slug: seen === 0 ? base : `${base}-${seen}` });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const atx = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (atx) {
      push(atx[1].length, atx[2]);
      continue;
    }
    const setext = i + 1 < lines.length && lines[i + 1].match(/^\s{0,3}(=+|-+)\s*$/);
    if (setext && line.trim() && !/^\s{0,3}([-*+]|\d+\.)\s/.test(line)) {
      push(setext[1][0] === "=" ? 1 : 2, line);
      i += 1;
    }
  }
  return headings;
}

export function buildToc(markdown, { minLevel = 2, maxLevel = 4 } = {}) {
  const headings = parseHeadings(markdown).filter((h) => h.level >= minLevel && h.level <= maxLevel);
  if (headings.length === 0) return "";
  const base = Math.min(...headings.map((h) => h.level));
  const lines = ["**Table of contents**", ""];
  for (const heading of headings) {
    const indent = "  ".repeat(Math.max(0, heading.level - base));
    lines.push(`${indent}- [${heading.text}](#${heading.slug})`);
  }
  return lines.join("\n");
}

export function replaceBlock(markdown, start, end, body) {
  const startIndex = markdown.indexOf(start);
  if (startIndex === -1) return null;
  const endIndex = markdown.indexOf(end, startIndex + start.length);
  if (endIndex === -1) return null;
  return {
    before: markdown.slice(0, startIndex),
    after: markdown.slice(endIndex + end.length),
    changed: markdown.slice(startIndex, endIndex + end.length) !== `${start}\n${body}\n${end}`,
  };
}

function insertAfterFirstHeading(markdown, block) {
  const lines = markdown.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    if (/^\s{0,3}#{1,6}\s+/.test(lines[i])) {
      const head = lines.slice(0, i + 1);
      const tail = lines.slice(i + 1);
      while (tail.length && tail[0].trim() === "") tail.shift();
      return `${head.join("\n")}\n\n${block}\n\n${tail.join("\n")}`;
    }
  }
  return `${block}\n\n${markdown}`;
}

export function updateToc(markdown, options = {}) {
  const body = buildToc(markdown, options);
  if (!body) return { markdown, changed: false, toc: "" };

  const existing = replaceBlock(markdown, TOC_START, TOC_END, body);
  if (existing) {
    const next = `${existing.before}${TOC_START}\n${body}\n${TOC_END}${existing.after}`;
    return { markdown: next, changed: next !== markdown, toc: body };
  }

  const block = `${TOC_START}\n${body}\n${TOC_END}`;
  return { markdown: insertAfterFirstHeading(markdown, block), changed: true, toc: body };
}

function badge(label, message, color, link) {
  const escape = (value) => encodeURIComponent(String(value).replace(/-/g, "--").replace(/_/g, "__").replace(/ /g, "_"));
  const image = `https://img.shields.io/badge/${escape(label)}-${escape(message)}-${color}.svg`;
  return link ? `[![${label}](${image})](${link})` : `![${label}](${image})`;
}

export function buildBadges(manifest) {
  if (!manifest) return "";
  const badges = [];
  if (manifest.ci) badges.push(`[![CI](${manifest.ci.image})](${manifest.ci.link})`);
  if (manifest.version) badges.push(badge("version", manifest.version, "blue"));
  if (manifest.license) badges.push(badge("license", manifest.license, "green"));
  if (manifest.language) badges.push(badge(manifest.language.label, manifest.language.value, "brightgreen"));
  if (manifest.registry?.name) {
    badges.push(badge(manifest.registry.label ?? "package", manifest.registry.name, "orange", manifest.registry.link));
  }
  return badges.join(" ");
}

export function updateBadges(markdown, manifest, { force = false, link } = {}) {
  const body = buildBadges(manifest ? { ...manifest, registry: manifest.registry ?? null } : null);
  if (!body) return { markdown, changed: false, badges: "" };

  const existing = replaceBlock(markdown, BADGES_START, BADGES_END, body);
  if (existing) {
    const next = `${existing.before}${BADGES_START}\n${body}\n${BADGES_END}${existing.after}`;
    return { markdown: next, changed: next !== markdown, badges: body };
  }
  if (!force) return { markdown, changed: false, badges: body };

  const block = `${BADGES_START}\n${body}\n${BADGES_END}`;
  return { markdown: `${block}\n\n${markdown.replace(/^\n+/, "")}`, changed: true, badges: body };
}
