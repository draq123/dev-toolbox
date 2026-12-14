import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createRequire } from "node:module";
import { stat } from "node:fs/promises";
import path from "node:path";
import { stripMetadata, sniffType } from "./metadata.js";

const exec = promisify(execFile);

export const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".tif", ".tiff", ".bmp", ".gif"]);

async function hasBinary(bin) {
  try {
    await exec(process.platform === "win32" ? "where" : "which", [bin], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

let cachedEncoders = null;

/** Which encoders exist here? sharp first, then common CLI tools. */
export async function detectEncoders() {
  if (cachedEncoders) return cachedEncoders;
  const found = [];
  try {
    createRequire(import.meta.url)("sharp");
    found.push({ name: "sharp", kind: "sharp" });
  } catch {
    /* optional dependency, not installed */
  }
  for (const bin of ["cwebp", "magick", "ffmpeg"]) {
    if (await hasBinary(bin)) found.push({ name: bin, kind: bin });
  }
  cachedEncoders = found;
  return found;
}

function sharpFactory() {
  return createRequire(import.meta.url)("sharp");
}

/**
 * Re-encode one image. Returns the path written.
 * `format` is webp | jpeg | png | original.
 */
export async function encode(input, output, { maxWidth = 1920, quality = 82, format = "webp", encoder } = {}) {
  const kind = encoder?.kind ?? "sharp";

  if (kind === "sharp") {
    const sharp = sharpFactory();
    let pipeline = sharp(input, { failOn: "none" }).rotate().resize({ width: maxWidth, withoutEnlargement: true });
    if (format === "webp") pipeline = pipeline.webp({ quality, effort: 5 });
    else if (format === "jpeg") pipeline = pipeline.jpeg({ quality, mozjpeg: true });
    else if (format === "png") pipeline = pipeline.png({ compressionLevel: 9 });
    else pipeline = pipeline.toFormat(path.extname(output).slice(1) === "jpg" ? "jpeg" : path.extname(output).slice(1) || "jpeg", { quality });
    await pipeline.toFile(output);
    return output;
  }

  if (kind === "cwebp") {
    const args = ["-quiet", "-q", String(quality)];
    if (maxWidth) args.push("-resize", String(maxWidth), "0");
    args.push(input, "-o", output);
    await exec("cwebp", args, { timeout: 120_000 });
    return output;
  }

  if (kind === "magick") {
    const args = [input, "-auto-orient", "-strip"];
    if (maxWidth) args.push("-resize", `${maxWidth}x>`);
    if (format === "webp" || format === "jpeg") args.push("-quality", String(quality));
    args.push(output);
    await exec("magick", args, { timeout: 120_000 });
    return output;
  }

  if (kind === "ffmpeg") {
    const args = ["-y", "-loglevel", "error", "-i", input];
    if (maxWidth) args.push("-vf", `scale='min(${maxWidth},iw)':-1`);
    if (format === "webp") args.push("-quality", String(quality));
    else if (format === "jpeg") args.push("-q:v", String(Math.max(2, Math.round((100 - quality) / 4))));
    args.push(output);
    await exec("ffmpeg", args, { timeout: 120_000 });
    return output;
  }

  throw new Error(`Unknown encoder ${kind}`);
}

/**
 * Strip metadata from an already-encoded file, in place.
 * WebP/AVIF output from encoders is already clean; this is for jpg/png.
 */
export async function stripInPlace(file) {
  const { readFile, writeFile } = await import("node:fs/promises");
  const buffer = await readFile(file);
  if (!sniffType(buffer)) return { stripped: false, removed: [] };
  const { buffer: clean, removed } = stripMetadata(buffer);
  if (removed.length === 0) return { stripped: false, removed: [] };
  await writeFile(file, clean);
  return { stripped: true, removed };
}

/** Stats for the before/after table. */
export async function sizeOf(file) {
  try {
    return (await stat(file)).size;
  } catch {
    return 0;
  }
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
