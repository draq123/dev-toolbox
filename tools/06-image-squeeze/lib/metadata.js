/**
 * Metadata stripping with zero dependencies.
 * Works on the container level: removes EXIF/XMP/IPTC/comment blocks from
 * JPEGs and text/metadata chunks from PNGs without re-encoding pixels.
 */

const JPEG_STRIP_MARKERS = new Map([
  [0xe1, "APP1 (EXIF/XMP)"],
  [0xed, "APP13 (IPTC/Photoshop)"],
  [0xfe, "COM (comment)"],
]);

export function sniffType(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpeg";
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  return null;
}

export function stripJpeg(input) {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) throw new Error("Not a JPEG file");
  const parts = [input.subarray(0, 2)];
  const removed = [];
  let i = 2;
  let sawScan = false;

  while (i < input.length - 1) {
    if (input[i] !== 0xff) break;
    const marker = input[i + 1];

    if (marker === 0xd9) {
      parts.push(input.subarray(i, i + 2));
      i += 2;
      break;
    }
    if (marker === 0xda) {
      // Start of scan: pixel data follows, copy the rest verbatim.
      parts.push(input.subarray(i));
      sawScan = true;
      i = input.length;
      break;
    }
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(input.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > input.length) break;
    const length = input.readUInt16BE(i + 2);
    if (length < 2 || i + 2 + length > input.length) {
      parts.push(input.subarray(i));
      i = input.length;
      break;
    }
    const segment = input.subarray(i, i + 2 + length);
    const label = JPEG_STRIP_MARKERS.get(marker);
    if (label) removed.push(label);
    else parts.push(segment);
    i += 2 + length;
  }

  if (!sawScan) {
    // No SOS found: keep whatever trailing bytes we did not consume.
    if (i < input.length) parts.push(input.subarray(i));
  }

  return { buffer: Buffer.concat(parts.map((part) => Buffer.from(part))), removed };
}

const PNG_STRIP_CHUNKS = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

export function stripPng(input) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (input.length < 8 || !input.subarray(0, 8).equals(signature)) throw new Error("Not a PNG file");
  const parts = [input.subarray(0, 8)];
  const removed = [];
  let i = 8;
  while (i + 8 <= input.length) {
    const length = input.readUInt32BE(i);
    const type = input.subarray(i + 4, i + 8).toString("latin1");
    const end = i + 8 + length + 4;
    if (end > input.length) throw new Error(`Truncated PNG chunk ${type}`);
    if (PNG_STRIP_CHUNKS.has(type)) removed.push(`PNG ${type}`);
    else parts.push(input.subarray(i, end));
    i = end;
    if (type === "IEND") break;
  }
  return { buffer: Buffer.concat(parts.map((part) => Buffer.from(part))), removed };
}

export function stripMetadata(input) {
  const type = sniffType(input);
  if (type === "jpeg") return stripJpeg(input);
  if (type === "png") return stripPng(input);
  return { buffer: input, removed: [], unsupported: true };
}
