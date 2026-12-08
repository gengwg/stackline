'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

function paeth(left, up, upperLeft) {
  const estimate = left + up - upperLeft;
  const leftDistance = Math.abs(estimate - left);
  const upDistance = Math.abs(estimate - up);
  const upperLeftDistance = Math.abs(estimate - upperLeft);
  if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) return left;
  return upDistance <= upperLeftDistance ? up : upperLeft;
}

function readPng(file) {
  const png = fs.readFileSync(file);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  let width;
  let height;
  let bitDepth;
  let colorType;
  let palette;
  let transparency;
  const imageData = [];

  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      imageData.push(data);
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      transparency = data;
    }
    offset += length + 12;
    if (type === 'IEND') break;
  }

  assert.equal(bitDepth, 8);
  const channels = { 2: 3, 3: 1, 6: 4 }[colorType];
  assert.ok(channels, `Unsupported PNG color type ${colorType}`);
  const stride = width * channels;
  const filtered = zlib.inflateSync(Buffer.concat(imageData));
  const pixels = Buffer.alloc(stride * height);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const filter = filtered[rowStart];
    for (let x = 0; x < stride; x += 1) {
      const raw = filtered[rowStart + 1 + x];
      const left = x >= channels ? pixels[y * stride + x - channels] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const upperLeft = y > 0 && x >= channels ? pixels[(y - 1) * stride + x - channels] : 0;
      let value;
      if (filter === 0) value = raw;
      else if (filter === 1) value = raw + left;
      else if (filter === 2) value = raw + up;
      else if (filter === 3) value = raw + Math.floor((left + up) / 2);
      else if (filter === 4) value = raw + paeth(left, up, upperLeft);
      else assert.fail(`Unsupported PNG filter ${filter}`);
      pixels[y * stride + x] = value & 0xff;
    }
  }

  return {
    width,
    height,
    pixel(x, y) {
      const offset = y * stride + x * channels;
      if (colorType === 3) {
        const index = pixels[offset];
        return [palette[index * 3], palette[index * 3 + 1], palette[index * 3 + 2], transparency?.[index] ?? 255];
      }
      return [pixels[offset], pixels[offset + 1], pixels[offset + 2], colorType === 6 ? pixels[offset + 3] : 255];
    },
  };
}

test('renders a visible orange tile with three ivory lines and transparent corners', () => {
  const icon = readPng(path.join(__dirname, '..', 'assets', 'icon.png'));
  assert.equal(icon.width, 512);
  assert.equal(icon.height, 512);
  assert.deepEqual(icon.pixel(0, 0), [0, 0, 0, 0]);
  assert.deepEqual(icon.pixel(40, 40), [0xe9, 0x55, 0x20, 255]);
  assert.deepEqual(icon.pixel(150, 156), [0xf4, 0xf1, 0xed, 255]);
  assert.deepEqual(icon.pixel(360, 256), [0xe9, 0x55, 0x20, 255]);
  assert.deepEqual(icon.pixel(360, 356), [0xf4, 0xf1, 0xed, 255]);
});
