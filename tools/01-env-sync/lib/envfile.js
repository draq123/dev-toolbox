import { readFile } from "node:fs/promises";

/**
 * Parse a dotenv file into a Map of key -> raw value.
 * Supports `export KEY=value`, quotes, and trailing `# comments`.
 */
export function parseEnv(text) {
  const map = new Map();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/);
    if (!m) continue;
    map.set(m[1], unquote(m[2]));
  }
  return map;
}

export function unquote(value) {
  let v = value.trim();
  const q = v[0];
  if ((q === '"' || q === "'" || q === "`") && v.lastIndexOf(q) === v.length - 1) {
    return v.slice(1, -1);
  }
  const comment = v.search(/\s#/);
  if (comment !== -1) v = v.slice(0, comment);
  return v.trim();
}

export async function readEnvFile(file) {
  try {
    return parseEnv(await readFile(file, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}
