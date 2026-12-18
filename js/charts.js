// Отрисовка SVG-диаграмм: «Деньги» (оплачено выше нуля, не оплачено ниже нуля)
// и «Тренировки» (количество отмеченных тренировок по датам). Без внешних библиотек.
// Цвета задаются CSS-переменными через классы, поэтому переключение темы не требует перерисовки.

import { MONTHS_SHORT, formatCompact, formatDateShort, parseMonthKey } from './logic.js';

const NS = 'http://www.w3.org/2000/svg';
const CHART_HEIGHT = 256;
const PAD = { top: 28, right: 6, bottom: 56, left: 46 };
const MIN_SLOT = 46;
const MIN_SLOT_DATE = 44;

function el(tag, attrs = {}, text) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

function r2(v) {
  return Math.round(v * 100) / 100;
}

function roundedTopPath(x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  return [
    `M${r2(x)},${r2(y + h)}`,
    `L${r2(x)},${r2(y + rr)}`,
    `Q${r2(x)},${r2(y)} ${r2(x + rr)},${r2(y)}`,
    `L${r2(x + w - rr)},${r2(y)}`,
    `Q${r2(x + w)},${r2(y)} ${r2(x + w)},${r2(y + rr)}`,
    `L${r2(x + w)},${r2(y + h)}`,
    'Z',
  ].join(' ');
}

function roundedBottomPath(x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  return [
    `M${r2(x)},${r2(y)}`,
    `L${r2(x)},${r2(y + h - rr)}`,
    `Q${r2(x)},${r2(y + h)} ${r2(x + rr)},${r2(y + h)}`,
    `L${r2(x + w - rr)},${r2(y + h)}`,
    `Q${r2(x + w)},${r2(y + h)} ${r2(x + w)},${r2(y + h - rr)}`,
    `L${r2(x + w)},${r2(y)}`,
    'Z',
  ].join(' ');
}

/** Красивый масштаб оси Y: целые «хорошие» шаги, верх >= maxValue. */
export function niceScale(maxValue, targetTicks = 4) {
  if (!(maxValue > 0)) return { step: 1, top: 4, ticks: [0, 1, 2, 3, 4] };
  const rawStep = maxValue / targetTicks;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  let f;
  if (norm <= 1) f = 1;
  else if (norm <= 2) f = 2;
  else if (norm <= 2.5) f = 2.5;
  else if (norm <= 5) f = 5;
  else f = 10;
  const step = f * mag;
  const n = Math.max(1, Math.ceil(maxValue / step - 1e-9));
  const top = r2(step * n);
  const ticks = [];
  for (let i = 0; i <= n; i += 1) ticks.push(r2(step * i));
  return { step, top, ticks };
}

/** Масштаб для целых количеств (тренировок): шаг оси — целое число >= 1. */
export function niceCountScale(maxValue, targetTicks = 4) {
  const max = Math.max(0, Math.ceil(Number(maxValue) || 0));
  if (max <= 0) return { step: 1, top: 4, ticks: [0, 1, 2, 3, 4] };
  const raw = max / targetTicks;
  let step = Math.max(1, Math.ceil(raw - 1e-9));
  const mag = Math.pow(10, Math.floor(Math.log10(step)));
  const norm = step / mag;
  let f;
  if (norm <= 1) f = 1;
  else if (norm <= 2) f = 2;
  else if (norm <= 5) f = 5;
  else f = 10;
  step = Math.max(1, f * mag);
  const n = Math.max(1, Math.ceil(max / step - 1e-9));
  const top = step * n;
  const ticks = [];
  for (let i = 0; i <= n; i += 1) ticks.push(i * step);
  return { step, top, ticks };
}

export function monthTitle(key) {
  const { y, m } = parseMonthKey(key);
  return `${MONTHS_SHORT[m - 1]} ${y}`;
}

function axisHostOf(container) {
  const prev = container.previousElementSibling;
  return prev && prev.classList.contains('chart-axis') ? prev : null;
}

/** Очищает диаграмму: и прокручиваемую область, и закреплённую ось Y. */
export function clearChart(container) {
  container.replaceChildren();
  const axisHost = axisHostOf(container);
  if (axisHost) axisHost.replaceChildren();
}

function renderFixedAxis(axisHost, ticks, yOf, height) {
  if (!axisHost) return;
  const axisSvg = el('svg', {
    class: 'chart-axis-svg',
    width: PAD.left,
    height,
    viewBox: `0 0 ${PAD.left} ${height}`,
    'aria-hidden': 'true',
  });
  for (const tick of ticks) {
    axisSvg.append(
      el(
        'text',
        { class: 'axis-label', x: PAD.left - 8, y: r2(yOf(tick) + 3), 'text-anchor': 'end' },
        formatCompact(tick),
      ),
    );
  }
  axisHost.append(axisSvg);
}

