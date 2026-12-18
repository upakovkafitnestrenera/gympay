// Генератор PNG-иконок Gym&Pay без внешних зависимостей.
// Рисует знак: оранжевая монета с ₽ и неоновой штангой на тёмном фоне.
// Масштаб подобран так, чтобы знак хорошо читался на экране «Домой» (48 px и крупнее).
// Запуск: node tools/gen-icons.mjs

import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'icons');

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

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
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

/* --------------------------- Рисование --------------------------- */

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** SDF скруглённого прямоугольника: отрицательно внутри. */
function sdRoundBox(px, py, hx, hy, r) {
  const qx = Math.abs(px) - (hx - r);
  const qy = Math.abs(py) - (hy - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(ax, ay) - r;
}

/** Знак ₽ в координатах монеты (единицы R): стойка, чаша, перекладина. */
function inRuble(sx, sy, k) {
  const x = sx / k;
  const y = sy / k;
  if (sdRoundBox(x + 0.205, y - 0.01, 0.095, 0.52, 0.035) <= 0) return true; // стойка
  if (sdRoundBox(x + 0.09, y + 0.405, 0.21, 0.115, 0.04) <= 0) return true; // верх чаши
  if (sdRoundBox(x + 0.09, y - 0.045, 0.21, 0.115, 0.04) <= 0) return true; // низ чаши
  if (x >= 0.115) {
    const rr = Math.hypot(x - 0.115, y + 0.18);
    if (rr <= 0.34 && rr >= 0.11) return true; // дуга чаши
  }
  if (sdRoundBox(x - 0.015, y - 0.31, 0.425, 0.095, 0.035) <= 0) return true; // перекладина
  return false;
}

const NEON = [233, 255, 249];
const DARK = [9, 12, 17];

// Элементы штанги в локальных координатах (единицы R): [центр X, центр Y, hx, hy, радиус, толщина линии]
// X — расстояние от центра по горизонтали (штанга зеркальная), Y — по вертикали.
const STUB = [1.015, 0, 0.135, 0.1, 0.1, 0.85]; // короткий гриф у монеты (виден до блина)
const PLATE_LINES = [
  [1.305, 0, 0.195, 0.615, 0.195, 1.0], // большой блин
  [1.655, 0, 0.145, 0.47, 0.145, 0.95], // средний блин
];
const KNOB = [1.895, 0, 0.08, 0.16, 0.08]; // концевик (залит)

/** Цвет одной подвыборки в нормализованных координатах [0,1]. */
function sample(u, v, cfg, out) {
  // Фон: почти чёрный с лёгким сине-тёмным градиентом, как в приложении.
  const tBg = clamp01(v * 0.92 + 0.04);
  let r = lerp(11, 5, tBg);
  let g = lerp(15, 7, tBg);
  let b = lerp(22, 10, tBg);
  const dx = u - 0.5;
  const dy = v - 0.5;
  const R = cfg.R;

  // Мягкая подсветка в центре.
  const distC = Math.hypot(dx, dy) / 0.5;
  const lift = Math.max(0, 1 - distC * 1.15) * 0.35;
  r += 6 * lift;
  g += 9 * lift;
  b += 14 * lift;

  /* ----------------- Штанга (неоновые контуры) ----------------- */
  const X = Math.abs(dx) / R;
  const Y = Math.abs(dy) / R;
  const w = cfg.stroke * cfg.strokeMul;

  let onLine = false;
  let minLineDist = Infinity;
  let insidePlate = false;
  for (const [cx, cy, hx, hy, rr, k] of PLATE_LINES) {
    const d = sdRoundBox(X - cx, Y - cy, hx, hy, rr);
    if (d <= 0) insidePlate = true;
    const lw = w * k;
    const dl = Math.abs(d + lw / 2) - lw / 2;
    if (dl <= 0) onLine = true;
    if (dl < minLineDist) minLineDist = dl;
  }
  // Гриф виден только между монетой и блинами — внутри блинов его нет.
  if (!insidePlate) {
    const dStub = sdRoundBox(X - STUB[0], Y - STUB[1], STUB[2], STUB[3], STUB[4]);
    if (dStub <= 0) {
      const lw = w * STUB[5];
      const dl = Math.abs(dStub + lw / 2) - lw / 2;
      if (dl <= 0) onLine = true;
      if (dl < minLineDist) minLineDist = dl;
    }
  }
  const dKnob = sdRoundBox(X - KNOB[0], Y - KNOB[1], KNOB[2], KNOB[3], KNOB[4]);
  if (dKnob <= 0) onLine = true;
  if (dKnob < minLineDist) minLineDist = dKnob;

  // Неоновое свечение вокруг линий (на маленьких иконках слабее, чтобы не мылить).
  const outside = Math.max(minLineDist, 0);
  const glow = (Math.exp(-Math.pow(outside / 0.06, 2)) * 0.42 + Math.exp(-Math.pow(outside / 0.16, 2)) * 0.2) * cfg.glow;
  r += 62 * glow;
  g += 225 * glow;
  b += 205 * glow;

  if (onLine) {
    r = NEON[0];
    g = NEON[1];
    b = NEON[2];
  }

  /* ------------------------ Монета ------------------------ */
  const dc = Math.hypot(dx, dy) / R;
  if (dc <= 1) {
    // Оранжевый градиент: светлее сверху-слева, насыщеннее снизу-справа.
    const tg = clamp01(((dx + dy) / (2 * R)) * 0.72 + 0.5);
    const cr = lerp(255, 240, tg);
    const cg = lerp(143, 82, tg);
    const cb = lerp(42, 0, tg);

    // Тёмное кольцо-гравировка между ободком и внутренним диском.
    const inRing = dc > 0.848 && dc < 0.892;
    if (inRing) {
      r = DARK[0];
      g = DARK[1];
      b = DARK[2];
    } else {
      r = cr;
      g = cg;
      b = cb;
    }

    // Знак ₽ — тёмный вырез в монете.
    if (inRuble(dx / R, dy / R, cfg.ruble)) {
      r = DARK[0];
      g = DARK[1];
      b = DARK[2];
    }
  }

  out[0] = Math.max(0, Math.min(255, r));
  out[1] = Math.max(0, Math.min(255, g));
  out[2] = Math.max(0, Math.min(255, b));
}

function renderIcon(size, cfg, ss = 3) {
  const rgba = Buffer.alloc(size * size * 4);
  const px = [0, 0, 0];
  const total = ss * ss;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < ss; sy += 1) {
        for (let sx = 0; sx < ss; sx += 1) {
          const u = (x + (sx + 0.5) / ss) / size;
          const v = (y + (sy + 0.5) / ss) / size;
          sample(u, v, cfg, px);
          r += px[0];
          g += px[1];
          b += px[2];
        }
      }
      const i = (y * size + x) * 4;
      rgba[i] = Math.round(r / total);
      rgba[i + 1] = Math.round(g / total);
      rgba[i + 2] = Math.round(b / total);
      rgba[i + 3] = 255;
    }
  }
  return encodePNG(size, size, rgba);
}

