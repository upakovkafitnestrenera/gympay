// Чистые функции без DOM: даты, суммы, форматы оплат, агрегация, резервные копии.
// Используются и приложением, и тестами (node --test).

/** Размеры блока тренировок (число тренировок). 1 — разовая тренировка. */
export const BLOCK_SIZES = [1, 2, 4, 8, 10, 12, 24];
export const DEFAULT_BLOCK = 1;

/** Приводит значение блока (число, строка, старый kind) к числу тренировок или null. */
export function normalizeBlock(value) {
  let n = null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    n = Math.trunc(value);
  } else if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase();
    const m = /^(\d{1,3})(?:\s|$)/.exec(trimmed);
    if (m) n = Number(m[1]);
    else if (trimmed === 'разовая' || trimmed === 'месяц' || trimmed === 'месяцев' || trimmed === 'month' || trimmed === 'once') n = 1;
  }
  return BLOCK_SIZES.includes(n) ? n : null;
}

/** Блок записи; если значение не распознано — 1 тренировка. */
export function blockOf(value) {
  const n = normalizeBlock(value);
  return n === null ? DEFAULT_BLOCK : n;
}

/** Слово «тренировка» в нужной форме для числа. */
export function blockWord(n) {
  const abs = Math.abs(Number(n) || 0);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'тренировок';
  if (mod10 === 1) return 'тренировка';
  if (mod10 >= 2 && mod10 <= 4) return 'тренировки';
  return 'тренировок';
}

/** Подпись блока: «1 тренировка», «4 тренировки», «8 тренировок»… */
export function blockLabel(n) {
  const b = blockOf(n);
  return `${b} ${blockWord(b)}`;
}

/* ---------------------- Форматы оплат (блок → формат) ---------------------- */

export const SERVICE_FORMATS = [
  { id: '1m', label: '1 месяц ведения', short: '1 мес.' },
  { id: '3m', label: '3 месяца ведения', short: '3 мес.' },
  { id: '6m', label: '6 месяцев ведения', short: '6 мес.' },
  { id: '1y', label: '1 год ведения', short: '1 год' },
];

export const PAYMENT_FORMATS = [
  ...BLOCK_SIZES.map((n) => ({ id: String(n), kind: 'training', block: n, label: blockLabel(n), short: String(n) })),
  ...SERVICE_FORMATS.map((f) => ({ id: f.id, kind: 'service', block: 1, label: f.label, short: f.short })),
];

export const DEFAULT_FORMAT = '1';
const FORMAT_BY_ID = new Map(PAYMENT_FORMATS.map((f) => [f.id, f]));

const SERVICE_ALIASES = new Map();
for (const f of SERVICE_FORMATS) SERVICE_ALIASES.set(f.label.toLowerCase(), f.id);
const SERVICE_SHORT_ALIASES = {
  '1 месяц': '1m', '1 мес': '1m', '1 мес ведения': '1m', 'месяц ведения': '1m',
  '3 месяца': '3m', '3 мес': '3m', '3 мес ведения': '3m',
  '6 месяцев': '6m', '6 мес': '6m', '6 мес ведения': '6m',
  '1 год': '1y', 'год ведения': '1y', '12 месяцев ведения': '1y', '12 месяцев': '1y', 'год': '1y',
};
for (const [k, v] of Object.entries(SERVICE_SHORT_ALIASES)) SERVICE_ALIASES.set(k, v);

/** Нормализует формат оплаты (id, число тренировок, старый block/kind, текстовую подпись) или null. */
export function normalizeFormat(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const n = normalizeBlock(value);
    return n === null ? null : String(n);
  }
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().toLowerCase().replace(/ё/g, 'е').replace(/\./g, '').replace(/\s+/g, ' ');
  if (!cleaned) return null;
  if (FORMAT_BY_ID.has(cleaned)) return cleaned;
  if (SERVICE_ALIASES.has(cleaned)) return SERVICE_ALIASES.get(cleaned);
  const n = normalizeBlock(cleaned);
  return n === null ? null : String(n);
}

/** Формат записи (id): из p.format, иначе из p.block/kind; по умолчанию 1 тренировка. */
export function formatOf(value) {
  if (value && typeof value === 'object') {
    const byFormat = normalizeFormat(value.format);
    if (byFormat) return byFormat;
    const byBlock = normalizeFormat(value.block !== undefined ? value.block : value.kind);
    return byBlock || DEFAULT_FORMAT;
  }
  return normalizeFormat(value) || DEFAULT_FORMAT;
}

