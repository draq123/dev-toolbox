// Generates the extension icons with zero dependencies (pure zlib + PNG writer).
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "..", "icons");
mkdirSync(outDir, { recursive: true });

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function encodePng(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = pixel(x, y, size);
      const offset = y * (size * 4 + 1) + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

function inRoundedRect(x, y, w, h, radius) {
  const cx = Math.min(Math.max(x, radius), w - radius);
  const cy = Math.min(Math.max(y, radius), h - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius;
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function pixelFn(size) {
  const barHeight = size * 0.115;
  const radius = Math.max(1, barHeight / 2);
  const bars = [
    [size * 0.22, size * 0.78, size * 0.34],
    [size * 0.22, size * 0.78, size * 0.5],
    [size * 0.22, size * 0.56, size * 0.66],
  ];
  return (x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    if (!inRoundedRect(px, py, size, size, size * 0.23)) return [0, 0, 0, 0];
    // Indigo -> violet vertical gradient.
    const t = py / size;
    const r = Math.round(79 + (124 - 79) * t);
    const g = Math.round(70 + (58 - 70) * t);
    const b = Math.round(229 + (237 - 229) * t);
    for (const [x1, x2, yc] of bars) {
      if (distanceToSegment(px, py, x1, yc, x2, yc) <= radius) return [255, 255, 255, 242];
    }
    return [r, g, b, 255];
  };
}

for (const size of [16, 48, 128]) {
  const file = path.join(outDir, `icon${size}.png`);
  writeFileSync(file, encodePng(size, pixelFn(size)));
  console.log("wrote", path.relative(process.cwd(), file));
}
