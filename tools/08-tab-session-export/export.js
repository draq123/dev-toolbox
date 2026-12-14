/* Formatting helpers shared by the popup and the unit tests. */
(function () {
  function domainOf(url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, "");
      return host || "other";
    } catch {
      return "other";
    }
  }

  function escapeTitle(title) {
    return String(title || "Untitled").replace(/[[\]]/g, "\\$&").trim();
  }

  function escapeUrl(url) {
    return /[\s()<>]/.test(url) ? `<${url}>` : url;
  }

  function timestamp(date = new Date()) {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }

  function usable(tab) {
    return Boolean(tab.url) && !/^(chrome|edge|about|brave|moz-extension|chrome-extension|devtools):/i.test(tab.url);
  }

  function buildMarkdown(windows, { groupDomains = true, exportedAt = new Date() } = {}) {
    const lines = [`# Tab session — ${timestamp(exportedAt)}`, ""];
    let count = 0;

    windows.forEach((win, index) => {
      const tabs = win.tabs.filter(usable);
      if (tabs.length === 0) return;
      count += tabs.length;

      if (windows.length > 1) {
        lines.push(`## Window ${index + 1} — ${tabs.length} tab${tabs.length === 1 ? "" : "s"}`, "");
      }

      if (groupDomains) {
        const groups = new Map();
        for (const tab of tabs) {
          const domain = domainOf(tab.url);
          if (!groups.has(domain)) groups.set(domain, []);
          groups.get(domain).push(tab);
        }
        for (const [domain, items] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
          lines.push(`### ${domain}`, "");
          for (const tab of items) lines.push(`- [${escapeTitle(tab.title)}](${escapeUrl(tab.url)})`);
          lines.push("");
        }
      } else {
        for (const tab of tabs) lines.push(`- [${escapeTitle(tab.title)}](${escapeUrl(tab.url)})`);
        lines.push("");
      }
    });

    lines.push(`_${count} tab${count === 1 ? "" : "s"} exported ${timestamp(exportedAt)}._`);
    return { markdown: lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n", count };
  }

  function buildJson(windows, { exportedAt = new Date() } = {}) {
    const payload = {
      exportedAt: exportedAt.toISOString(),
      windows: windows.map((win, index) => ({
        window: index + 1,
        tabs: win.tabs.filter(usable).map((tab) => ({
          title: tab.title,
          url: tab.url,
          pinned: Boolean(tab.pinned),
          active: Boolean(tab.active),
        })),
      })).filter((win) => win.tabs.length > 0),
    };
    payload.totalTabs = payload.windows.reduce((sum, win) => sum + win.tabs.length, 0);
    return { json: JSON.stringify(payload, null, 2) + "\n", count: payload.totalTabs };
  }

  globalThis.TabExport = { domainOf, escapeTitle, escapeUrl, timestamp, buildMarkdown, buildJson, usable };
})();
