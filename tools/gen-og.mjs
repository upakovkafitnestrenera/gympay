// Генератор превью ссылки Gym&Pay для Telegram и других мессенджеров.
// Создаёт:
//   icons/og-preview.gif — анимированный логотип: монета делает 4 оборота с замедлением, как на сплэше;
//   icons/og-preview.png — статичная карточка 1200×630 на фирменном градиенте (запасной вариант).
// Кадры анимации рисуются в headless Chrome через js/splash-coin.js (нужен установленный Chrome),
// сборка GIF (палитра, LZW, дельта-кадры) и PNG — на Node без внешних библиотек.
// Запуск: node tools/gen-og.mjs  (путь к Chrome можно задать в CHROME_PATH)

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePNG, encodePNG, resample, blendOver, fillGradient } from './gen-icons.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICONS_DIR = path.join(ROOT, 'icons');
const OUT_GIF = path.join(ICONS_DIR, 'og-preview.gif');
const OUT_PNG = path.join(ICONS_DIR, 'og-preview.png');

const GIF_SIZE = 480; // сторона квадратного превью (кадры рисуются 640×640 и уменьшаются)
const FRAME_STEP_MS = 50; // 20 кадров/с во время вращения
const HOLD_MS = 1000; // пауза на последнем кадре перед повтором

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ----------------------------- Chrome + кадры ----------------------------- */

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Chrome не найден: укажите путь в переменной окружения CHROME_PATH');
  return found;
}

const RENDER_HTML = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>og render</title></head><body>
<script type="module">
import { drawCoinFrame, splashSpinAngle, SPLASH_SPIN_MS } from './js/splash-coin.js';

const SIZE = ${GIF_SIZE};
const load = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Не удалось загрузить ' + src));
  img.src = src;
});

const src = document.createElement('canvas');
src.width = 640;
src.height = 640;
const srcCtx = src.getContext('2d');
const out = document.createElement('canvas');
out.width = SIZE;
out.height = SIZE;
const outCtx = out.getContext('2d');
outCtx.imageSmoothingEnabled = true;
outCtx.imageSmoothingQuality = 'high';

Promise.all([load('./icons/splash/bg.jpg'), load('./icons/splash/coin.png')])
  .then(([bg, coin]) => {
    window.__ogSpinMs = SPLASH_SPIN_MS;
    window.__ogFrame = (elapsed) => {
      drawCoinFrame(srcCtx, bg, coin, splashSpinAngle(elapsed));
      outCtx.clearRect(0, 0, SIZE, SIZE);
      outCtx.drawImage(src, 0, 0, SIZE, SIZE);
      return out.toDataURL('image/png');
    };
    window.__ogReady = true;
  })
  .catch((err) => {
    window.__ogError = String((err && err.message) || err);
  });
