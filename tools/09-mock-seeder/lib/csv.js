/** Minimal CSV reader/writer (RFC 4180-ish: quotes, escaped quotes, CRLF). */

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char === "\r") {
      // handled by \n
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((line) => line.length > 1 || (line.length === 1 && line[0] !== ""));
}

function cell(value) {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows, columns) {
  const header = columns ?? Object.keys(rows[0] ?? {});
  const lines = [header.map(cell).join(",")];
  for (const row of rows) lines.push(header.map((key) => cell(row[key])).join(","));
  return lines.join("\n") + "\n";
}

/** Infer a field schema from a CSV header plus an optional sample row. */
export function csvSample(text) {
  const rows = parseCsv(text);
  if (rows.length === 0) return { header: [], sample: {} };
  const header = rows[0].map((name) => name.trim());
  const values = rows[1] ?? [];
  const sample = {};
  header.forEach((name, index) => {
    const raw = values[index] ?? "";
    if (raw === "") sample[name] = "";
    else if (/^-?\d+(\.\d+)?$/.test(raw)) sample[name] = Number(raw);
    else if (/^(true|false)$/i.test(raw)) sample[name] = /^true$/i.test(raw);
    else sample[name] = raw;
  });
  return { header, sample };
}
