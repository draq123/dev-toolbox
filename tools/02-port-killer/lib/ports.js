import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

function parseNetstat(text, processNames = new Map()) {
  const rows = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*TCP\s+\S*:(\d+)\s+\S+\s+LISTENING\s+(\d+)/i);
    if (!m) continue;
    const port = Number(m[1]);
    const pid = Number(m[2]);
    if (!port || !pid) continue;
    rows.set(port, {
      port,
      pid,
      process: processNames.get(pid) ?? "?",
      address: line.trim().split(/\s+/)[1]?.replace(/:\d+$/, "") ?? "*",
    });
  }
  return [...rows.values()];
}

function parseLsof(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || /^(COMMAND|PID)\s/.test(line)) continue;
    const parts = line.trim().split(/\s+/);
    const tcp = parts.indexOf("TCP");
    if (tcp === -1) continue;
    const name = parts.slice(tcp + 1).join(" ");
    const portMatch = name.match(/:(\d+)(?:\s|$)/);
    if (!portMatch) continue;
    rows.push({
      port: Number(portMatch[1]),
      pid: Number(parts[1]),
      process: parts[0],
      address: name.replace(/:\d+.*$/, "") || "*",
    });
  }
  return rows;
}

function parseSs(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes("LISTEN")) continue;
    const parts = line.trim().split(/\s+/);
    const local = parts[3] ?? "";
    const portMatch = local.match(/:(\d+)$/);
    const procMatch = line.match(/\(\("([^"]+)",pid=(\d+)/);
    if (!portMatch) continue;
    rows.push({
      port: Number(portMatch[1]),
      pid: procMatch ? Number(procMatch[2]) : 0,
      process: procMatch ? procMatch[1] : "?",
      address: local.replace(/:\d+$/, "") || "*",
    });
  }
  return rows;
}

async function windowsProcessNames() {
  const names = new Map();
  try {
    const { stdout } = await exec("tasklist", ["/FO", "CSV", "/NH"], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    for (const line of stdout.split(/\r?\n/)) {
      const m = line.match(/^"([^"]+)","(\d+)"/);
      if (m) names.set(Number(m[2]), m[1]);
    }
  } catch {
    /* tasklist unavailable: leave names blank */
  }
  return names;
}

async function listWindows() {
  const [{ stdout }, names] = await Promise.all([
    exec("netstat", ["-ano"], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }),
    windowsProcessNames(),
  ]);
  return parseNetstat(stdout, names);
}

async function listUnix() {
  try {
    const { stdout } = await exec("lsof", ["-nP", "-iTCP", "-sTCP:LISTEN"], { maxBuffer: 8 * 1024 * 1024 });
    const rows = parseLsof(stdout);
    if (rows.length) return rows;
  } catch {
    /* lsof missing or returned nothing */
  }
  try {
    const { stdout } = await exec("ss", ["-ltnp"], { maxBuffer: 8 * 1024 * 1024 });
    return parseSs(stdout);
  } catch {
    return [];
  }
}

/** All listening TCP sockets on this machine, sorted by port. */
export async function listListening() {
  const rows = process.platform === "win32" ? await listWindows() : await listUnix();
  const unique = new Map();
  for (const row of rows) {
    if (!unique.has(row.port) || (unique.get(row.port).pid === 0 && row.pid)) unique.set(row.port, row);
  }
  return [...unique.values()].sort((a, b) => a.port - b.port);
}

/** Send a signal to a PID. `force` uses SIGKILL / taskkill /F. */
export async function killProcess(pid, { force = false } = {}) {
  if (!pid) throw new Error("Cannot kill PID 0 (unknown owner)");
  if (process.platform === "win32") {
    const args = ["/PID", String(pid), "/T"];
    if (force) args.push("/F");
    try {
      await exec("taskkill", args, { windowsHide: true });
    } catch (err) {
      // Windows refuses a graceful taskkill for many console apps: escalate once.
      if (force) throw err;
      await exec("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
    }
  } else {
    process.kill(pid, force ? "SIGKILL" : "SIGTERM");
  }
}

/** Wait until the port is no longer listening (or timeout). */
export async function waitForPortToClose(port, timeoutMs = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const rows = await listListening();
    if (!rows.some((row) => row.port === port)) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

export { parseNetstat, parseLsof, parseSs };
