// Draws the app icons (a cream egg on farm green) as PNG files in public/.
// Run with: npm run icons --workspace client
// Uses only Node's built-in zlib, so no image libraries are needed.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const GREEN = [21, 128, 61]; // green-700
const EGG = [254, 243, 199]; // amber-100
const YOLK_SHADE = [253, 230, 138]; // amber-200

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** `pixel(x, y)` returns [r, g, b]; coordinates go from 0 to 1. */
function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 3 + 1);
    raw[row] = 0; // no filter
    for (let x = 0; x < size; x += 1) {
      // 4×4 samples per pixel for smooth edges
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < 4; sy += 1) {
        for (let sx = 0; sx < 4; sx += 1) {
          const [pr, pg, pb] = pixel((x + (sx + 0.5) / 4) / size, (y + (sy + 0.5) / 4) / size);
          r += pr;
          g += pg;
          b += pb;
        }
      }
      raw[row + 1 + x * 3] = Math.round(r / 16);
      raw[row + 2 + x * 3] = Math.round(g / 16);
      raw[row + 3 + x * 3] = Math.round(b / 16);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** An egg: wider at the bottom. `scale` 1 fills most of the icon. */
function eggIcon(scale) {
  return (x, y) => {
    const cx = 0.5;
    const cy = 0.53;
    const dy = (y - cy) / (0.38 * scale);
    // Classic egg curve: narrower at the top (dy < 0), wider at the bottom, smooth all round.
    const dx = (x - cx) / (0.3 * scale * (1 + 0.16 * dy));
    const d = dx * dx + dy * dy;
    if (d > 1) return GREEN;
    // Soft shading towards the lower right.
    const shade = Math.max(0, Math.min(1, (dx + dy) * 0.5 + 0.2));
    return EGG.map((c, i) => Math.round(c + (YOLK_SHADE[i] - c) * shade * 0.6));
  };
}

writeFileSync('public/icon-192.png', png(192, eggIcon(1)));
writeFileSync('public/icon-512.png', png(512, eggIcon(1)));
writeFileSync('public/apple-touch-icon.png', png(180, eggIcon(1)));
// Maskable icons are cropped to a circle by Android: keep the egg in the safe centre.
writeFileSync('public/icon-maskable-512.png', png(512, eggIcon(0.72)));

writeFileSync(
  'public/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#15803d"/><path d="M32 8c-10 0-18 16-18 28a18 18 0 0 0 36 0C50 24 42 8 32 8z" fill="#fef3c7"/></svg>\n`,
);
console.log('Icons written to public/');
