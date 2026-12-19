// Генератор PNG-иконок Gym&Pay без внешних зависимостей.
// Берёт мастер-логотип icons/logo-source.png (тёмная плитка с монетой ₽ на штанге)
// и собирает из него все иконки PWA: обычные, maskable, apple-touch и favicon.
// Запуск: node tools/gen-icons.mjs

import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICONS_DIR = path.join(ROOT, 'icons');
const SOURCE = path.join(ICONS_DIR, 'logo-source.png');

/* ----------------------------- PNG ----------------------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function encodePNG(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function decodePNG(file) {
  const name = Buffer.isBuffer(file) ? 'PNG' : path.basename(String(file));
  const buf = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(`${name}: не PNG`);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`${name}: неподдерживаемый формат (bitDepth=${bitDepth}, colorType=${colorType})`);
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rgba = Buffer.alloc(width * height * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const ft = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? line[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (ft === 1) v = (v + a) & 255;
      else if (ft === 2) v = (v + b) & 255;
      else if (ft === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (ft === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      line[x] = v;
    }
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      if (channels === 4) {
        rgba[o] = line[x * 4];
        rgba[o + 1] = line[x * 4 + 1];
        rgba[o + 2] = line[x * 4 + 2];
        rgba[o + 3] = line[x * 4 + 3];
      } else {
        rgba[o] = line[x * 3];
        rgba[o + 1] = line[x * 3 + 1];
        rgba[o + 2] = line[x * 3 + 2];
        rgba[o + 3] = 255;
      }
    }
    prev = line;
  }
  return { width, height, data: rgba };
}

/* --------------------- Ресемплинг (Lanczos, премульт) --------------------- */