</script></body></html>`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

async function waitForDevToolsPort(userDir, chrome) {
  const file = path.join(userDir, 'DevToolsActivePort');
  for (let i = 0; i < 150; i += 1) {
    if (fs.existsSync(file)) {
      const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
      const port = Number(lines[0]);
      if (port > 0) return port;
    }
    if (chrome.exitCode !== null) throw new Error('Chrome завершился до запуска отладки');
    await sleep(100);
  }
  throw new Error('Chrome не запустил DevTools вовремя');
}

async function renderFrames() {
  const server = http.createServer((req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pathname === '/__og_render.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(RENDER_HTML);
        return;
      }
      const file = path.resolve(ROOT, `.${pathname}`);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(file).pipe(res);
    } catch {
      res.writeHead(500);
      res.end('error');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const serverPort = server.address().port;

  let chrome = null;
  let userDir = null;
  let ws = null;
  try {
    userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gympay-og-'));
    chrome = spawn(
      findChrome(),
      [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${userDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-gpu',
        '--hide-scrollbars',
        '--mute-audio',
        'about:blank',
      ],
      { stdio: 'ignore' },
    );
    const devPort = await waitForDevToolsPort(userDir, chrome);
    const list = await (await fetch(`http://127.0.0.1:${devPort}/json/list`)).json();
    const page = list.find((t) => t.type === 'page');
    if (!page) throw new Error('В Chrome не найдена вкладка для отрисовки');

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', () => reject(new Error('Не удалось подключиться к Chrome')));
    });
    let msgId = 0;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (!m.id) return;
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.error) p.reject(new Error(JSON.stringify(m.error)));
      else p.resolve(m.result);
    });
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++msgId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'ошибка в странице');
      }
      return r.result.value;
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: `http://127.0.0.1:${serverPort}/__og_render.html` });

    const started = Date.now();
    for (;;) {
      let st = null;
      try {
        st = await evaluate('({ ready: Boolean(window.__ogReady), error: window.__ogError || null })');
      } catch {
        // страница ещё загружается
      }
      if (st && st.error) throw new Error('Ошибка отрисовки кадров: ' + st.error);
      if (st && st.ready) break;
      if (Date.now() - started > 15000) throw new Error('Страница отрисовки не загрузилась вовремя');
      await sleep(80);
    }

    const spinMs = Number(await evaluate('window.__ogSpinMs')) || 1950;
    const times = [];
    for (let t = 0; t <= spinMs + 0.001; t += FRAME_STEP_MS) times.push(Math.round(t));
    if (times[times.length - 1] !== spinMs) times.push(spinMs);

    const frames = [];
    for (const t of times) {
      const dataUrl = await evaluate(`window.__ogFrame(${t})`);
      const comma = dataUrl.indexOf(',');
      const png = Buffer.from(dataUrl.slice(comma + 1), 'base64');
      frames.push(decodePNG(png));
    }
    return frames;
  } finally {
    try {
      if (ws) ws.close();
    } catch {
      /* ignore */
    }
    try {
      if (chrome) chrome.kill();
    } catch {
      /* ignore */
    }
    await new Promise((resolve) => server.close(resolve));
    await sleep(200);
    if (userDir) {
      try {
        fs.rmSync(userDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {
        /* ignore */
      }
    }
  }
}

/* -------------------------- Палитра (медианное сечение) -------------------------- */

function boxStats(box) {
  let rMin = 255;
  let rMax = 0;
  let gMin = 255;
  let gMax = 0;
  let bMin = 255;
  let bMax = 0;
  let count = 0;
  for (const c of box.colors) {
    if (c.r < rMin) rMin = c.r;
    if (c.r > rMax) rMax = c.r;
    if (c.g < gMin) gMin = c.g;
    if (c.g > gMax) gMax = c.g;
    if (c.b < bMin) bMin = c.b;
    if (c.b > bMax) bMax = c.b;
    count += c.count;
  }
  return { rMin, rMax, gMin, gMax, bMin, bMax, count };
}

function makeBox(colors) {
  const box = { colors };
  Object.assign(box, boxStats(box));
  return box;
}

function buildPalette(frames, maxColors) {
  const bits = 5;
  const shift = 8 - bits;
  const side = 1 << bits;
  const hist = new Float64Array(side * side * side);
  for (const frame of frames) {
    const d = frame.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] >> shift;
      const g = d[i + 1] >> shift;
      const b = d[i + 2] >> shift;
      hist[(r << (bits * 2)) | (g << bits) | b] += 1;
    }
  }
  const colors = [];
  const half = 1 << (shift - 1);
  for (let idx = 0; idx < hist.length; idx += 1) {
    const count = hist[idx];
    if (!count) continue;
    const r = (idx >> (bits * 2)) & (side - 1);
    const g = (idx >> bits) & (side - 1);
    const b = idx & (side - 1);
    colors.push({
      r: Math.min(255, (r << shift) + half),
      g: Math.min(255, (g << shift) + half),
      b: Math.min(255, (b << shift) + half),
      count,
    });
  }

  let boxes = [makeBox(colors)];
  while (boxes.length < maxColors) {
    let best = -1;
    let bestScore = 0;
    for (let i = 0; i < boxes.length; i += 1) {
      const box = boxes[i];
      if (box.colors.length < 2) continue;
      const range = Math.max(box.rMax - box.rMin, box.gMax - box.gMin, box.bMax - box.bMin);
      const score = range * Math.log2(box.count + 2);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) break;
    const box = boxes[best];
    const rRange = box.rMax - box.rMin;
    const gRange = box.gMax - box.gMin;
    const bRange = box.bMax - box.bMin;
    const channel = rRange >= gRange && rRange >= bRange ? 'r' : gRange >= bRange ? 'g' : 'b';
    const sorted = [...box.colors].sort((a, b) => a[channel] - b[channel]);
    const halfCount = box.count / 2;
    let acc = 0;
    let split = 1;
    for (let i = 0; i < sorted.length - 1; i += 1) {
      acc += sorted[i].count;
      split = i + 1;
      if (acc >= halfCount) break;
    }
    const left = makeBox(sorted.slice(0, split));
    const right = makeBox(sorted.slice(split));
    boxes.splice(best, 1, left, right);
  }

  return boxes.map((box) => ({
    r: Math.max(0, Math.min(255, Math.round(box.colors.reduce((s, c) => s + c.r * c.count, 0) / box.count))),
    g: Math.max(0, Math.min(255, Math.round(box.colors.reduce((s, c) => s + c.g * c.count, 0) / box.count))),
    b: Math.max(0, Math.min(255, Math.round(box.colors.reduce((s, c) => s + c.b * c.count, 0) / box.count))),
  }));
}

