import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const SKIP_DIRS = new Set([
  "node_modules", ".git", ".hg", ".svn", "dist", "build", "out", "coverage",
  "vendor", ".venv", "venv", "__pycache__", ".next", ".nuxt", ".svelte-kit",
  "target", ".idea", ".vscode", ".cache", ".turbo", "bower_components",
]);

const BINARY_EXTS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".zip", ".gz",
  ".tar", ".7z", ".rar", ".mp3", ".mp4", ".mov", ".wav", ".woff", ".woff2",
  ".ttf", ".eot", ".so", ".dll", ".exe", ".class", ".jar", ".lock",
]);

const JS_EXTS = [".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro"];

/**
 * Each rule maps a set of file extensions to regexes whose first capture
 * group is the environment variable name.
 */
export const RULES = [
  {
    exts: JS_EXTS,
    patterns: [
      /process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
      /process\.env\[\s*['"`]([A-Za-z_][A-Za-z0-9_]*)['"`]\s*\]/g,
      /import\.meta\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
      /import\.meta\.env\[\s*['"`]([A-Za-z_][A-Za-z0-9_]*)['"`]\s*\]/g,
      /Deno\.env\.get\(\s*['"`]([A-Za-z_][A-Za-z0-9_]*)['"`]/g,
    ],
  },
  {
    exts: [".py"],
    patterns: [
      /os\.getenv\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g,
      /os\.environ\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g,
      /os\.environ\.get\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g,
      /environ\.get\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g,
    ],
  },
  {
    exts: [".go"],
    patterns: [
      /os\.Getenv\(\s*"([A-Za-z_][A-Za-z0-9_]*)"/g,
      /os\.LookupEnv\(\s*"([A-Za-z_][A-Za-z0-9_]*)"/g,
    ],
  },
  {
    exts: [".rb"],
    patterns: [
      /ENV\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g,
      /ENV\.fetch\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g,
    ],
  },
  {
    exts: [".php"],
    patterns: [
      /getenv\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g,
      /\$_ENV\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g,
    ],
  },
  {
    exts: [".java", ".kt", ".kts", ".scala"],
    patterns: [/System\.getenv\(\s*"([A-Za-z_][A-Za-z0-9_]*)"/g],
  },
  {
    exts: [".cs"],
    patterns: [/Environment\.GetEnvironmentVariable\(\s*"([A-Za-z_][A-Za-z0-9_]*)"/g],
  },
  {
    exts: [".rs"],
    patterns: [/env::var\(\s*"([A-Za-z_][A-Za-z0-9_]*)"/g],
  },
  {
    exts: [".sh", ".bash", ".zsh", ".fish", ".ps1"],
    patterns: [
      /\$\{([A-Z_][A-Z0-9_]*)\}/g,
      /\$([A-Z_][A-Z0-9_]*)\b/g,
    ],
  },
];

function ruleFor(file) {
  const ext = path.extname(file).toLowerCase();
  return RULES.find((rule) => rule.exts.includes(ext));
}

export function isScannable(file) {
  return Boolean(ruleFor(file)) && !BINARY_EXTS.has(path.extname(file).toLowerCase());
}

/** Extract variable names referenced by one source file. */
export function scanSource(text, file) {
  const rule = ruleFor(file);
  if (!rule) return new Set();
  const found = new Set();
  for (const pattern of rule.patterns) {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(text)) !== null) {
      found.add(m[1]);
    }
  }
  return found;
}

/** Recursively collect source files, skipping noise directories. */
export async function walk(dir, { ignoreDirs = [], maxBytes = 2 * 1024 * 1024 } = {}) {
  const skip = new Set([...SKIP_DIRS, ...ignoreDirs]);
  const files = [];
  async function visit(current) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (skip.has(entry.name) || entry.name.startsWith(".")) continue;
        await visit(full);
      } else if (entry.isFile() && isScannable(full)) {
        try {
          if ((await stat(full)).size <= maxBytes) files.push(full);
        } catch {
          /* ignore unreadable files */
        }
      }
    }
  }
  await visit(dir);
  return files;
}

/** Map of variable name -> Set of files that reference it. */
export async function extractKeys(root, options = {}) {
  const files = await walk(root, options);
  const keys = new Map();
  for (const file of files) {
    const text = await readFile(file, "utf8");
    for (const key of scanSource(text, file)) {
      if (!keys.has(key)) keys.set(key, new Set());
      keys.get(key).add(path.relative(root, file));
    }
  }
  return { keys, files };
}
