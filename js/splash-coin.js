// Анимация монеты на сплэше: 4 полных оборота с замедлением и остановкой лицом вперёд.
// Рисуется на Canvas 2D из двух слоёв: фон с гантелью (icons/splash/bg.jpg)
// и монета (icons/splash/coin.png). Без видео и внешних библиотек.

export const SPLASH_SPIN_TURNS = 4;
export const SPLASH_SPIN_MS = 1950;

export const COIN_FRAME_SIZE = 640;
export const COIN_CENTER = 320;
export const COIN_RADIUS = 138;
export const COIN_THICKNESS = 30;

const TWO_PI = Math.PI * 2;

/** Плавное замедление к концу: старт быстрый, финал мягкий. */
export function easeOutCubic(p) {
  const t = Math.max(0, Math.min(1, p));
  return 1 - Math.pow(1 - t, 3);
}

/** Угол поворота монеты (радианы) для прошедшего времени. Ровно 4 оборота в конце. */
export function splashSpinAngle(elapsed, duration = SPLASH_SPIN_MS, turns = SPLASH_SPIN_TURNS) {
  if (!(duration > 0) || elapsed <= 0) return 0;
  if (elapsed >= duration) return turns * TWO_PI;
  return turns * TWO_PI * easeOutCubic(elapsed / duration);
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawEdgeRidges(ctx, left, right, cy, R, alpha) {
  if (right - left < 1.5 || alpha <= 0.005) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#3a1502';
  ctx.lineWidth = 1.4;
  for (let y = cy - R + 8; y < cy + R - 4; y += 9) {
    ctx.beginPath();
    ctx.moveTo(left + 0.5, y);
    ctx.lineTo(right - 0.5, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Отрисовать один кадр анимации.
 * @param {CanvasRenderingContext2D} ctx
 * @param {CanvasImageSource} bg слой фона 640×640
 * @param {CanvasImageSource} coin слой монеты (2R×2R)
 * @param {number} angle угол поворота вокруг вертикальной оси, радианы
 */
export function drawCoinFrame(ctx, bg, coin, angle) {
  const size = COIN_FRAME_SIZE;
  const cx = COIN_CENTER;
  const cy = COIN_CENTER;
  const R = COIN_RADIUS;
  const T = COIN_THICKNESS;

  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(bg, 0, 0, size, size);

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const ac = Math.abs(cos);
  const as = Math.abs(sin);
  const rx = R * ac;
  const shift = (T / 2) * sin;
  const c1 = cx - shift;
  const c2 = cx + shift;
  const faceX = cos >= 0 ? c2 : c1;
  const left = Math.min(c1 - rx, c2 - rx);
  const right = Math.max(c1 + rx, c2 + rx);
  const width = right - left;

  // Мягкое золотистое свечение под монетой (слабее к ребру)
  ctx.save();
  const glow = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R * 1.32);
  glow.addColorStop(0, `rgba(255, 122, 24, ${0.18 * Math.pow(ac, 0.8)})`);
  glow.addColorStop(1, 'rgba(255, 122, 24, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.32, 0, TWO_PI);
  ctx.fill();
  ctx.restore();

  // Торец монеты — силуэт цилиндра (два эллипса + полоса между ними)
  const edgeGrad = ctx.createLinearGradient(left, 0, right, 0);
  edgeGrad.addColorStop(0, '#7b3107');
  edgeGrad.addColorStop(0.18, '#e8892a');
  edgeGrad.addColorStop(0.42, '#ffc05a');
  edgeGrad.addColorStop(0.62, '#d96a16');
  edgeGrad.addColorStop(0.82, '#9a3f09');
  edgeGrad.addColorStop(1, '#ffb650');
  ctx.fillStyle = edgeGrad;
  if (rx > 0.2) {
    ctx.beginPath();
    ctx.ellipse(c1, cy, rx, R, 0, 0, TWO_PI);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(c2, cy, rx, R, 0, 0, TWO_PI);
    ctx.fill();
    ctx.fillRect(Math.min(c1, c2), cy - R, Math.abs(c2 - c1), 2 * R);
  } else {
    // Почти ребром: узкая вертикальная полоса
    roundRectPath(ctx, left, cy - R, width, 2 * R, Math.min(width / 2, T * 0.35));
    ctx.fill();
  }
  drawEdgeRidges(ctx, left, right, cy, R, 0.16 * as);

  // Лицевая сторона (при любом обороте знак ₽ читается прямо)
  if (ac > 0.006) {
    const fw = 2 * R * ac;
    ctx.drawImage(coin, faceX - fw / 2, cy - R, fw, 2 * R);

    // Лёгкое затемнение при развороте к ребру
    const shade = 0.26 * Math.pow(1 - ac, 1.6);
    if (shade > 0.004) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(faceX, cy, fw / 2, R, 0, 0, TWO_PI);
      ctx.clip();
      ctx.fillStyle = `rgba(0, 0, 0, ${shade})`;
      ctx.fillRect(faceX - fw / 2, cy - R, fw, 2 * R);
      ctx.restore();
    }

    // Узкий блик по центру на развороте
    const hi = 0.22 * Math.pow(1 - ac, 2.2) * ac;
    if (hi > 0.002) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(faceX, cy, fw / 2, R, 0, 0, TWO_PI);
      ctx.clip();
      const hg = ctx.createLinearGradient(faceX - fw / 2, 0, faceX + fw / 2, 0);
      hg.addColorStop(0, 'rgba(255, 236, 190, 0)');
      hg.addColorStop(0.5, `rgba(255, 236, 190, ${hi})`);
      hg.addColorStop(1, 'rgba(255, 236, 190, 0)');
      ctx.fillStyle = hg;
      ctx.fillRect(faceX - fw / 2, cy - R, fw, 2 * R);
      ctx.restore();
    }
  }
}
