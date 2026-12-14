#!/usr/bin/env node
// Build the README demo GIF from a directory of PNG frames.
//
// Zero dependencies: the PNGs are decoded with node:zlib, quantised to a
// 256-colour palette with median cut, and written as an animated GIF with a
// small LZW encoder.
//
//   node scripts/make-demo-gif.mjs --frames <dir> --out docs/demo/demo.gif
//
// See docs/demo/README.md for how the frames are captured.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';

const HELP = `Usage: node scripts/make-demo-gif.mjs --frames <dir> --out <file.gif> [options]

Options:
  --frames <dir>   Directory of numbered PNG frames (required)
  --out <file>     Output GIF path (default: docs/demo/demo.gif)
  --fps <n>        Frames per second (default: 10)
  --width <px>     Downscale frames to this width (default: keep as-is)
  --help, -h       Show this help

Frames are ordered by the number in their filename, so name them 0001.png,
0002.png, ...`.trimEnd();

function parseArgs(argv) {
  const args = { out: 'docs/demo/demo.gif', fps: 10, width: 0 };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--help' || flag === '-h') args.help = true;
    else if (flag === '--frames') args.frames = argv[++i];
    else if (flag === '--out') args.out = argv[++i];
    else if (flag === '--fps') args.fps = Number(argv[++i]);
    else if (flag === '--width') args.width = Number(argv[++i]);
    else throw new Error(`Unknown option: ${flag}`);
  }
  if (!args.help && !args.frames) throw new Error('--frames is required');
  if (!Number.isFinite(args.fps) || args.fps <= 0) throw new Error('--fps must be a positive number');
  return args;
}

// ---------- PNG ----------

export function decodePng(buffer) {
  if (buffer.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += length + 12;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8) throw new Error(`unsupported PNG bit depth: ${bitDepth}`);
  if (colorType !== 2 && colorType !== 6) throw new Error(`unsupported PNG colour type: ${colorType}`);
  if (interlace !== 0) throw new Error('interlaced PNGs are not supported');

  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(width * height * 4);
  let previous = Buffer.alloc(stride);

  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = Buffer.from(line);

    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? row[x - channels] : 0;
      const up = previous[x];
      const upLeft = x >= channels ? previous[x - channels] : 0;
      switch (filter) {
        case 0:
          break;
        case 1:
          row[x] = (row[x] + left) & 0xff;
          break;
        case 2:
          row[x] = (row[x] + up) & 0xff;
          break;
        case 3:
          row[x] = (row[x] + ((left + up) >> 1)) & 0xff;
          break;
        case 4: {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          const paeth = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
          row[x] = (row[x] + paeth) & 0xff;
          break;
        }
        default:
          throw new Error(`unsupported PNG filter ${filter}`);
      }
    }

    for (let x = 0; x < width; x += 1) {
      const src = x * channels;
      const dst = (y * width + x) * 4;
      out[dst] = row[src];
      out[dst + 1] = row[src + 1];
      out[dst + 2] = row[src + 2];
      out[dst + 3] = channels === 4 ? row[src + 3] : 255;
    }
    previous = row;
  }

  return { width, height, data: out };
}

// Box-filter downscale, used when the captured frames are larger than target.
export function resize(image, targetWidth) {
  if (!targetWidth || targetWidth >= image.width) return image;
  const ratio = image.width / targetWidth;
  const width = Math.round(image.width / ratio);
  const height = Math.round(image.height / ratio);
  const data = Buffer.alloc(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    const y0 = Math.floor(y * ratio);
    const y1 = Math.min(image.height, Math.max(y0 + 1, Math.floor((y + 1) * ratio)));
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.floor(x * ratio);
      const x1 = Math.min(image.width, Math.max(x0 + 1, Math.floor((x + 1) * ratio)));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let sy = y0; sy < y1; sy += 1) {
        for (let sx = x0; sx < x1; sx += 1) {
          const i = (sy * image.width + sx) * 4;
          r += image.data[i];
          g += image.data[i + 1];
          b += image.data[i + 2];
          n += 1;
        }
      }
      const dst = (y * width + x) * 4;
      data[dst] = Math.round(r / n);
      data[dst + 1] = Math.round(g / n);
      data[dst + 2] = Math.round(b / n);
      data[dst + 3] = 255;
    }
  }

  return { width, height, data };
}

// ---------- palette ----------

function medianCut(samples, count) {
  let boxes = [samples];
  while (boxes.length < count) {
    let best = -1;
    let bestRange = 0;
    let bestChannel = 0;
    boxes.forEach((box, index) => {
      if (box.length < 2) return;
      for (let channel = 0; channel < 3; channel += 1) {
        let min = 255;
        let max = 0;
        for (const pixel of box) {
          const value = pixel[channel];
          if (value < min) min = value;
          if (value > max) max = value;
        }
        const range = max - min;
        if (range > bestRange) {
          bestRange = range;
          best = index;
          bestChannel = channel;
        }
      }
    });
    if (best === -1 || bestRange === 0) break;

    const box = boxes[best].slice().sort((a, b) => a[bestChannel] - b[bestChannel]);
    const middle = box.length >> 1;
    boxes.splice(best, 1, box.slice(0, middle), box.slice(middle));
  }

  return boxes.map((box) => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const pixel of box) {
      r += pixel[0];
      g += pixel[1];
      b += pixel[2];
    }
    return [Math.round(r / box.length), Math.round(g / box.length), Math.round(b / box.length)];
  });
}

