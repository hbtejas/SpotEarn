import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

const GREEN = [31, 166, 55];
const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];

function segmentDistance(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function inP(x, y) {
  const inBar = x >= 23.5 && x <= 28.5 && y >= 23.5 && y <= 43.5;
  const inTop = x >= 23.5 && x <= 38 && y >= 23.5 && y <= 28.5;
  const inMiddle = x >= 23.5 && x <= 38 && y >= 31.5 && y <= 36.5;
  const arc = Math.abs(Math.hypot(x - 36, y - 30) - 4.5) <= 2.5 && x >= 34 && y >= 26 && y <= 34;
  return inBar || inTop || inMiddle || arc;
}

function sampleColor(x, y) {
  // Full app/PWA mark: bay + P + earnings dot + entry arrow.
  if (Math.hypot(x - 50, y - 14) <= 5.5) return BLACK;
  if (segmentDistance(x, y, 14, 50, 14, 15) <= 2.5) return WHITE;
  if (segmentDistance(x, y, 14, 15, 50, 15) <= 2.5) return WHITE;
  if (segmentDistance(x, y, 50, 15, 50, 50) <= 2.5) return WHITE;
  if (inP(x, y)) return WHITE;
  if (segmentDistance(x, y, 28, 55, 32, 59) <= 2) return WHITE;
  if (segmentDistance(x, y, 32, 59, 36, 55) <= 2) return WHITE;
  return GREEN;
}

function sampleSimplified(x, y) {
  // Browser tab: thicker bay + P, no tiny dot or arrow.
  if (segmentDistance(x, y, 16, 50, 16, 16) <= 3.25) return WHITE;
  if (segmentDistance(x, y, 16, 16, 48, 16) <= 3.25) return WHITE;
  if (segmentDistance(x, y, 48, 16, 48, 50) <= 3.25) return WHITE;
  const inBar = x >= 23.75 && x <= 30.25 && y >= 21 && y <= 46;
  const inTop = x >= 23.75 && x <= 39 && y >= 21 && y <= 27.5;
  const inMiddle = x >= 23.75 && x <= 39 && y >= 31 && y <= 37.5;
  const arc = Math.abs(Math.hypot(x - 38, y - 29) - 5) <= 3.25 && x >= 35 && y >= 24 && y <= 34;
  if (inBar || inTop || inMiddle || arc) return WHITE;
  return GREEN;
}

function icon(size, simplified = false) {
  const rows = [];
  const scale = 64 / size;
  const samples = simplified ? 4 : 3;
  const sample = simplified ? sampleSimplified : sampleColor;
  for (let py = 0; py < size; py++) {
    const row = [0];
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const color = sample((px + (sx + 0.5) / samples) * scale, (py + (sy + 0.5) / samples) * scale);
          r += color[0];
          g += color[1];
          b += color[2];
        }
      }
      const count = samples * samples;
      row.push(Math.round(r / count), Math.round(g / count), Math.round(b / count), 255);
    }
    rows.push(Buffer.from(row));
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function wrapIco(png) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = 32;
  entry[1] = 32;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, png]);
}

const out = path.resolve('public');
fs.mkdirSync(out, { recursive: true });
for (const size of [192, 512]) {
  fs.writeFileSync(path.join(out, `icon-${size}.png`), icon(size, false));
  console.log(`wrote public/icon-${size}.png`);
}
for (const size of [16, 32]) {
  fs.writeFileSync(path.join(out, `favicon-${size}.png`), icon(size, true));
  console.log(`wrote public/favicon-${size}.png`);
}
fs.writeFileSync(path.join(out, 'favicon.ico'), wrapIco(icon(32, true)));
console.log('wrote public/favicon.ico');