export function formatInfo(value) {
  return FORMAT_BY_ID.get(formatOf(value)) || FORMAT_BY_ID.get(DEFAULT_FORMAT);
}

/** Ведение (месяцы/год) — не тренировочный блок. */
export function isServiceFormat(value) {
  return formatInfo(value).kind === 'service';
}

export function isTrainingFormat(value) {
  return formatInfo(value).kind === 'training';
}

export function formatLabel(value) {
  return formatInfo(value).label;
}

export function formatShortLabel(value) {
  return formatInfo(value).short;
}

/** Значение поля block для формата: число тренировок или 1 (заглушка для ведения). */
export function formatBlock(value) {
  const info = formatInfo(value);
  return info.kind === 'training' ? info.block : 1;
}

/** Заглавная первая буква у каждого слова имени (после пробела или дефиса): «иван иванов» → «Иван Иванов». */
export function capitalizeNameWords(value) {
  return String(value ?? '').replace(/(^|[\s-])([a-zа-яё])/giu, (m, sep, ch) => sep + ch.toUpperCase());
}

export const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
export const MONTHS_NOMINATIVE = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
export const MONTHS_GENITIVE = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const WEEKDAYS_FULL = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
export const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

/** Длительности события расписания в минутах. */
export const EVENT_DURATIONS = [30, 60, 90, 120, 150, 180];
export const SCHEDULE_VIEWS = ['day', 'week', 'month'];
export const SCHEDULE_DEFAULT_FROM = 7 * 60;
export const SCHEDULE_DEFAULT_TO = 23 * 60;
export const SLOT_MINUTES = 30;

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const NBSP = '\u00A0';

/* ----------------------------- Даты ----------------------------- */

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y, m) {
  if (m === 2 && isLeapYear(y)) return 29;
  return DAYS_IN_MONTH[m - 1];
}