function lanczos(x, a) {
  if (x === 0) return 1;
  if (x <= -a || x >= a) return 0;
  const px = Math.PI * x;
  return (a * Math.sin(px) * Math.sin(px / a)) / (px * px);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function resample(img, outW, outH) {
  const srcW = img.width;
  const srcH = img.height;
  const a = 3;
  const tmp = { width: outW, height: srcH, data: Buffer.alloc(outW * srcH * 4) };
  const sx = srcW / outW;
  const supportX = a * Math.max(1, sx);
  for (let y = 0; y < srcH; y += 1) {
    for (let ox = 0; ox < outW; ox += 1) {
      const cx = (ox + 0.5) * sx - 0.5;
      const x0 = Math.ceil(cx - supportX);
      const x1 = Math.floor(cx + supportX);
      let r = 0;
      let g = 0;
      let b = 0;
      let al = 0;
      let wsum = 0;
      for (let x = x0; x <= x1; x += 1) {
        const xx = clamp(x, 0, srcW - 1);
        const w = lanczos((x - cx) / Math.max(1, sx), a);
        if (w === 0) continue;
        const i = (y * srcW + xx) * 4;
        const aa = img.data[i + 3] / 255;
        r += img.data[i] * aa * w;
        g += img.data[i + 1] * aa * w;
        b += img.data[i + 2] * aa * w;
        al += aa * w;
        wsum += w;
      }
      const o = (y * outW + ox) * 4;
      if (wsum !== 0 && al > 1e-6) {
        tmp.data[o] = clamp(Math.round(r / al), 0, 255);
        tmp.data[o + 1] = clamp(Math.round(g / al), 0, 255);
        tmp.data[o + 2] = clamp(Math.round(b / al), 0, 255);
        tmp.data[o + 3] = clamp(Math.round((al / wsum) * 255), 0, 255);
      }
    }
  }
  const out = { width: outW, height: outH, data: Buffer.alloc(outW * outH * 4) };
  const sy = srcH / outH;
  const supportY = a * Math.max(1, sy);
  for (let oy = 0; oy < outH; oy += 1) {
    const cy = (oy + 0.5) * sy - 0.5;
    const y0 = Math.ceil(cy - supportY);
    const y1 = Math.floor(cy + supportY);
    for (let x = 0; x < outW; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let al = 0;
      let wsum = 0;
      for (let y = y0; y <= y1; y += 1) {
        const yy = clamp(y, 0, srcH - 1);
        const w = lanczos((y - cy) / Math.max(1, sy), a);
        if (w === 0) continue;
        const i = (yy * outW + x) * 4;
        const aa = tmp.data[i + 3] / 255;
        r += tmp.data[i] * aa * w;
        g += tmp.data[i + 1] * aa * w;
        b += tmp.data[i + 2] * aa * w;
        al += aa * w;
        wsum += w;
      }
      const o = (oy * outW + x) * 4;
      if (wsum !== 0 && al > 1e-6) {
        out.data[o] = clamp(Math.round(r / al), 0, 255);
        out.data[o + 1] = clamp(Math.round(g / al), 0, 255);
        out.data[o + 2] = clamp(Math.round(b / al), 0, 255);
        out.data[o + 3] = clamp(Math.round((al / wsum) * 255), 0, 255);
      }
    }
  }
  return out;
}

/* --------------------------- Сборка иконок --------------------------- */

function createCanvas(size) {
  return { width: size, height: size, data: Buffer.alloc(size * size * 4) };
}

export function blendOver(dst, src, dx, dy) {
  for (let y = 0; y < src.height; y += 1) {
    const ty = dy + y;
    if (ty < 0 || ty >= dst.height) continue;
    for (let x = 0; x < src.width; x += 1) {
      const tx = dx + x;
      if (tx < 0 || tx >= dst.width) continue;
      const s = (y * src.width + x) * 4;
      const d = (ty * dst.width + tx) * 4;
      const a = src.data[s + 3] / 255;
      if (a <= 0) continue;
      const inv = 1 - a;
      // фон уже непрозрачный, поэтому просто альфа-композитинг поверх
      dst.data[d] = Math.round(src.data[s] * a + dst.data[d] * inv);
      dst.data[d + 1] = Math.round(src.data[s + 1] * a + dst.data[d + 1] * inv);
      dst.data[d + 2] = Math.round(src.data[s + 2] * a + dst.data[d + 2] * inv);
      dst.data[d + 3] = 255;
    }
  }
}

export function fillGradient(img, from, to) {
  const [r1, g1, b1] = from;
  const [r2, g2, b2] = to;
  for (let y = 0; y < img.height; y += 1) {
    for (let x = 0; x < img.width; x += 1) {
      const t = clamp((x + y) / (img.width + img.height - 2), 0, 1);
      const i = (y * img.width + x) * 4;
      img.data[i] = Math.round(r1 + (r2 - r1) * t);
      img.data[i + 1] = Math.round(g1 + (g2 - g1) * t);
      img.data[i + 2] = Math.round(b1 + (b2 - b1) * t);
      img.data[i + 3] = 255;
    }
  }
}

function opaqueTile(master, size) {
  // Плитка на тёмном фоне без прозрачности (для iOS: иконка не должна иметь альфа-канал)
  const canvas = createCanvas(size);
  fillGradient(canvas, [20, 23, 29], [8, 10, 14]);
  const tile = resample(master, size, size);
  blendOver(canvas, tile, 0, 0);
  return canvas;
}

function maskableIcon(master, size) {
  // Полноформатный фон + логотип в безопасной зоне 80%
  const canvas = createCanvas(size);
  fillGradient(canvas, [34, 38, 45], [10, 12, 17]);
  const inner = Math.round(size * 0.86);
  const tile = resample(master, inner, inner);
  blendOver(canvas, tile, Math.round((size - inner) / 2), Math.round((size - inner) / 2));
  return canvas;
}

const IS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (IS_MAIN) {
  const master = decodePNG(SOURCE);
  const ICONS = [
    ['icon-512.png', () => resample(master, 512, 512)],
    ['icon-192.png', () => resample(master, 192, 192)],
    ['icon-maskable-512.png', () => maskableIcon(master, 512)],
    ['icon-maskable-192.png', () => maskableIcon(master, 192)],
    ['apple-touch-icon.png', () => opaqueTile(master, 180)],
    ['favicon-32.png', () => resample(master, 32, 32)],
  ];

  for (const [name, make] of ICONS) {
    const img = make();
    const png = encodePNG(img.width, img.height, img.data);
    fs.writeFileSync(path.join(ICONS_DIR, name), png);
    console.log(`${name}: ${img.width}x${img.height}, ${(png.length / 1024).toFixed(1)} КБ`);
  }
}
