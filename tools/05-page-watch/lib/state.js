import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function defaultStateFile() {
  return path.join(os.homedir(), ".page-watch", "state.json");
}

export function stateKey(url, selector) {
  return `${url}${selector ? ` :: ${selector}` : ""}`;
}

export async function loadState(file = defaultStateFile()) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT" || err instanceof SyntaxError) return {};
    throw err;
  }
}

export async function saveState(state, file = defaultStateFile()) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(state, null, 2) + "\n", "utf8");
}

export function webhookKind(url) {
  if (/discord(app)?\.com\/api\/webhooks/.test(url)) return "discord";
  if (/hooks\.slack\.com/.test(url)) return "slack";
  if (/api\.telegram\.org/.test(url)) return "telegram";
  return "generic";
}

export async function sendWebhook(webhook, message, { chatId, payload } = {}) {
  const kind = webhookKind(webhook);
  let body;
  if (kind === "discord") {
    body = { username: "page-watch", content: message.slice(0, 1900) };
  } else if (kind === "slack") {
    body = { text: message.slice(0, 3000) };
  } else if (kind === "telegram") {
    if (!chatId) throw new Error("Telegram webhooks need --chat <chat_id>");
    body = { chat_id: chatId, text: message.slice(0, 4000), disable_web_page_preview: true };
  } else {
    body = payload ?? { text: message };
  }
  const res = await fetch(webhook, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "page-watch/1.0" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  return { ok: res.ok, status: res.status, kind };
}