export function makeDateStr(y, m, d) {
  return `${String(y).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
}

export function parseDateStr(s) {
  if (typeof s !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12) return null;
  if (d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

export function isValidDateStr(s) {
  return parseDateStr(s) !== null;
}

export function todayStr(now = new Date()) {
  return makeDateStr(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function monthStartStr(y, m) {
  return makeDateStr(y, m, 1);
}

export function monthEndStr(y, m) {
  return makeDateStr(y, m, daysInMonth(y, m));
}

/** Конец месяца для даты 'YYYY-MM-DD' (или null, если дата некорректна). */
export function endOfMonthOf(dateStr) {
  const p = parseDateStr(dateStr);
  return p ? monthEndStr(p.y, p.m) : null;
}

export function monthKeyOfDate(dateStr) {
  return dateStr.slice(0, 7);
}

export function makeMonthKey(y, m) {
  return `${String(y).padStart(4, '0')}-${pad2(m)}`;
}

export function isValidMonthKey(key) {
  return typeof key === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(key);
}

export function parseMonthKey(key) {
  const [y, m] = String(key).split('-').map(Number);
  return { y, m };
}

export function monthKeyLabel(key) {
  const { y, m } = parseMonthKey(key);
  return `${MONTHS_SHORT[m - 1]} ${y}`;
}

export function formatDateShort(dateStr) {
  const p = parseDateStr(dateStr);
  if (!p) return dateStr;
  return `${pad2(p.d)}.${pad2(p.m)}.${String(p.y).slice(-2)}`;
}

/** Все ключи месяцев от startKey до endKey включительно. */
export function monthsRange(startKey, endKey) {
  const s = parseMonthKey(startKey);
  const e = parseMonthKey(endKey);
  if (!s.y || !s.m || !e.y || !e.m) return [];
  const out = [];
  let y = s.y;
  let m = s.m;
  while (y < e.y || (y === e.y && m <= e.m)) {
    out.push(makeMonthKey(y, m));
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (out.length > 1200) break; // предохранитель от бесконечного цикла
  }
  return out;
}

/* --------------------- Даты: расписание и подписи --------------------- */

/** Прибавляет дни к дате 'YYYY-MM-DD' без UTC-сдвигов. */
export function addDaysStr(dateStr, days) {
  const p = parseDateStr(dateStr);
  if (!p) return dateStr;
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + Number(days || 0)));
  return makeDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Прибавляет месяцы к дате; день обрезается по длине нового месяца. */
export function addMonthsStr(dateStr, months) {
  const p = parseDateStr(dateStr);
  if (!p) return dateStr;
  const total = p.y * 12 + (p.m - 1) + Number(months || 0);
  const y = Math.floor(total / 12);
  const m = (((total % 12) + 12) % 12) + 1;
  const d = Math.min(p.d, daysInMonth(y, m));
  return makeDateStr(y, m, d);
}

/** День недели: 0 — воскресенье, 1 — понедельник, …, 6 — суббота. */
export function weekdayOfDate(dateStr) {
  const p = parseDateStr(dateStr);
  if (!p) return 0;
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
}

/** Понедельник недели, в которую входит дата. */
export function startOfWeekStr(dateStr) {
  const offset = (weekdayOfDate(dateStr) + 6) % 7;
  return addDaysStr(dateStr, -offset);
}

/** Заголовок дня: «пятница 18 декабря». */
export function formatDayHeader(dateStr) {
  const p = parseDateStr(dateStr);
  if (!p) return dateStr;
  return `${WEEKDAYS_FULL[weekdayOfDate(dateStr)]} ${p.d} ${MONTHS_GENITIVE[p.m - 1]}`;
}

/** Заголовок месяца: «декабрь 2026». */
export function formatMonthHeader(dateStr) {
  const p = parseDateStr(dateStr);
  if (!p) return dateStr;
  return `${MONTHS_NOMINATIVE[p.m - 1]} ${p.y}`;
}

/** Заголовок недели по её понедельнику: «15 – 21 декабря». */
export function formatWeekRange(startDateStr) {
  const a = parseDateStr(startDateStr);
  const endStr = addDaysStr(startDateStr, 6);
  const b = parseDateStr(endStr);
  if (!a || !b) return startDateStr;
  if (a.y !== b.y) {
    return `${a.d} ${MONTHS_GENITIVE[a.m - 1]} ${a.y} – ${b.d} ${MONTHS_GENITIVE[b.m - 1]} ${b.y}`;
  }
  if (a.m !== b.m) {
    return `${a.d} ${MONTHS_GENITIVE[a.m - 1]} – ${b.d} ${MONTHS_GENITIVE[b.m - 1]}`;
  }
  return `${a.d} – ${b.d} ${MONTHS_GENITIVE[b.m - 1]}`;
}

/** Минуты от полуночи → «ЧЧ:ММ». */
export function minutesToTime(min) {
  const v = Math.max(0, Math.trunc(Number(min) || 0));
  return `${pad2(Math.floor(v / 60))}:${pad2(v % 60)}`;
}

/** Подпись длительности события: «30 мин», «1 ч», «1,5 ч». */
export function durationLabel(min) {
  const v = Number(min) || 0;
  if (v === 30) return '30 мин';
  if (v === 60) return '1 ч';
  return `${String(v / 60).replace('.', ',')} ч`;
}

/* ----------------------------- Суммы ----------------------------- */

export function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function toCents(n) {
  return Math.round(Number(n) * 100);
}

export function fromCents(c) {
  return c / 100;
}

/**
 * Разбирает сумму из строки: "1234", "1 234,5", "1234.56".
 * Возвращает положительное число, округлённое до 2 знаков, или null.
 */
export function parseAmount(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    const r = round2(input);
    return r > 0 ? r : null;
  }
  if (typeof input !== 'string') return null;
  const s = input.trim().replace(/[\s\u00A0\u202F]/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const r = round2(n);
  return r > 0 ? r : null;
}

/** 1234.5 -> "1 234,5", 1500 -> "1 500". Без символа валюты. */
export function formatAmount(n) {
  const num = Number(n) || 0;
  const cents = Math.round(Math.abs(num) * 100);
  const int = Math.floor(cents / 100);
  const frac = cents % 100;
  const intStr = String(int).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  let out = intStr;
  if (frac) {
    const f = String(frac).padStart(2, '0').replace(/0+$/, '');
    out += `,${f}`;
  }
  return (num < 0 && cents > 0 ? '-' : '') + out;
}

/** Компактная запись для осей и подписей: 12 500 -> "12,5 тыс." */
export function formatCompact(n) {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  const scale = (x, suffix) => {
    const rounded = x >= 100 ? Math.round(x) : Math.round(x * 10) / 10;
    return `${formatAmount(rounded)}${NBSP}${suffix}`;
  };
  if (abs >= 1e9) return scale(v / 1e9, 'млрд');
  if (abs >= 1e6) return scale(v / 1e6, 'млн');
  if (abs >= 1e3) return scale(v / 1e3, 'тыс.');
  return formatAmount(v);
}

/* ----------------------------- Имена ----------------------------- */

export function nameKey(name) {
  return String(name).trim().toLowerCase().replace(/\s+/g, ' ');
}

/* --------------------------- УЧЁТ --------------------------- */

/**
 * Итоги за период [from, to] включительно.
 * total — только оплаченные. Список сгруппирован по имени (алфавит).
 */
export function computeAccounting(payments, from, to) {
  const map = new Map();
  let totalCents = 0;
  let count = 0;
  for (const p of payments) {
    if (!p || p.deleted) continue;
    if (!(p.date >= from && p.date <= to)) continue;
    count += 1;
    const key = nameKey(p.name);
    let g = map.get(key);
    if (!g) {
      g = { name: p.name.trim(), paidCents: 0, unpaidCents: 0 };
      map.set(key, g);
    }
    const c = toCents(p.amount);
    if (p.paid) {
      g.paidCents += c;
      totalCents += c;
    } else {
      g.unpaidCents += c;
    }
  }
  const groups = [...map.values()]
    .map((g) => ({
      name: g.name,
      paid: fromCents(g.paidCents),
      unpaid: fromCents(g.unpaidCents),
      paidCents: g.paidCents,
      unpaidCents: g.unpaidCents,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  return { total: fromCents(totalCents), totalCents, groups, count };
}

/* ---------------------- Тренировки и контракты ---------------------- */

/** Отметки тренировок одной оплаты (блока) по датам, затем по времени создания. */
export function marksOf(trainings, paymentId) {
  return trainings
    .filter((t) => t && !t.deleted && t.paymentId === paymentId)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return (a.createdAt - b.createdAt) || String(a.id).localeCompare(String(b.id));
    });
}

/**
 * Чистит отметки: убирает отметки без оплаты, дубли id и некорректные даты.
 * Возвращает новый массив, порядок сохраняется.
 */
export function reconcileTrainings(trainings, payments) {
  if (!Array.isArray(trainings)) return [];
  // Отметки бывают только у тренировочных форматов; ведение в тренировки не попадает.
  const payIds = new Set(
    payments.filter((p) => p && !p.deleted && isTrainingFormat(p)).map((p) => p.id),
  );
  const ids = new Set();
  const out = [];
  for (const t of trainings) {
    if (!t || typeof t !== 'object') continue;
    if (t.deleted === true) continue;
    if (!payIds.has(t.paymentId)) continue;
    if (!isValidDateStr(t.date)) continue;
    const id = typeof t.id === 'string' && t.id ? t.id : '';
    if (!id || ids.has(id)) continue;
    ids.add(id);
    out.push({
      id,
      paymentId: t.paymentId,
      date: t.date,
      createdAt: Number.isFinite(t.createdAt) ? t.createdAt : 0,
      updatedAt: Number.isFinite(t.updatedAt) ? t.updatedAt : 0,
    });
  }
  return out;
}

/**
 * Состояние контракта (оплаты-блока): сколько тренировок оплачено,
 * сколько отмечено и сколько осталось.
 */
export function contractOf(payment, trainings) {
  const format = formatOf(payment);
  const training = isTrainingFormat(format);
  const marks = training ? marksOf(trainings, payment.id) : [];
  const total = training ? formatInfo(format).block : 0;
  const done = Math.min(marks.length, total);
  return {
    payment,
    format,
    training,
    marks,
    total,
    done,
    remaining: Math.max(0, total - marks.length),
    completed: training && total > 0 && marks.length >= total,
  };
}

/** Оплаты и контракты: новые сверху (по дате оплаты, затем по времени создания). */
export function sortPaymentsNewest(payments) {
  return payments
    .filter((p) => p && !p.deleted)
    .sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if ((a.createdAt || 0) !== (b.createdAt || 0)) return (b.createdAt || 0) - (a.createdAt || 0);
    const byName = String(a.name).localeCompare(String(b.name), 'ru');
    if (byName !== 0) return byName;
    return String(a.id).localeCompare(String(b.id));
  });
}

/**
 * Контракты, сгруппированные по именам (без учёта регистра и лишних пробелов):
 * люди — по последней оплате (новые сверху), внутри имени оплаты тоже новее сверху
 * (последние ближайшие к сегодня — под именем, первые — внизу).
 */
export function contractGroups(payments, trainings) {
  const groups = [];
  const byKey = new Map();
  for (const p of sortPaymentsNewest(payments)) {
    const key = nameKey(p.name);
    let g = byKey.get(key);
    if (!g) {
      g = { key, name: String(p.name).trim(), items: [] };
      byKey.set(key, g);
      groups.push(g);
    }
    g.items.push(contractOf(p, trainings));
  }
  return groups;
}

/* ---------------------- Диаграмма «Деньги» ---------------------- */

/**
 * Диапазон по умолчанию для диаграмм: от месяца самой ранней записи (оплаты
 * или отметки тренировки) до max(текущий месяц, месяц самой поздней записи).
 * Возвращает { from, to } (ключи 'YYYY-MM') или null, если записей нет.
 */
export function monthlyRange(payments, today = todayStr(), trainings = []) {
  const items = [];
  for (const p of payments) {
    if (!p || p.deleted) continue;
    if (isValidDateStr(p.date)) items.push(p.date);
  }
  for (const t of trainings) {
    if (!t || t.deleted) continue;
    if (isValidDateStr(t.date)) items.push(t.date);
  }
  if (!items.length) return null;
  let minKey = null;
  let maxKey = null;
  for (const date of items) {
    const k = monthKeyOfDate(date);
    if (minKey === null || k < minKey) minKey = k;
    if (maxKey === null || k > maxKey) maxKey = k;
  }
  const todayKey = monthKeyOfDate(today);
  const endKey = maxKey > todayKey ? maxKey : todayKey;
  return { from: minKey, to: endKey };
}

/**
 * Данные для диаграммы «Деньги» за выбранный период месяцев (включительно):
 * оплаченные суммы (выше нуля) и неоплаченные (ниже нуля) по месяцам.
 */
export function computeMoneyRange(payments, fromKey, toKey) {
  const empty = { months: [], hasData: false, hasPaid: false, hasUnpaid: false, startKey: fromKey || null, endKey: toKey || null };
  if (!isValidMonthKey(fromKey) || !isValidMonthKey(toKey) || fromKey > toKey) return empty;
  const keys = monthsRange(fromKey, toKey);
  const byKey = new Map(
    keys.map((k) => [k, { key: k, paidCents: 0, unpaidCents: 0, paidCount: 0, unpaidCount: 0 }]),
  );
  for (const p of payments) {
    if (!p || p.deleted) continue;
    const m = byKey.get(monthKeyOfDate(p.date));
    if (!m) continue;
    const c = toCents(p.amount);
    if (p.paid) {
      m.paidCents += c;
      m.paidCount += 1;
    } else {
      m.unpaidCents += c;
      m.unpaidCount += 1;
    }
  }
  let hasPaid = false;
  let hasUnpaid = false;
  const months = keys.map((k) => {
    const m = byKey.get(k);
    if (m.paidCount) hasPaid = true;
    if (m.unpaidCount) hasUnpaid = true;
    return {
      key: k,
      paid: fromCents(m.paidCents),
      unpaid: fromCents(m.unpaidCents),
      paidCents: m.paidCents,
      unpaidCents: m.unpaidCents,
      paidCount: m.paidCount,
      unpaidCount: m.unpaidCount,
    };
  });
  return { months, hasData: hasPaid || hasUnpaid, hasPaid, hasUnpaid, startKey: fromKey, endKey: toKey };
}

/** Данные для диаграммы «Деньги» за диапазон по умолчанию (см. monthlyRange). */
export function computeMoney(payments, today = todayStr(), trainings = []) {
  const range = monthlyRange(payments, today, trainings);
  if (!range) {
    return { months: [], hasData: false, hasPaid: false, hasUnpaid: false, startKey: null, endKey: null };
  }
  return computeMoneyRange(payments, range.from, range.to);
}

/* -------------------- Диаграмма «Тренировки» -------------------- */

/**
 * Отмеченные тренировки по датам за период месяцев (включительно).
 * Возвращает { dates: [{ date, count, names }], total, hasData, startKey, endKey };
 * даты — по возрастанию; имена клиентов в каждой дате — по алфавиту, без повторов.
 */
export function computeTrainingsByDates(trainings, payments, fromKey, toKey) {
  const empty = { dates: [], total: 0, hasData: false, startKey: fromKey || null, endKey: toKey || null };
  if (!isValidMonthKey(fromKey) || !isValidMonthKey(toKey) || fromKey > toKey) return empty;
  const fromDate = `${fromKey}-01`;
  const endMonth = parseMonthKey(toKey);
  const toDate = monthEndStr(endMonth.y, endMonth.m);
  const payMap = new Map(payments.filter((p) => p && !p.deleted).map((p) => [p.id, p]));
  const byDate = new Map();
  let total = 0;
  for (const t of trainings) {
    if (!t || t.deleted) continue;
    if (!(t.date >= fromDate && t.date <= toDate)) continue;
    const p = payMap.get(t.paymentId);
    if (!p || !isTrainingFormat(p)) continue;
    let g = byDate.get(t.date);
    if (!g) {
      g = { date: t.date, count: 0, namesSet: new Set(), names: [] };
      byDate.set(t.date, g);
    }
    g.count += 1;
    total += 1;
    const displayName = String(p.name).trim();
    const key = nameKey(displayName);
    if (!g.namesSet.has(key)) {
      g.namesSet.add(key);
      g.names.push(displayName);
    }
  }
  const dates = [...byDate.values()]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((g) => ({
      date: g.date,
      count: g.count,
      names: g.names.slice().sort((a, b) => a.localeCompare(b, 'ru')),
    }));
  return { dates, total, hasData: dates.length > 0, startKey: fromKey, endKey: toKey };
}

/* ------------------- Сводка по контрактам за период ------------------- */

/**
 * Итоги за период месяцев [fromKey, toKey]:
 * оплачено всего и не оплачено всего; разбивка по размерам блоков — только
 * оплаченные записи, без нулевых строк; суммы по именам (неоплаченное отдельно).
 */
export function computeContractSummary(payments, fromKey, toKey) {
  const empty = {
    paidTotal: 0,
    unpaidTotal: 0,
    paidCents: 0,
    unpaidCents: 0,
    formats: [],
    names: [],
    count: 0,
    hasData: false,
  };
  if (!isValidMonthKey(fromKey) || !isValidMonthKey(toKey) || fromKey > toKey) return empty;
  const fromDate = `${fromKey}-01`;
  const end = parseMonthKey(toKey);
  const toDate = monthEndStr(end.y, end.m);
  const formatMap = new Map(
    PAYMENT_FORMATS.map((f) => [f.id, { format: f.id, label: f.label, cents: 0, count: 0 }]),
  );
  const nameMap = new Map();
  let paidCents = 0;
  let unpaidCents = 0;
  let count = 0;
  for (const p of payments) {
    if (!p || p.deleted) continue;
    if (!(p.date >= fromDate && p.date <= toDate)) continue;
    count += 1;
    const c = toCents(p.amount);
    const key = nameKey(p.name);
    let n = nameMap.get(key);
    if (!n) {
      n = { name: String(p.name).trim(), paidCents: 0, unpaidCents: 0 };
      nameMap.set(key, n);
    }
    if (p.paid) {
      paidCents += c;
      n.paidCents += c;
      // В разбивку по форматам попадают и тренировки, и ведение — только оплаченные.
      const fm = formatMap.get(formatOf(p));
      if (fm) {
        fm.cents += c;
        fm.count += 1;
      }
    } else {
      unpaidCents += c;
      n.unpaidCents += c;
    }
  }
  const formats = PAYMENT_FORMATS.map((f) => formatMap.get(f.id))
    .filter((f) => f.cents > 0)
    .map((f) => ({
      format: f.format,
      label: f.label,
      amount: fromCents(f.cents),
      cents: f.cents,
      count: f.count,
    }));
  const names = [...nameMap.values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
    .map((n) => ({
      name: n.name,
      paid: fromCents(n.paidCents),
      unpaid: fromCents(n.unpaidCents),
      paidCents: n.paidCents,
      unpaidCents: n.unpaidCents,
    }));
  return {
    paidTotal: fromCents(paidCents),
    unpaidTotal: fromCents(unpaidCents),
    paidCents,
    unpaidCents,
    formats,
    names,
    count,
    hasData: count > 0,
  };
}

/* --------------------------- РАСПИСАНИЕ --------------------------- */

/** Настройки расписания: вид (день/неделя/месяц) и диапазон часов. */
export function normalizeScheduleSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const view = SCHEDULE_VIEWS.includes(r.view) ? r.view : 'day';
  const roundHour = (v, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(24, Math.round(n)));
  };
  let from = roundHour(r.from, SCHEDULE_DEFAULT_FROM / 60);
  let to = roundHour(r.to, SCHEDULE_DEFAULT_TO / 60);
  if (from >= 24) from = 23;
  if (to < 1) to = 1;
  if (from >= to) {
    if (from < 23) to = from + 1;
    else from = to - 1;
  }
  return { view, from, to };
}

/** Номер дня от 1970-01-01 (UTC) — для абсолютного времени событий. */
export function dayIndex(dateStr) {
  const p = parseDateStr(dateStr);
  if (!p) return NaN;
  return Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 86400000);
}

export function eventStartAbs(ev) {
  return dayIndex(ev.date) * 1440 + ev.start;
}

export function eventEndAbs(ev) {
  return eventStartAbs(ev) + ev.duration;
}

/** Пересекаются ли два события по абсолютному времени (включая перенос на след. день). */
export function eventsOverlap(a, b) {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return false;
  return eventStartAbs(a) < eventEndAbs(b) && eventStartAbs(b) < eventEndAbs(a);
}

/** Свободен ли интервал [start, start+duration) указанной даты (с учётом чужих событий). */
export function isRangeFree(events, date, start, duration, ignoreId = null) {
  const candStart = dayIndex(date) * 1440 + start;
  const candEnd = candStart + duration;
  if (!Number.isFinite(candStart)) return true;
  for (const ev of events) {
    if (!ev || ev.deleted) continue;
    if (ignoreId && ev.id === ignoreId) continue;
    if (candStart < eventEndAbs(ev) && eventStartAbs(ev) < candEnd) return false;
  }
  return true;
}

/** Занят ли 30-минутный слот (в том числе событием, перешедшим с прошлого дня). */
export function isSlotOccupied(events, date, slotMin, ignoreId = null) {
  return !isRangeFree(events, date, slotMin, SLOT_MINUTES, ignoreId);
}

/**
 * Части событий, попадающие на указанный день (с учётом событий,
 * начавшихся накануне и перешедших через полночь).
 */
export function eventSegmentsOnDay(events, date) {
  const base = dayIndex(date) * 1440;
  if (!Number.isFinite(base)) return [];
  const out = [];
  for (const ev of events) {
    if (!ev || ev.deleted) continue;
    const s = eventStartAbs(ev);
    const e = eventEndAbs(ev);
    if (!(s < base + 1440 && e > base)) continue;
    out.push({
      event: ev,
      startMin: Math.max(0, s - base),
      endMin: Math.min(1440, e - base),
      continuesFromPrev: s < base,
      continuesToNext: e > base + 1440,
    });
  }
  out.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin || String(a.event.id).localeCompare(String(b.event.id)));
  return out;
}

/** События, начинающиеся в указанную дату, по возрастанию времени начала. */
export function eventsStartingOnDate(events, date) {
  return events
    .filter((e) => e && !e.deleted && e.date === date)
    .sort((a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id)));
}

/** Ближайший свободный 30-минутный слот начиная с fromMinutes (до 2 суток вперёд). */
export function nextFreeSlot(events, date, fromMinutes = 0) {
  let m = Math.max(0, Math.ceil(Number(fromMinutes || 0) / SLOT_MINUTES) * SLOT_MINUTES);
  let d = date;
  for (let i = 0; i < 96; i += 1) {
    if (m >= 1440) {
      d = addDaysStr(d, 1);
      m = 0;
    }
    if (isRangeFree(events, d, m, SLOT_MINUTES)) return { date: d, start: m };
    m += SLOT_MINUTES;
  }
  return null;
}

/* ----------------------------- SHA-256 ----------------------------- */

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}

/** SHA-256 строки (UTF-8) в hex. Чистый JS — работает и в браузере, и в node --test. */
export function sha256Hex(input) {
  const str = String(input);
  const bytes = [];
  for (let i = 0; i < str.length; i += 1) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
  bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);

  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64);
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = ((bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, '0')).join('');
}

/* ----------------------- Резервная копия ----------------------- */

function stampOf(raw, fallback = 0) {
  if (Number.isFinite(raw && raw.updatedAt)) return raw.updatedAt;
  if (Number.isFinite(raw && raw.createdAt)) return raw.createdAt;
  return fallback;
}

function activeBackupList(list) {
  return (Array.isArray(list) ? list : [])
    .filter((x) => x && typeof x === 'object' && x.deleted !== true)
    .map((x) => {
      const copy = { ...x };
      copy.updatedAt = stampOf(x, 0);
      return copy;
    });
}

/** Резервная копия: оплаты, отметки тренировок и события расписания (без кодов и темы). */
export function makeBackup(payments, trainings = [], events = [], now = new Date()) {
  if (events instanceof Date) {
    now = events;
    events = [];
  }
  const data = {
    app: 'gympay',
    version: 3,
    exportedAt: now.toISOString(),
    payments: activeBackupList(payments),
    trainings: activeBackupList(trainings),
    events: activeBackupList(events),
  };
  return JSON.stringify(data, null, 2);
}

/**
 * Разбирает текст резервной копии (Gym&Pay v3 и старые Money / kirill-finance).
 * Возвращает { payments, trainings, events } с нормализованными записями.
 * Некорректные элементы пропускаются; если структура файла не подходит — ошибка.
 */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Файл не является корректным JSON');
  }
  const list = Array.isArray(data) ? data : data && Array.isArray(data.payments) ? data.payments : null;
  if (!list) throw new Error('В файле нет списка оплат');
  const payments = [];
  const seenPayIds = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || raw.deleted === true) continue;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) continue;
    const amount = parseAmount(typeof raw.amount === 'number' ? raw.amount : String(raw.amount ?? ''));
    if (amount === null) continue;
    if (!isValidDateStr(raw.date)) continue;
    const id = typeof raw.id === 'string' && raw.id ? raw.id : '';
    if (id && seenPayIds.has(id)) continue;
    if (id) seenPayIds.add(id);
    const format = formatOf(raw);
    payments.push({
      id,
      name,
      amount,
      format,
      block: formatBlock(format),
      date: raw.date,
      paid: raw.paid === true,
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
      updatedAt: stampOf(raw, 0),
    });
  }
  const rawTrainings = data && !Array.isArray(data) && Array.isArray(data.trainings) ? data.trainings : [];
  const paymentById = new Map(payments.map((p) => [p.id, p]).filter(([id]) => id));
  const seenIds = new Set();
  const trainings = [];
  for (const raw of rawTrainings) {
    if (!raw || typeof raw !== 'object' || raw.deleted === true) continue;
    const paymentId = typeof raw.paymentId === 'string' ? raw.paymentId : '';
    const linkedPayment = paymentById.get(paymentId);
    if (!paymentId || !linkedPayment || !isTrainingFormat(linkedPayment)) continue;
    if (!isValidDateStr(raw.date)) continue;
    const id = typeof raw.id === 'string' && raw.id ? raw.id : '';
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    trainings.push({
      id,
      paymentId,
      date: raw.date,
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
      updatedAt: stampOf(raw, 0),
    });
  }
  const rawEvents = data && !Array.isArray(data) && Array.isArray(data.events) ? data.events : [];
  const eventIds = new Set();
  const events = [];
  for (const raw of rawEvents) {
    if (!raw || typeof raw !== 'object' || raw.deleted === true) continue;
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : '';
    if (!title || !isValidDateStr(raw.date)) continue;
    const start = Number(raw.start);
    const duration = Number(raw.duration);
    if (!Number.isInteger(start) || start < 0 || start >= 1440 || start % SLOT_MINUTES !== 0) continue;
    if (!EVENT_DURATIONS.includes(duration)) continue;
    const id = typeof raw.id === 'string' && raw.id ? raw.id : '';
    if (id && eventIds.has(id)) continue;
    if (id) eventIds.add(id);
    events.push({
      id,
      title,
      date: raw.date,
      start,
      duration,
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
      updatedAt: stampOf(raw, 0),
    });
  }
  return { payments, trainings, events };
}