function nearest(palette, r, g, b, cache) {
  const key = (r << 16) | (g << 8) | b;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < palette.length; i += 1) {
    const dr = palette[i][0] - r;
    const dg = palette[i][1] - g;
    const db = palette[i][2] - b;
    // Weighted to approximate perceived distance; green matters most.
    const distance = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }
  cache.set(key, best);
  return best;
}

export function buildPalette(frames, maxColors = 256) {
  const samples = [];
  // Sample a fixed grid so cost does not depend on frame count or size.
  for (const frame of frames) {
    const step = Math.max(1, Math.floor((frame.width * frame.height) / 4000));
    for (let i = 0, pixel = 0; i < frame.data.length; i += 4, pixel += 1) {
      if (pixel % step !== 0) continue;
      samples.push([frame.data[i], frame.data[i + 1], frame.data[i + 2]]);
    }
  }
  const palette = medianCut(samples, maxColors);
  while (palette.length < 2) palette.push([0, 0, 0]);
  return palette;
}

// ---------- GIF ----------

function lzwEncode(indices, minCodeSize = 8) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let table = new Map();
  const bytes = [];
  let current = 0;
  let bits = 0;

  const emit = (code) => {
    current |= code << bits;
    bits += codeSize;
    while (bits >= 8) {
      bytes.push(current & 0xff);
      current >>= 8;
      bits -= 8;
    }
  };

  emit(clearCode);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i += 1) {
    const next = indices[i];
    const key = (prefix << 8) | next;
    const known = table.get(key);
    if (known !== undefined) {
      prefix = known;
      continue;
    }
    emit(prefix);
    if (nextCode === 4096) {
      emit(clearCode);
      table = new Map();
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
    } else {
      if (nextCode >= 1 << codeSize) codeSize += 1; // eslint-disable-line no-mixed-operators
      table.set(key, nextCode);
      nextCode += 1;
    }
    prefix = next;
  }

  emit(prefix);
  emit(eoiCode);
  if (bits > 0) bytes.push(current & 0xff);
  return bytes;
}

function blockify(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i += 255) {
    const block = bytes.slice(i, i + 255);
    out.push(block.length, ...block);
  }
  out.push(0);
  return out;
}

export function encodeGif(frames, palette, delayCentiseconds) {
  const width = frames[0].width;
  const height = frames[0].height;
  const out = [];

  const u16 = (value) => {
    out.push(value & 0xff, (value >> 8) & 0xff);
  };

  // Header + logical screen descriptor.
  for (const char of 'GIF89a') out.push(char.charCodeAt(0));
  u16(width);
  u16(height);
  out.push(0xf7, 0x00, 0x00); // global table, 256 entries, 8-bit resolution

  for (let i = 0; i < 256; i += 1) {
    const colour = palette[i] ?? [0, 0, 0];
    out.push(colour[0], colour[1], colour[2]);
  }

  // NETSCAPE2.0 application extension: loop forever.
  out.push(0x21, 0xff, 0x0b);
  for (const char of 'NETSCAPE2.0') out.push(char.charCodeAt(0));
  out.push(0x03, 0x01, 0x00, 0x00, 0x00);

  const cache = new Map();
  const indexedFrames = frames.map((frame) => {
    const indices = new Uint8Array(frame.width * frame.height);
    for (let i = 0, p = 0; i < frame.data.length; i += 4, p += 1) {
      indices[p] = nearest(palette, frame.data[i], frame.data[i + 1], frame.data[i + 2], cache);
    }
    return indices;
  });

  frames.forEach((frame, index) => {
    // Graphic control extension: disposal "do not dispose", fixed delay.
    out.push(0x21, 0xf9, 0x04, 0x04, delayCentiseconds & 0xff, (delayCentiseconds >> 8) & 0xff, 0x00, 0x00);
    out.push(0x2c);
    u16(0);
    u16(0);
    u16(frame.width);
    u16(frame.height);
    out.push(0x00); // no local colour table, not interlaced
    out.push(0x08); // LZW minimum code size
    out.push(...blockify(lzwEncode(indexedFrames[index], 8)));
  });

  out.push(0x3b);
  return Buffer.from(out);
}

// ---------- CLI ----------

export function loadFrames(dir) {
  const files = readdirSync(dir)
    .filter((name) => /\.png$/i.test(name))
    .sort((a, b) => {
      const na = Number(basename(a, '.png'));
      const nb = Number(basename(b, '.png'));
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
      return a.localeCompare(b);
    });
  if (files.length === 0) throw new Error(`no PNG frames in ${dir}`);
  return files.map((name) => ({ name, image: decodePng(readFileSync(join(dir, name))) }));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return;
  }

  const frames = loadFrames(resolve(args.frames)).map(({ name, image }) => {
    const resized = args.width ? resize(image, args.width) : image;
    console.log(`${name}: ${image.width}x${image.height} -> ${resized.width}x${resized.height}`);
    return resized;
  });

  const palette = buildPalette(frames);
  const delay = Math.max(1, Math.round(100 / args.fps));
  const gif = encodeGif(frames, palette, delay);
  const out = resolve(args.out);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, gif);
  console.log(`\n${frames.length} frames, ${palette.length} colours, ${delay * 10}ms/frame`);
  console.log(`wrote ${out} (${(gif.length / 1024).toFixed(1)} KiB)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(`make-demo-gif: ${error.message}`);
    process.exit(1);
  }
}
