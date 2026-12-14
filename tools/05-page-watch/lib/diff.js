const MAX_LINES = 1200;

/** Line-based LCS diff. Returns [{type: ' '|'-'|'+', line}]. */
export function lineDiff(oldText, newText, { context = 3 } = {}) {
  const a = oldText.split("\n");
  const b = newText.split("\n");

  if (a.length > MAX_LINES || b.length > MAX_LINES) {
    return summarizeDiff(a, b);
  }

  const n = a.length;
  const m = b.length;
  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: " ", line: a[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      ops.push({ type: "-", line: a[i] });
      i += 1;
    } else {
      ops.push({ type: "+", line: b[j] });
      j += 1;
    }
  }
  while (i < n) ops.push({ type: "-", line: a[i++] });
  while (j < m) ops.push({ type: "+", line: b[j++] });

  return trimContext(ops, context);
}

function summarizeDiff(a, b) {
  const ops = [];
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if (a[i] === b[i]) ops.push({ type: " ", line: a[i] ?? "" });
    else {
      if (a[i] !== undefined) ops.push({ type: "-", line: a[i] });
      if (b[i] !== undefined) ops.push({ type: "+", line: b[i] });
    }
  }
  return ops.filter((op) => op.type !== " ").slice(0, 40);
}

function trimContext(ops, context) {
  if (context <= 0) return ops.filter((op) => op.type !== " ");
  const keep = new Array(ops.length).fill(false);
  ops.forEach((op, index) => {
    if (op.type === " ") return;
    for (let k = Math.max(0, index - context); k <= Math.min(ops.length - 1, index + context); k += 1) keep[k] = true;
  });
  const result = [];
  let hidden = 0;
  ops.forEach((op, index) => {
    if (keep[index]) {
      if (hidden) {
        result.push({ type: "…", line: `(${hidden} unchanged line${hidden === 1 ? "" : "s"})` });
        hidden = 0;
      }
      result.push(op);
    } else {
      hidden += 1;
    }
  });
  return result;
}

export function formatDiff(ops) {
  return ops
    .map((op) => (op.type === "…" ? `  ${op.line}` : `${op.type} ${op.line}`))
    .join("\n");
}