function nearestColorIndex(r, g, b, palette) {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < palette.length; i += 1) {
    const p = palette[i];
    const dr = r - p.r;
    const dg = g - p.g;
    const db = b - p.b;
    const dist = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
      if (dist === 0) break;
    }
  }
  return best;
}

/* ------------------------------ GIF-кодирование ------------------------------ */

function lzwEncode(indices, minCodeSize) {
  const bytes = [];
  let bitBuf = 0;
  let bitCount = 0;
  const emit = (code, size) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      bytes.push(bitBuf & 0xff);
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  let nextCode = endCode + 1;
  let codeSize = minCodeSize + 1;
  let dict = new Map();

  emit(clearCode, codeSize);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i += 1) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    emit(prefix, codeSize);
    if (nextCode < 4096) {
      dict.set(key, nextCode);
      nextCode += 1;
      if (nextCode > 1 << codeSize && codeSize < 12) codeSize += 1;
    } else {
      emit(clearCode, codeSize);
      dict = new Map();
      nextCode = endCode + 1;
      codeSize = minCodeSize + 1;
    }
    prefix = k;
  }
  emit(prefix, codeSize);
  emit(endCode, codeSize);
  if (bitCount > 0) bytes.push(bitBuf & 0xff);
  return Buffer.from(bytes);
}

function toSubBlocks(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 255) {
    const chunk = bytes.subarray(i, i + 255);
    parts.push(Buffer.from([chunk.length]), chunk);
  }
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}

