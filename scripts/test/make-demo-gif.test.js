import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';

import { buildPalette, decodePng, encodeGif, resize } from '../make-demo-gif.mjs';

// Minimal PNG writer for tests: 8-bit RGBA, no interlacing, filter 0.
function makePng(width, height, rgba) {
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rows = [];
  for (let y = 0; y < height; y += 1) {
    rows.push(Buffer.from([0]), rgba.subarray(y * width * 4, (y + 1) * width * 4));
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function solidFrame(width, height, [r, g, b]) {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }
  return { width, height, data };
}

// ---------- tiny GIF reader (enough to validate the encoder) ----------

function readSubBlocks(buffer, offset) {
  const chunks = [];
  while (offset < buffer.length && buffer[offset] !== 0) {
    const length = buffer[offset++];
    chunks.push(buffer.subarray(offset, offset + length));
    offset += length;
  }
  if (offset >= buffer.length) throw new Error('unterminated GIF sub-block');
  return { data: Buffer.concat(chunks), offset: offset + 1 };
}

function lzwDecode(bytes, minCodeSize, expected) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize;
  let nextCode;
  let dict;
  const reset = () => {
    dict = [];
    for (let i = 0; i < clearCode; i += 1) dict.push([i]);
    dict.push(null, null);
    nextCode = eoiCode + 1;
    codeSize = minCodeSize + 1;
  };

  reset();
  const output = [];
  let bit = 0;
  let previous = null;
  const readCode = () => {
    let code = 0;
    for (let i = 0; i < codeSize; i += 1) {
      const value = (bytes[bit >> 3] >> (bit & 7)) & 1;
      code |= value << i;
      bit += 1;
    }
    return code;
  };

  while (output.length < expected) {
    const code = readCode();
    if (code === clearCode) {
      reset();
      previous = null;
      continue;
    }
    if (code === eoiCode) break;
    if (previous === null) {
      output.push(...dict[code]);
      previous = code;
      continue;
    }
    let entry;
    if (code < nextCode) entry = dict[code];
    else if (code === nextCode) entry = [...dict[previous], dict[previous][0]];
    else throw new Error(`bad LZW code ${code} (next ${nextCode})`);
    output.push(...entry);
    if (nextCode < 4096) {
      dict[nextCode] = [...dict[previous], entry[0]];
      nextCode += 1;
      if (nextCode === 1 << codeSize && codeSize < 12) codeSize += 1;
    }
    previous = code;
  }

  return output.slice(0, expected);
}

function readGif(buffer) {
  assert.equal(buffer.subarray(0, 6).toString('ascii'), 'GIF89a');
  const width = buffer.readUInt16LE(6);
  const height = buffer.readUInt16LE(8);
  const globalSize = 1 << ((buffer[10] & 7) + 1);
  const palette = [];
  for (let i = 0, offset = 13; i < globalSize; i += 1, offset += 3) {
    palette.push([buffer[offset], buffer[offset + 1], buffer[offset + 2]]);
  }
  let offset = 13 + globalSize * 3;
  let loop = false;
  const frames = [];
  let delay = 0;

  while (buffer[offset] !== 0x3b) {
    const marker = buffer[offset++];
    if (marker === 0x21) {
      const label = buffer[offset++];
      if (label === 0xf9) {
        const length = buffer[offset++];
        delay = buffer.readUInt16LE(offset + 1);
        offset += length; // payload
        offset += 1; // block terminator
      } else if (label === 0xff) {
        const { data, offset: next } = readSubBlocks(buffer, offset);
        if (data.toString('ascii', 0, 11) === 'NETSCAPE2.0') loop = data.length >= 13 && data[11] === 1 && data[12] === 0;
        offset = next;
      } else {
        offset = readSubBlocks(buffer, offset).offset;
      }
    } else if (marker === 0x2c) {
      const frameWidth = buffer.readUInt16LE(offset + 4);
      const frameHeight = buffer.readUInt16LE(offset + 6);
      const packed = buffer[offset + 8];
      offset += 9;
      if (packed & 0x80) offset += 3 * (1 << ((packed & 7) + 1));
      const minCodeSize = buffer[offset++];
      const { data, offset: next } = readSubBlocks(buffer, offset);
      offset = next;
      frames.push({ width: frameWidth, height: frameHeight, indices: lzwDecode(data, minCodeSize, frameWidth * frameHeight) });
    } else {
      throw new Error(`unexpected GIF marker 0x${marker.toString(16)} at ${offset - 1}`);
    }
  }

  return { width, height, palette, frames, loop, delay };
}

// ---------- tests ----------

test('decodePng reads 8-bit RGBA pixels', () => {
  const frame = solidFrame(3, 2, [12, 34, 56]);
  frame.data[3] = 128; // keep alpha intact
  const png = decodePng(makePng(3, 2, frame.data));
  assert.equal(png.width, 3);
  assert.equal(png.height, 2);
  assert.deepEqual([...png.data.subarray(0, 4)], [12, 34, 56, 128]);
});

test('decodePng rejects non-PNG input', () => {
  assert.throws(() => decodePng(Buffer.from('nope')), /not a PNG/);
});

test('resize box-filters to the target width', () => {
  const frame = solidFrame(4, 4, [0, 0, 0]);
  frame.data.fill(255);
  const scaled = resize(frame, 2);
  assert.equal(scaled.width, 2);
  assert.equal(scaled.height, 2);
  assert.deepEqual([...scaled.data.subarray(0, 4)], [255, 255, 255, 255]);
});

test('buildPalette keeps the colours of a flat frame', () => {
  const palette = buildPalette([solidFrame(8, 8, [121, 192, 255])]);
  assert.ok(palette.some(([r, g, b]) => r === 121 && g === 192 && b === 255));
});

test('encodeGif writes a looping animation that decodes back to the frames', () => {
  const frames = [solidFrame(4, 4, [255, 0, 0]), solidFrame(4, 4, [0, 255, 0])];
  const palette = buildPalette(frames);
  const gif = readGif(encodeGif(frames, palette, 10));

  assert.equal(gif.width, 4);
  assert.equal(gif.height, 4);
  assert.equal(gif.loop, true);
  assert.equal(gif.delay, 10);
  assert.equal(gif.frames.length, 2);

  const colours = gif.frames.map((frame) => {
    assert.equal(frame.width, 4);
    assert.equal(frame.height, 4);
    const index = frame.indices[0];
    assert.ok(frame.indices.every((value) => value === index), 'flat frame uses one palette index');
    return gif.palette[index];
  });
  assert.deepEqual(colours, [[255, 0, 0], [0, 255, 0]]);
});