function bindSelection(svg, groups, items, onSelect) {
  if (!onSelect) return;
  svg.addEventListener('click', (event) => {
    const target = event.target;
    const group = target && target.closest ? target.closest('.bar-group') : null;
    if (!group) return;
    const idx = Number(group.dataset.idx);
    svg.classList.add('has-selection');
    for (const g of groups) g.classList.toggle('selected', g === group);
    onSelect(idx, items[idx]);
  });
  svg.classList.add('is-interactive');
}

/**
 * Диаграмма «Деньги»: оплаченные суммы — вверх от нуля (акцентный цвет),
 * неоплаченные — вниз от нуля (красный). Ось Y закреплена в .chart-axis.
 * options: months (computeMoneyRange().months), scrollToData, onSelect(idx, month), ariaLabel.
 */
export function renderMoneyChart(container, options) {
  const { months, scrollToData = false, onSelect = null, ariaLabel = '' } = options;
  clearChart(container);
  if (!months.length) return;

  const axisHost = axisHostOf(container);
  const avail = Math.max(container.clientWidth || 0, 260);
  const slot = Math.max(MIN_SLOT, Math.floor((avail - PAD.left - PAD.right) / months.length));
  const plotW = slot * months.length;
  const W = PAD.left + plotW + PAD.right;
  const plotTop = PAD.top;
  const plotBottom = CHART_HEIGHT - PAD.bottom;
  const plotH = plotBottom - plotTop;
  const barW = Math.min(30, Math.max(14, Math.round(slot * 0.5)));

  const maxPaid = months.reduce((acc, m) => Math.max(acc, m.paid), 0);
  const maxUnpaid = months.reduce((acc, m) => Math.max(acc, m.unpaid), 0);
  const maxValue = Math.max(maxPaid, maxUnpaid);
  if (!(maxValue > 0)) return;

  const { step } = niceScale(maxValue, 3);
  const posTop = maxPaid > 0 ? r2(step * Math.ceil(maxPaid / step - 1e-9)) : 0;
  const negTop = maxUnpaid > 0 ? r2(step * Math.ceil(maxUnpaid / step - 1e-9)) : 0;
  const span = posTop + negTop;
  const unitH = plotH / span;
  const zeroY = plotTop + posTop * unitH;
  const yOf = (v) => zeroY - v * unitH;

  const nTicks = Math.round(span / step);
  const ticks = [];
  for (let i = -Math.round(negTop / step); i <= nTicks - Math.round(negTop / step); i += 1) {
    ticks.push(r2(i * step));
  }

  renderFixedAxis(axisHost, ticks, yOf, CHART_HEIGHT);

  const svg = el('svg', {
    class: 'chart-svg chart-money',
    width: W,
    height: CHART_HEIGHT,
    viewBox: `0 0 ${W} ${CHART_HEIGHT}`,
    role: 'img',
    'aria-label': ariaLabel,
  });

  const grid = el('g', { class: 'chart-grid' });
  for (const tick of ticks) {
    const y = r2(yOf(tick));
    grid.append(
      el('line', {
        class: tick === 0 ? 'axis-line axis-zero' : 'grid-line',
        x1: PAD.left,
        x2: PAD.left + plotW,
        y1: y,
        y2: y,
      }),
    );
    if (!axisHost) {
      grid.append(
        el(
          'text',
          { class: 'axis-label', x: PAD.left - 6, y: r2(y + 3), 'text-anchor': 'end' },
          formatCompact(tick),
        ),
      );
    }
  }
  svg.append(grid);

  const groups = [];
  months.forEach((m, i) => {
    const cx = PAD.left + slot * (i + 0.5);
    const x = r2(cx - barW / 2);
    const g = el('g', { class: 'bar-group', 'data-idx': i, style: 'cursor:pointer' });

    g.append(
      el('rect', {
        class: 'bar-hit',
        x: r2(PAD.left + slot * i),
        y: 0,
        width: slot,
        height: CHART_HEIGHT,
        fill: 'transparent',
      }),
    );

    if (m.paid > 0) {
      const h = m.paid * unitH;
      const yTop = zeroY - h;
      g.append(el('path', { class: 'bar fill-paid', d: roundedTopPath(x, yTop, barW, h, 4) }));
      g.append(
        el(
          'text',
          { class: 'bar-value', x: r2(cx), y: r2(yTop - 6), 'text-anchor': 'middle' },
          formatCompact(m.paid),
        ),
      );
    }

    if (m.unpaid > 0) {
      const h = m.unpaid * unitH;
      const yBot = zeroY + h;
      g.append(el('path', { class: 'bar fill-unpaid', d: roundedBottomPath(x, zeroY, barW, h, 4) }));
      g.append(
        el(
          'text',
          { class: 'bar-value bar-value-neg', x: r2(cx), y: r2(yBot + 12), 'text-anchor': 'middle' },
          `−${formatCompact(m.unpaid)}`,
        ),
      );
    }

    const { y: year, m: monthNum } = parseMonthKey(m.key);
    g.append(
      el(
        'text',
        { class: 'axis-x', x: r2(cx), y: plotBottom + 24, 'text-anchor': 'middle' },
        MONTHS_SHORT[monthNum - 1],
      ),
    );
    g.append(
      el(
        'text',
        { class: 'axis-x axis-year', x: r2(cx), y: plotBottom + 36, 'text-anchor': 'middle' },
        String(year),
      ),
    );

    groups.push(g);
    svg.append(g);
  });

  bindSelection(svg, groups, months, onSelect);
  container.append(svg);

  if (scrollToData) {
    let lastIdx = -1;
    for (let i = months.length - 1; i >= 0; i -= 1) {
      if (months[i].paid > 0 || months[i].unpaid > 0) {
        lastIdx = i;
        break;
      }
    }
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    if (lastIdx >= 0) {
      const target = PAD.left + slot * (lastIdx + 1) + PAD.right - container.clientWidth;
      container.scrollLeft = Math.max(0, Math.min(maxScroll, target));
    } else {
      container.scrollLeft = 0;
    }
  }
}

