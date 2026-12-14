import { readdir, stat, rename, mkdir, appendFile, readFile, unlink, rmdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_RULES = {
  Images: [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".bmp", ".heic", ".tiff", ".avif", ".psd"],
  Documents: [".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".md", ".rtf", ".csv", ".epub", ".odt", ".pages"],
  Archives: [".zip", ".rar", ".7z", ".tar", ".gz", ".bz2", ".xz", ".tgz", ".iso"],
  Installers: [".exe", ".msi", ".dmg", ".pkg", ".deb", ".rpm", ".appimage", ".apk", ".msix"],
  Audio: [".mp3", ".wav", ".flac", ".aac", ".ogg", ".m4a", ".wma", ".opus"],
  Video: [".mp4", ".mkv", ".mov", ".avi", ".webm", ".wmv", ".flv", ".m4v"],
  Code: [".js", ".mjs", ".ts", ".tsx", ".py", ".go", ".rs", ".java", ".c", ".cpp", ".h", ".json", ".yml", ".yaml", ".html", ".css", ".sh", ".ps1", ".sql"],
};

export const CATEGORY_NAMES = Object.keys(DEFAULT_RULES);

export function categoryFor(file, rules = DEFAULT_RULES) {
  const ext = path.extname(file).toLowerCase();
  for (const [category, exts] of Object.entries(rules)) {
    if (exts.map((e) => e.toLowerCase()).includes(ext)) return category;
  }
  return "Other";
}

export function defaultJournal() {
  return path.join(os.homedir(), ".downloads-organizer", "journal.jsonl");
}

export async function loadRules(configPath) {
  if (!configPath) return DEFAULT_RULES;
  const raw = JSON.parse(await readFile(configPath, "utf8"));
  return raw.categories ?? raw;
}

/** Build a list of moves without touching the filesystem. */
export async function planMoves(dir, { rules = DEFAULT_RULES, ageDays = 0, includeHidden = false } = {}) {
  const entries = await readdir(dir, { withFileTypes: true });
  const cutoff = ageDays > 0 ? Date.now() - ageDays * 86_400_000 : Infinity;
  const moves = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!includeHidden && entry.name.startsWith(".")) continue;
    const from = path.join(dir, entry.name);
    const info = await stat(from).catch(() => null);
    if (!info) continue;
    if (info.mtimeMs > cutoff) continue;
    const category = categoryFor(entry.name, rules);
    const destDir = path.join(dir, category);
    moves.push({ category, from, to: await uniquePath(destDir, entry.name), size: info.size });
  }
  return moves.sort((a, b) => a.to.localeCompare(b.to));
}

async function uniquePath(dir, name) {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let candidate = path.join(dir, name);
  let n = 1;
  while (existsSync(candidate)) {
    candidate = path.join(dir, `${stem} (${n})${ext}`);
    n += 1;
  }
  return candidate;
}

/** Execute moves and record them for --undo. */
export async function applyMoves(moves, { journal = defaultJournal() } = {}) {
  const done = [];
  for (const move of moves) {
    try {
      await mkdir(path.dirname(move.to), { recursive: true });
      await rename(move.from, move.to);
      done.push(move);
      await mkdir(path.dirname(journal), { recursive: true });
      await appendFile(journal, JSON.stringify({ from: move.from, to: move.to, at: new Date().toISOString() }) + "\n", "utf8");
    } catch (err) {
      if (["EBUSY", "EPERM", "EACCES"].includes(err.code)) {
        // Another process still has the file open: leave it for the next run.
        continue;
      }
      throw err;
    }
  }
  return done;
}

/** Move files back using the journal, newest first. */
export async function undo({ journal = defaultJournal() } = {}) {
  let raw;
  try {
    raw = await readFile(journal, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return { restored: [], missing: 0 };
    throw err;
  }
  const entries = raw.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line)).reverse();
  const restored = [];
  let missing = 0;
  for (const entry of entries) {
    if (!existsSync(entry.to)) {
      missing += 1;
      continue;
    }
    if (existsSync(entry.from)) {
      // Do not clobber a new file with the same name.
      entry.from = await uniquePath(path.dirname(entry.from), path.basename(entry.from));
    }
    await mkdir(path.dirname(entry.from), { recursive: true });
    await rename(entry.to, entry.from);
    // Remove the now-empty category folder so the original layout is restored.
    await rmdir(path.dirname(entry.to)).catch(() => {});
    restored.push(entry);
  }
  await unlink(journal).catch(() => {});
  return { restored, missing };
}