function encodeGIF(width, height, frames) {
  const parts = [];
  parts.push(Buffer.from('GIF89a', 'ascii'));

  const lsd = Buffer.alloc(7);
  lsd.writeUInt16LE(width, 0);
  lsd.writeUInt16LE(height, 2);
  lsd[4] = 0xf7; // глобальная палитра, 256 цветов (2^(7+1))
  lsd[5] = 0;
  lsd[6] = 0;
  parts.push(lsd);

  // NETSCAPE2.0 — бесконечный цикл
  parts.push(
    Buffer.from([0x21, 0xff, 0x0b]),
    Buffer.from('NETSCAPE2.0', 'ascii'),
    Buffer.from([0x03, 0x01, 0x00, 0x00, 0x00]),
  );

  for (const frame of frames) {
    const gce = Buffer.alloc(8);
    gce[0] = 0x21;
    gce[1] = 0xf9;
    gce[2] = 0x04;
    // disposal = 1 (оставить кадр), прозрачность — для дельта-кадров
    gce[3] = (1 << 2) | (frame.transparent ? 1 : 0);
    gce.writeUInt16LE(frame.delayCs, 4);
    gce[6] = frame.transparent ? 255 : 0;
    gce[7] = 0;
    parts.push(gce);

    const desc = Buffer.alloc(10);
    desc[0] = 0x2c;
    desc.writeUInt16LE(frame.left, 1);
    desc.writeUInt16LE(frame.top, 3);
    desc.writeUInt16LE(frame.width, 5);
    desc.writeUInt16LE(frame.height, 7);
    desc[9] = 0; // без локальной палитры, без чересстрочности
    parts.push(desc);

    parts.push(Buffer.from([8]));
    const lzw = lzwEncode(frame.indices, 8);
    parts.push(toSubBlocks(lzw));
  }

  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

function buildAnimatedGif(frames) {
  const width = frames[0].width;
  const height = frames[0].height;
  const palette = buildPalette(frames, 255);
  while (palette.length < 255) palette.push({ ...palette[palette.length - 1] });

  const gct = Buffer.alloc(256 * 3);
  for (let i = 0; i < 255; i += 1) {
    gct[i * 3] = palette[i].r;
    gct[i * 3 + 1] = palette[i].g;
    gct[i * 3 + 2] = palette[i].b;
  }
  gct[255 * 3] = 0;
  gct[255 * 3 + 1] = 0;
  gct[255 * 3 + 2] = 0;

  const cache = new Map();
  const mapColor = (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    let idx = cache.get(key);
    if (idx === undefined) {
      idx = nearestColorIndex(r, g, b, palette);
      cache.set(key, idx);
    }
    return idx;
  };

  const baseDelayCs = Math.round(FRAME_STEP_MS / 10);
  const gifFrames = [];
  let prev = null;

  for (let fi = 0; fi < frames.length; fi += 1) {
    const frame = frames[fi];
    const data = frame.data;
    let left = 0;
    let top = 0;
    let right = width - 1;
    let bottom = height - 1;

    if (prev) {
      let minX = width;
      let minY = height;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const o = (y * width + x) * 4;
          if (data[o] !== prev[o] || data[o + 1] !== prev[o + 1] || data[o + 2] !== prev[o + 2]) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < 0) {
        // Кадр совпал с предыдущим — просто продлеваем его показ.
        if (gifFrames.length) gifFrames[gifFrames.length - 1].delayCs += baseDelayCs;
        continue;
      }
      left = Math.max(0, minX - 1);
      top = Math.max(0, minY - 1);
      right = Math.min(width - 1, maxX + 1);
      bottom = Math.min(height - 1, maxY + 1);
    }

    const w = right - left + 1;
    const h = bottom - top + 1;
    const indices = new Uint8Array(w * h);
    for (let y = 0; y < h; y += 1) {
      const sy = top + y;
      for (let x = 0; x < w; x += 1) {
        const sx = left + x;
        const o = (sy * width + sx) * 4;
        const p = y * w + x;
        if (prev && data[o] === prev[o] && data[o + 1] === prev[o + 1] && data[o + 2] === prev[o + 2]) {
          indices[p] = 255;
        } else {
          indices[p] = mapColor(data[o], data[o + 1], data[o + 2]);
        }
      }
    }
    gifFrames.push({
      left,
      top,
      width: w,
      height: h,
      indices,
      delayCs: baseDelayCs,
      transparent: Boolean(prev),
    });
    prev = data;
  }

  if (gifFrames.length) gifFrames[gifFrames.length - 1].delayCs += Math.round(HOLD_MS / 10);

  const gif = encodeGIF(width, height, gifFrames);
  // Вставляем глобальную палитру сразу после Logical Screen Descriptor (13 байт).
  const header = gif.subarray(0, 13);
  const rest = gif.subarray(13);
  return { gif: Buffer.concat([header, gct, rest]), frameCount: gifFrames.length };
}

/* ------------------------------ Статичная карточка ------------------------------ */

function addGlow(img, cx, cy, radius, rgb, strength) {
  for (let y = 0; y < img.height; y += 1) {
    for (let x = 0; x < img.width; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= radius) continue;
      const t = 1 - d / radius;
      const a = strength * t * t;
      const o = (y * img.width + x) * 4;
      img.data[o] = Math.min(255, Math.round(img.data[o] + rgb[0] * a));
      img.data[o + 1] = Math.min(255, Math.round(img.data[o + 1] + rgb[1] * a));
      img.data[o + 2] = Math.min(255, Math.round(img.data[o + 2] + rgb[2] * a));
    }
  }
}

function buildStaticCard() {
  const width = 1200;
  const height = 630;
  const card = { width, height, data: Buffer.alloc(width * height * 4) };
  fillGradient(card, [44, 59, 86], [4, 6, 10]);
  addGlow(card, width / 2, height / 2, 390, [255, 100, 0], 0.3);
  const master = decodePNG(path.join(ICONS_DIR, 'logo-source.png'));
  const logoSize = 360;
  const logo = resample(master, logoSize, logoSize);
  blendOver(card, logo, Math.round((width - logoSize) / 2), Math.round((height - logoSize) / 2));
  return encodePNG(width, height, card.data);
}

/* ---------------------------------- Запуск ---------------------------------- */

const frames = await renderFrames();
console.log(`кадров: ${frames.length}, размер кадра: ${frames[0].width}×${frames[0].height}`);

const { gif, frameCount } = buildAnimatedGif(frames);
fs.writeFileSync(OUT_GIF, gif);
console.log(`og-preview.gif: ${GIF_SIZE}×${GIF_SIZE}, кадров ${frameCount}, ${(gif.length / 1024).toFixed(1)} КБ`);

const png = buildStaticCard();
fs.writeFileSync(OUT_PNG, png);
console.log(`og-preview.png: 1200×630, ${(png.length / 1024).toFixed(1)} КБ`);