/**
 * Диаграмма «Тренировки»: столбцы по датам, высота — количество отмеченных тренировок.
 * options: dates (computeTrainingsByDates().dates), scrollToData, onSelect(idx, item), ariaLabel.
 */
export function renderTrainingsChart(container, options) {
  const { dates, scrollToData = false, onSelect = null, ariaLabel = '' } = options;
  clearChart(container);
  if (!dates.length) return;

  const axisHost = axisHostOf(container);
  const avail = Math.max(container.clientWidth || 0, 260);
  const slot = Math.max(MIN_SLOT_DATE, Math.floor((avail - PAD.left - PAD.right) / dates.length));
  const plotW = slot * dates.length;
  const W = PAD.left + plotW + PAD.right;
  const plotTop = PAD.top;
  const plotBottom = CHART_HEIGHT - PAD.bottom;
  const plotH = plotBottom - plotTop;
  const barW = Math.min(26, Math.max(12, Math.round(slot * 0.42)));

  const maxCount = dates.reduce((acc, d) => Math.max(acc, d.count), 0);
  if (!(maxCount > 0)) return;
  const { top, ticks } = niceCountScale(maxCount, 4);
  const yOf = (v) => plotBottom - (v / top) * plotH;

  renderFixedAxis(axisHost, ticks, yOf, CHART_HEIGHT);

  const svg = el('svg', {
    class: 'chart-svg chart-trainings',
    width: W,
    height: CHART_HEIGHT,
    viewBox: `0 0 ${W} ${CHART_HEIGHT}`,
    role: 'img',
    'aria-label': ariaLabel,
  });

  const grid = el('g', { class: 'chart-grid' });
  for (const tick of ticks) {
    const y = r2(yOf(tick));
    grid.append(
      el('line', {
        class: tick === 0 ? 'axis-line' : 'grid-line',
        x1: PAD.left,
        x2: PAD.left + plotW,
        y1: y,
        y2: y,
      }),
    );
    if (!axisHost) {
      grid.append(
        el('text', { class: 'axis-label', x: PAD.left - 6, y: r2(y + 3), 'text-anchor': 'end' }, String(tick)),
      );
    }
  }
  svg.append(grid);

  const groups = [];
  dates.forEach((d, i) => {
    const cx = PAD.left + slot * (i + 0.5);
    const x = r2(cx - barW / 2);
    const g = el('g', { class: 'bar-group', 'data-idx': i, style: 'cursor:pointer' });

    g.append(
      el('rect', {
        class: 'bar-hit',
        x: r2(PAD.left + slot * i),
        y: 0,
        width: slot,
        height: CHART_HEIGHT,
        fill: 'transparent',
      }),
    );

    const yTop = yOf(d.count);
    const h = Math.max(0, plotBottom - yTop);
    if (d.count > 0 && h > 0) {
      g.append(el('path', { class: 'bar fill-training', d: roundedTopPath(x, yTop, barW, h, 4) }));
      g.append(
        el(
          'text',
          { class: 'bar-value', x: r2(cx), y: r2(yTop - 6), 'text-anchor': 'middle' },
          String(d.count),
        ),
      );
    }

    g.append(
      el(
        'text',
        { class: 'axis-x axis-x-date', x: r2(cx), y: plotBottom + 24, 'text-anchor': 'middle' },
        formatDateShort(d.date),
      ),
    );

    groups.push(g);
    svg.append(g);
  });

  bindSelection(svg, groups, dates, onSelect);
  container.append(svg);

  if (scrollToData) {
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    container.scrollLeft = maxScroll;
  }
}
