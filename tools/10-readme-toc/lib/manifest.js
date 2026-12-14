import { readFile } from "node:fs/promises";
import path from "node:path";

function firstMatch(text, regex) {
  return text.match(regex)?.[1]?.trim() ?? null;
}

/** Read package.json / pyproject.toml / Cargo.toml / go.mod next to the README. */
export async function readManifest(dir) {
  const candidates = ["package.json", "pyproject.toml", "Cargo.toml", "go.mod"];
  for (const file of candidates) {
    const full = path.join(dir, file);
    let text;
    try {
      text = await readFile(full, "utf8");
    } catch {
      continue;
    }
    if (file === "package.json") {
      const json = JSON.parse(text);
      const repo = typeof json.repository === "string" ? json.repository : json.repository?.url;
      const cleanRepo = repo ? repo.replace(/^git\+/, "").replace(/\.git$/, "") : null;
      return {
        kind: "node",
        name: json.name,
        version: json.version,
        license: typeof json.license === "string" ? json.license : null,
        language: json.engines?.node ? { label: "node", value: `>=${String(json.engines.node).replace(/^>=?/, "")}` } : null,
        repository: cleanRepo,
        registry: json.name && !json.private
          ? { label: "npm", name: json.name, link: `https://www.npmjs.com/package/${json.name}` }
          : null,
      };
    }
    if (file === "pyproject.toml") {
      const project = text.match(/\[project\]([\s\S]*?)(?:\n\[|$)/)?.[1] ?? text;
      const name = firstMatch(project, /^\s*name\s*=\s*"([^"]+)"/m);
      const requiresPython = firstMatch(project, /requires-python\s*=\s*"([^"]+)"/);
      const license = firstMatch(project, /^\s*license\s*=\s*"([^"]+)"/m)
        ?? firstMatch(project, /^\s*license\s*=\s*\{[^}]*text\s*=\s*"([^"]+)"/m);
      return {
        kind: "python",
        name,
        version: firstMatch(project, /^\s*version\s*=\s*"([^"]+)"/m),
        license,
        language: requiresPython ? { label: "python", value: requiresPython } : null,
        repository: null,
        registry: name ? { label: "pypi", name, link: `https://pypi.org/project/${name}/` } : null,
      };
    }
    if (file === "Cargo.toml") {
      const name = firstMatch(text, /^\s*name\s*=\s*"([^"]+)"/m);
      return {
        kind: "rust",
        name,
        version: firstMatch(text, /^\s*version\s*=\s*"([^"]+)"/m),
        license: firstMatch(text, /^\s*license\s*=\s*"([^"]+)"/m),
        language: firstMatch(text, /^\s*edition\s*=\s*"([^"]+)"/m) ? { label: "rust", value: `edition ${firstMatch(text, /^\s*edition\s*=\s*"([^"]+)"/m)}` } : null,
        repository: null,
        registry: name ? { label: "crates.io", name, link: `https://crates.io/crates/${name}` } : null,
      };
    }
    if (file === "go.mod") {
      return {
        kind: "go",
        name: firstMatch(text, /^module\s+(\S+)/m),
        language: firstMatch(text, /^go\s+(\S+)/m) ? { label: "go", value: firstMatch(text, /^go\s+(\S+)/m) } : null,
      };
    }
  }
  return null;
}
