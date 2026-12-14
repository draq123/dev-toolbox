const api = chrome;
const $ = (selector) => document.querySelector(selector);

const els = {
  stats: $("#stats"),
  preview: $("#preview"),
  status: $("#status"),
  allWindows: $("#allWindows"),
  groupDomains: $("#groupDomains"),
  skipPinned: $("#skipPinned"),
  refresh: $("#refresh"),
  copy: $("#copy"),
  downloadMd: $("#downloadMd"),
  downloadJson: $("#downloadJson"),
};

let windows = [];
let currentMarkdown = "";
let currentJson = "";

function setStatus(message, isError = false) {
  els.status.textContent = message;
  els.status.classList.toggle("error", isError);
}

async function collectWide() {
  const query = els.allWindows.checked ? {} : { currentWindow: true };
  const tabs = await api.tabs.query(query);
  const byWindow = new Map();
  for (const tab of tabs) {
    if (els.skipPinned.checked && tab.pinned) continue;
    if (!window.TabExport.usable(tab)) continue;
    if (!byWindow.has(tab.windowId)) byWindow.set(tab.windowId, []);
    byWindow.get(tab.windowId).push(tab);
  }
  windows = [...byWindow.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([id, list]) => ({ id, tabs: list.sort((a, b) => a.index - b.index) }));
}

function render() {
  const options = { groupDomains: els.groupDomains.checked };
  const md = window.TabExport.buildMarkdown(windows, options);
  const json = window.TabExport.buildJson(windows);
  currentMarkdown = md.markdown;
  currentJson = json.json;

  const total = md.count;
  const domainCount = new Set(windows.flatMap((win) => win.tabs.map((tab) => window.TabExport.domainOf(tab.url)))).size;
  els.stats.textContent = total
    ? `${total} tab${total === 1 ? "" : "s"} · ${windows.length} window${windows.length === 1 ? "" : "s"} · ${domainCount} site${domainCount === 1 ? "" : "s"}`
    : "No exportable tabs here.";

  els.preview.textContent = md.markdown.length > 4000
    ? md.markdown.slice(0, 4000) + "\n…"
    : md.markdown;

  els.copy.disabled = total === 0;
  els.downloadMd.disabled = total === 0;
  els.downloadJson.disabled = total === 0;
}

async function refresh() {
  try {
    await collectWide();
    render();
    setStatus("");
  } catch (err) {
    setStatus("Could not read tabs: " + err.message, true);
  }
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stamp() {
  return new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
}

els.copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(currentMarkdown);
    setStatus(`Copied ${window.TabExport.buildMarkdown(windows).count} tabs as Markdown.`);
  } catch {
    const area = document.createElement("textarea");
    area.value = currentMarkdown;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    setStatus("Copied to clipboard.");
  }
});

els.downloadMd.addEventListener("click", () => {
  download(`tabs-${stamp()}.md`, currentMarkdown, "text/markdown");
  setStatus("Markdown file downloaded.");
});

els.downloadJson.addEventListener("click", () => {
  download(`tabs-${stamp()}.json`, currentJson, "application/json");
  setStatus("JSON snapshot downloaded.");
});

els.refresh.addEventListener("click", refresh);
for (const input of [els.allWindows, els.groupDomains, els.skipPinned]) {
  input.addEventListener("change", refresh);
}

refresh();
