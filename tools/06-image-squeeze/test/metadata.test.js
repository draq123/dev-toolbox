import test from "node:test";
import assert from "node:assert/strict";
import { stripJpeg, stripPng, stripMetadata, sniffType } from "../lib/metadata.js";
import { formatBytes } from "../lib/convert.js";

function jpegSegment(marker, payload) {
  const header = Buffer.alloc(4);
  header[0] = 0xff;
  header[1] = marker;
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([header, payload]);
}

test("strips EXIF and comments from JPEG but keeps JFIF and scan data", () => {
  const soi = Buffer.from([0xff, 0xd8]);
  const jfif = jpegSegment(0xe0, Buffer.from("JFIF\0\x01\x01"));
  const exif = jpegSegment(0xe1, Buffer.from("Exif\0\0GPS 51.5N 0.12W"));
  const comment = jpegSegment(0xfe, Buffer.from("shot on secret camera"));
  const dqt = jpegSegment(0xdb, Buffer.from([0, 1, 2, 3]));
  const sos = jpegSegment(0xda, Buffer.from([1, 2, 3]));
  const scan = Buffer.from([0x11, 0x22, 0x33, 0x44]);
  const eoi = Buffer.from([0xff, 0xd9]);
  const input = Buffer.concat([soi, jfif, exif, comment, dqt, sos, scan, eoi]);

  assert.equal(sniffType(input), "jpeg");
  const { buffer, removed } = stripJpeg(input);
  assert.deepEqual(removed, ["APP1 (EXIF/XMP)", "COM (comment)"]);
  assert.deepEqual(buffer, Buffer.concat([soi, jfif, dqt, sos, scan, eoi]));
  assert.equal(buffer.includes(Buffer.from("GPS")), false);
});

test("strips PNG metadata chunks while keeping pixel chunks", () => {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "latin1");
    const crc = Buffer.alloc(4);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = chunk("IHDR", Buffer.alloc(13, 1));
  const exif = chunk("eXIf", Buffer.from("GPSDATA"));
  const text = chunk("tEXt", Buffer.from("Author\0draq"));
  const idat = chunk("IDAT", Buffer.from([9, 9, 9]));
  const iend = chunk("IEND", Buffer.alloc(0));
  const input = Buffer.concat([signature, ihdr, exif, text, idat, iend]);

  assert.equal(sniffType(input), "png");
  const { buffer, removed } = stripPng(input);
  assert.deepEqual(removed.sort(), ["PNG eXIf", "PNG tEXt"]);
  assert.deepEqual(buffer, Buffer.concat([signature, ihdr, idat, iend]));
});

test("stripMetadata ignores unknown formats", () => {
  const input = Buffer.from("not an image");
  const result = stripMetadata(input);
  assert.equal(result.unsupported, true);
  assert.equal(result.buffer, input);
});

test("formatBytes renders readable sizes", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.00 MB");
});
