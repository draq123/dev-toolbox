/**
 * A deliberately small HTML parser + CSS selector matcher.
 * It is not a browser: no implied tags, no namespace resolution.
 * Enough for grabbing "the text inside .release-notes" from a page.
 */

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);

function parseAttrs(source) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>=]+)))?/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return attrs;
}

export function parseHtml(html) {
  const root = { tag: "#root", attrs: {}, children: [], parent: null };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const appendText = (text) => {
    if (!text) return;
    top().children.push({ tag: "#text", text, children: [], parent: top() });
  };

  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      appendText(html.slice(i));
      break;
    }
    if (lt > i) appendText(html.slice(i, lt));

    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith("<!", lt) || html.startsWith("<?", lt)) {
      const end = html.indexOf(">", lt);
      i = end === -1 ? html.length : end + 1;
      continue;
    }

    const gt = html.indexOf(">", lt);
    if (gt === -1) {
      appendText(html.slice(lt));
      break;
    }
    const raw = html.slice(lt + 1, gt);
    i = gt + 1;

    if (raw.startsWith("/")) {
      const tag = raw.slice(1).trim().toLowerCase().split(/\s+/)[0];
      for (let k = stack.length - 1; k > 0; k -= 1) {
        if (stack[k].tag === tag) {
          stack.length = k;
          break;
        }
      }
      continue;
    }

    const selfClosing = raw.trimEnd().endsWith("/");
    const body = selfClosing ? raw.trimEnd().slice(0, -1) : raw;
    const name = body.match(/^([a-zA-Z][-a-zA-Z0-9:]*)/);
    if (!name) {
      appendText(`<${raw}>`);
      continue;
    }
    const tag = name[1].toLowerCase();
    const node = { tag, attrs: parseAttrs(body.slice(name[1].length)), children: [], parent: top() };
    top().children.push(node);

    if (!VOID.has(tag) && !selfClosing) {
      stack.push(node);
      if (RAW_TEXT.has(tag)) {
        const close = html.toLowerCase().indexOf(`</${tag}`, i);
        if (close !== -1) {
          const text = html.slice(i, close);
          if (text.trim()) node.children.push({ tag: "#text", text, children: [], parent: node });
          const end = html.indexOf(">", close);
          i = end === -1 ? html.length : end + 1;
          stack.pop();
        }
      }
    }
  }
  return root;
}

const SKIP_TEXT = new Set(["script", "style", "template"]);

export function textOf(node, { skip = SKIP_TEXT } = {}) {
  if (node.tag === "#text") return node.text;
  if (skip.has(node.tag)) return "";
  return node.children.map((child) => textOf(child, { skip })).join(" ");
}

export function normalizeText(text) {
  return text
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t\f\r]+/g, " ").trim())
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function compileCompound(source) {
  const spec = { tag: null, id: null, classes: [], attrs: [] };
  let rest = source;
  const tag = rest.match(/^([a-zA-Z][-\w]*|\*)/);
  if (tag) {
    spec.tag = tag[1] === "*" ? null : tag[1].toLowerCase();
    rest = rest.slice(tag[1].length);
  }
  const re = /([.#])([-\w]+)|\[\s*([-\w:]+)\s*(?:([~^$*|]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]*)))?\s*\]/g;
  let m;
  while ((m = re.exec(rest)) !== null) {
    if (m[1] === ".") spec.classes.push(m[2]);
    else if (m[1] === "#") spec.id = m[2];
    else spec.attrs.push({ name: m[3].toLowerCase(), op: m[4] ?? null, value: m[5] ?? m[6] ?? m[7] ?? "" });
  }
  return spec;
}

export function parseSelector(selector) {
  return selector
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const tokens = part.replace(/\s*>\s*/g, " > ").split(/\s+/).filter(Boolean);
      const steps = [];
      let child = false;
      for (const token of tokens) {
        if (token === ">") {
          child = true;
          continue;
        }
        steps.push({ spec: compileCompound(token), child });
        child = false;
      }
      return steps;
    })
    .filter((steps) => steps.length > 0);
}

export function matchesSpec(node, spec) {
  if (node.tag === "#text" || node.tag === "#root") return false;
  if (spec.tag && node.tag !== spec.tag) return false;
  if (spec.id && node.attrs.id !== spec.id) return false;
  for (const cls of spec.classes) {
    const values = (node.attrs.class ?? "").split(/\s+/);
    if (!values.includes(cls)) return false;
  }
  for (const attr of spec.attrs) {
    const actual = node.attrs[attr.name];
    if (actual === undefined) return false;
    if (!attr.op) continue;
    if (attr.op === "=" && actual !== attr.value) return false;
    if (attr.op === "~=" && !actual.split(/\s+/).includes(attr.value)) return false;
    if (attr.op === "^=" && !actual.startsWith(attr.value)) return false;
    if (attr.op === "$=" && !actual.endsWith(attr.value)) return false;
    if (attr.op === "*=" && !actual.includes(attr.value)) return false;
  }
  return true;
}

function matchChain(node, steps, index) {
  if (!matchesSpec(node, steps[index].spec)) return false;
  if (index === 0) return true;
  if (steps[index].child) {
    return Boolean(node.parent) && matchChain(node.parent, steps, index - 1);
  }
  let parent = node.parent;
  while (parent) {
    if (matchChain(parent, steps, index - 1)) return true;
    parent = parent.parent;
  }
  return false;
}

export function selectAll(root, selector) {
  const chains = typeof selector === "string" ? parseSelector(selector) : selector;
  const found = [];
  const seen = new Set();
  const visit = (node) => {
    if (node !== root && chains.some((chain) => matchChain(node, chain, chain.length - 1))) {
      if (!seen.has(node)) {
        seen.add(node);
        found.push(node);
      }
    }
    for (const child of node.children) visit(child);
  };
  visit(root);
  return found;
}

/** Extract normalized text for a selector, or the whole document. */
export function extractText(html, selector) {
  const root = parseHtml(html);
  if (!selector || selector.trim() === "") return normalizeText(textOf(root));
  const nodes = selectAll(root, selector);
  return normalizeText(nodes.map((node) => textOf(node)).join("\n"));
}
