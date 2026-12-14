// Renders the app icon (shield + banner cross) to PNGs without dependencies.
// Usage: node tools/make-icons.mjs
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'icons');

function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(w, h, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Shield half-width at height v (0 top .. 1 bottom), or -1 outside.
function shieldHalf(v, top, mid, bottom, w) {
  if (v < top || v > bottom) return -1;
  if (v <= mid) return w;
  const t = (v - mid) / (bottom - mid);
  return w * Math.sqrt(Math.max(0, 1 - t * t));
}
function color(u, v) {
  const d = Math.hypot(u - 0.5, v - 0.45);
  let c = [42 - d * 40, 29 - d * 25, 18 - d * 15];
  const dx = Math.abs(u - 0.5);
  const outer = shieldHalf(v, 0.17, 0.52, 0.86, 0.31);
  if (dx <= outer) c = [217, 164, 65];
  const inner = shieldHalf(v, 0.21, 0.52, 0.815, 0.265);
  if (dx <= inner) {
    c = [168, 50, 42];
    if (dx < 0.035 || Math.abs(v - 0.43) < 0.035) c = [240, 199, 102];
  }
  return c;
}

for (const size of [180, 192, 512]) {
  const rgb = Buffer.alloc(size * size * 3);
  const ss = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
        const c = color((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size);
        for (let i = 0; i < 3; i++) acc[i] += c[i];
      }
      for (let i = 0; i < 3; i++) rgb[(y * size + x) * 3 + i] = Math.max(0, Math.min(255, Math.round(acc[i] / ss / ss)));
    }
  }
  fs.writeFileSync(path.join(OUT, `icon-${size}.png`), png(size, size, rgb));
}
console.log('icons written to', OUT);