/* ----------------------------- Вывод ----------------------------- */

// R — радиус монеты в долях стороны; stroke — толщина неоновой линии в долях R.
// Маскабельная версия компактнее: знак целиком вписывается в безопасный круг 80%.
const BASE = { stroke: 0.09, ruble: 1.0, glow: 1 };

const ICONS = [
  // [файл, размер, параметры, суперсэмплинг]
  ['icon-192.png', 192, { ...BASE, R: 0.21, strokeMul: 1.0 }, 4],
  ['icon-512.png', 512, { ...BASE, R: 0.21, strokeMul: 1.0 }, 3],
  ['icon-maskable-192.png', 192, { ...BASE, R: 0.193, strokeMul: 1.04, glow: 0.9 }, 4],
  ['icon-maskable-512.png', 512, { ...BASE, R: 0.193, strokeMul: 1.04, glow: 0.9 }, 3],
  ['apple-touch-icon.png', 180, { ...BASE, R: 0.21, strokeMul: 1.0 }, 4],
  ['favicon-32.png', 32, { ...BASE, R: 0.218, strokeMul: 1.34, glow: 0.45 }, 6],
];

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const [name, size, cfg, ss] of ICONS) {
  const png = renderIcon(size, cfg, ss);
  fs.writeFileSync(path.join(OUT_DIR, name), png);
  console.log(`${name}: ${size}x${size}, ${(png.length / 1024).toFixed(1)} КБ`);
}
