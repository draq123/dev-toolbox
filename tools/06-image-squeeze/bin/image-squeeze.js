#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readdir, mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { detectEncoders, encode, stripInPlace, sizeOf, formatBytes, IMAGE_EXTS } from "../lib/convert.js";
import { stripMetadata } from "../lib/metadata.js";

const HELP = `image-squeeze - shrink images for the web: WebP, resize, strip EXIF/GPS

Usage:
  image-squeeze <file-or-folder> [more...] [options]

Options:
  --out <dir>         Write results here      (default: next to each input as *.min.*)
  --max-width <px>    Downscale anything wider than this          (default: 1920)
  --quality <1-100>   Encoder quality                                 (default: 82)
  --format <fmt>      webp | jpeg | png | original                    (default: webp)
  --strip-only        Only remove metadata, keep pixels and format
  --recursive         Walk folders recursively
  --no-strip          Keep metadata from the source file
  --force             Overwrite existing output files
  --dry-run           Print what would happen, write nothing
  --json              Machine-readable output
  --no-color          Disable ANSI colors
  -h, --help          Show this help

Encoders (first available): sharp (npm i sharp), cwebp, ImageMagick, ffmpeg.
Metadata stripping for JPEG/PNG works with no encoder at all.
`;

const col = (code) => (text) => (process.env.NO_COLOR || !process.stdout.isTTY ? String(text) : `\u001b[${code}m${text}\u001b[0m`);
const bold = col(1), dim = col(2), green = col(32), red = col(31), yellow = col(33), cyan = col(36);

async function collect(inputs, recursive) {
  const files = [];
  for (const input of inputs) {
    const resolved = path.resolve(input);
    let info;
    try {
      info = await stat(resolved);
    } catch {
      console.error(red(`Skipping missing path: ${input}`));
      continue;
    }
    if (info.isFile()) {
      if (IMAGE_EXTS.has(path.extname(resolved).toLowerCase())) files.push(resolved);
      continue;
    }
    const entries = await readdir(resolved, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(resolved, entry.name);
      if (entry.isDirectory() && recursive) files.push(...await collect([full], true));
      else if (entry.isFile() && IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())) files.push(full);
    }
  }
  return files;
}

function targetPath(file, { out, format }) {
  const ext = path.extname(file);
  const stem = path.basename(file, ext);
  const nextExt = format === "original" ? ext : `.${format === "jpeg" ? "jpg" : format}`;
  if (out) return path.join(out, `${stem}${nextExt}`);
  return path.join(path.dirname(file), `${stem}.min${nextExt}`);
}

export async function run(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      out: { type: "string" },
      "max-width": { type: "string", default: "1920" },
      quality: { type: "string", default: "82" },
      format: { type: "string", default: "webp" },
      "strip-only": { type: "boolean", default: false },
      recursive: { type: "boolean", default: false },
      "no-strip": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      "no-color": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values["no-color"]) process.env.NO_COLOR = "1";
  if (values.help) {
    console.log(HELP.trimEnd());
    return 0;
  }
  if (positionals.length === 0) {
    console.error(red("No inputs. Try --help."));
    return 1;
  }

  const format = values["strip-only"] ? "original" : values.format.toLowerCase();
  if (!["webp", "jpeg", "png", "original"].includes(format)) {
    console.error(red(`Unknown --format ${values.format}`));
    return 1;
  }

  const outDir = values.out ? path.resolve(values.out) : null;
  const maxWidth = Math.max(0, Number(values["max-width"]) || 0);
  const quality = Math.min(100, Math.max(1, Number(values.quality) || 82));
  const files = await collect(positionals, values.recursive);
  if (files.length === 0) {
    console.error(red("No supported images found."));
    return 1;
  }

  let encoders = await detectEncoders();
  if (!values["strip-only"] && format !== "original" && encoders.length === 0) {
    console.error(red("No image encoder available."));
    console.error(dim("Install one of: `npm i sharp` (in this folder), `cwebp` (libwebp), ImageMagick, or ffmpeg."));
    console.error(dim("Metadata-only pass: rerun with --strip-only --format original"));
    return 1;
  }
  const encoder = encoders[0];

  if (!values.json) {
    console.log(`${bold("image-squeeze")} ${files.length} image${files.length === 1 ? "" : "s"} -> ${format}${encoder ? dim(` (encoder: ${encoder.name})`) : dim(" (metadata only)")}`);
    if (outDir) console.log(dim(`output: ${outDir}`));
    console.log("");
  }

  const results = [];
  for (const file of files) {
    let dest = targetPath(file, { out: outDir, format });
    if (dest === file) dest = path.join(path.dirname(file), `${path.basename(file, path.extname(file))}.min${path.extname(file)}`);
    if (existsSync(dest) && !values.force) {
      results.push({ input: file, output: dest, status: "exists" });
      if (!values.json) console.log(`${yellow("=")} ${path.basename(file)} ${dim("output exists (use --force)")}`);
      continue;
    }

    const before = await sizeOf(file);
    if (values["dry-run"]) {
      results.push({ input: file, output: dest, status: "dry-run", before });
      if (!values.json) console.log(`${cyan("→")} ${path.basename(file)} → ${path.relative(process.cwd(), dest)}`);
      continue;
    }

    try {
      await mkdir(path.dirname(dest), { recursive: true });

      if (values["strip-only"] && format === "original") {
        const buffer = await readFile(file);
        const { buffer: clean, removed } = stripMetadata(buffer);
        await writeFile(dest, clean);
        if (!values.json) console.log(`${green("✔")} ${path.basename(file)} ${dim(removed.length ? `stripped ${removed.length} block(s)` : "nothing to strip")}`);
      } else {
        await encode(file, dest, { maxWidth, quality, format, encoder });
        if (!values["no-strip"]) await stripInPlace(dest);
        if (!values.json) console.log(`${green("✔")} ${path.basename(file)} → ${cyan(path.basename(dest))}`);
      }

      const after = await sizeOf(dest);
      const saved = before > 0 ? Math.round((1 - after / before) * 100) : 0;
      results.push({ input: file, output: dest, before, after, saved, status: "ok" });
      if (!values.json) console.log(dim(`   ${formatBytes(before)} → ${formatBytes(after)} (${saved > 0 ? "-" + saved : "+" + Math.abs(saved)}%)`));
    } catch (err) {
      results.push({ input: file, status: "error", error: err.message });
      if (!values.json) console.log(`${red("✖")} ${path.basename(file)} ${dim(err.message)}`);
    }
  }

  if (values.json) {
    console.log(JSON.stringify({ encoder: encoder?.name ?? null, format, results }, null, 2));
    return results.some((result) => result.status === "error") ? 1 : 0;
  }

  const ok = results.filter((result) => result.status === "ok");
  const beforeTotal = ok.reduce((sum, result) => sum + result.before, 0);
  const afterTotal = ok.reduce((sum, result) => sum + result.after, 0);
  const errors = results.filter((result) => result.status === "error");
  if (ok.length) {
    const savedPct = beforeTotal ? Math.round((1 - afterTotal / beforeTotal) * 100) : 0;
    console.log(`\n${green(`${ok.length} optimized`)} ${dim(`· ${formatBytes(beforeTotal)} → ${formatBytes(afterTotal)} (-${savedPct}%)`)}`);
  }
  if (errors.length) console.log(red(`${errors.length} failed`));
  return errors.length ? 1 : 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  run().then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(red(err.stack ?? String(err)));
    process.exitCode = 1;
  });
}
