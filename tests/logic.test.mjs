import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import {
  BLOCK_SIZES,
  normalizeBlock,
  blockOf,
  blockWord,
  blockLabel,
  PAYMENT_FORMATS,
  normalizeFormat,
  formatOf,
  formatLabel,
  formatShortLabel,
  isServiceFormat,
  isTrainingFormat,
  formatBlock,
  capitalizeNameWords,
  parseAmount,
  formatAmount,
  formatCompact,
  round2,
  daysInMonth,
  makeDateStr,
  parseDateStr,
  isValidDateStr,
  todayStr,
  monthStartStr,
  monthEndStr,
  endOfMonthOf,
  monthsRange,
  monthKeyLabel,
  formatDateShort,
  computeAccounting,
  marksOf,
  contractOf,
  contractGroups,
  sortPaymentsNewest,
  reconcileTrainings,
  computeMoney,
  computeMoneyRange,
  computeTrainingsByDates,
  computeContractSummary,
  monthlyRange,
  isValidMonthKey,
  makeBackup,
  parseBackup,
  addDaysStr,
  addMonthsStr,
  weekdayOfDate,
  startOfWeekStr,
  formatDayHeader,
  formatMonthHeader,
  formatWeekRange,
  minutesToTime,
  durationLabel,
  normalizeScheduleSettings,
  dayIndex,
  eventsOverlap,
  isRangeFree,
  isSlotOccupied,
  eventSegmentsOnDay,
  eventsStartingOnDate,
  nextFreeSlot,
  sha256Hex,
} from '../js/logic.js';
import { niceScale, niceCountScale, monthTitle } from '../js/charts.js';
import {
  ACCESS_OPEN,
  ACCESS_BLOCK,
  normalizeCode,
  formatCode,
  hashCode,
  parseAccessList,
  findAccessStatus,
  findAccessName,
  firstNameFromNote,
  verifyAccessCode,
} from '../js/codes.js';

const NBSP = '\u00A0';

function pay(over = {}) {
  return {
    id: Math.random().toString(36).slice(2),
    name: 'Тест',
    amount: 100,
    block: 1,
    date: '2026-01-10',
    paid: true,
    createdAt: 1,
    ...over,
  };
}

function mark(over = {}) {
  return {
    id: Math.random().toString(36).slice(2),
    paymentId: 'p1',
    date: '2026-01-11',
    createdAt: 10,
    ...over,
  };
}

/* ----------------------------- Блоки ----------------------------- */

test('normalizeBlock: размеры блока 1/2/4/8/10/12/24 и старые значения', () => {
  assert.deepEqual(BLOCK_SIZES, [1, 2, 4, 8, 10, 12, 24]);
  for (const n of BLOCK_SIZES) {
    assert.equal(normalizeBlock(n), n);
    assert.equal(normalizeBlock(String(n)), n);
  }
  assert.equal(normalizeBlock('2 тренировки'), 2);
  assert.equal(normalizeBlock('4 тренировки'), 4);
  assert.equal(normalizeBlock(' 24 тренировки '), 24);
  assert.equal(normalizeBlock('разовая'), 1);
  assert.equal(normalizeBlock('месяц'), 1);
  assert.equal(normalizeBlock('once'), 1);
  assert.equal(normalizeBlock('month'), 1);
  assert.equal(normalizeBlock(5), null);
  assert.equal(normalizeBlock(3), null);
  assert.equal(normalizeBlock(0), null);
  assert.equal(normalizeBlock(''), null);
  assert.equal(normalizeBlock(null), null);
  assert.equal(normalizeBlock(8.7), 8);
  assert.equal(blockOf('что-то'), 1);
});

test('Форматы оплат: тренировки и ведение, подписи и разбор значений', () => {
  assert.deepEqual(
    PAYMENT_FORMATS.map((f) => f.id),
    ['1', '2', '4', '8', '10', '12', '24', '1m', '3m', '6m', '1y'],
  );
  assert.deepEqual(
    PAYMENT_FORMATS.map((f) => f.label),
    [
      '1 тренировка', '2 тренировки', '4 тренировки', '8 тренировок', '10 тренировок',
      '12 тренировок', '24 тренировки', '1 месяц ведения', '3 месяца ведения',
      '6 месяцев ведения', '1 год ведения',
    ],
  );
  assert.equal(normalizeFormat(4), '4');
  assert.equal(normalizeFormat('2'), '2');
  assert.equal(normalizeFormat('4 тренировки'), '4');
  assert.equal(normalizeFormat('1 месяц ведения'), '1m');
  assert.equal(normalizeFormat('3 месяца ведения'), '3m');
  assert.equal(normalizeFormat('6 месяцев ведения'), '6m');
  assert.equal(normalizeFormat('1 год ведения'), '1y');
  assert.equal(normalizeFormat('6 мес. ведения'), '6m');
  assert.equal(normalizeFormat('разовая'), '1');
  assert.equal(normalizeFormat('month'), '1');
  assert.equal(normalizeFormat('5'), null);
  assert.equal(normalizeFormat(''), null);
  assert.equal(normalizeFormat(null), null);

  // Старые записи без format берут его из block, новые — из format
  assert.equal(formatOf({ block: 4 }), '4');
  assert.equal(formatOf({ format: '3m', block: 1 }), '3m');
  assert.equal(formatOf({ block: 2 }), '2');
  assert.equal(formatOf({}), '1');
  assert.equal(formatLabel('4'), '4 тренировки');
  assert.equal(formatLabel('1m'), '1 месяц ведения');
  assert.equal(formatShortLabel('8'), '8');
  assert.equal(formatShortLabel('3m'), '3 мес.');
  assert.equal(formatShortLabel('1y'), '1 год');
  assert.equal(isServiceFormat('1m'), true);
  assert.equal(isServiceFormat('4'), false);
  assert.equal(isTrainingFormat({ format: '6m', block: 1 }), false);
  assert.equal(isTrainingFormat({ block: 2 }), true);
  assert.equal(formatBlock('4'), 4);
  assert.equal(formatBlock('1m'), 1);
});

test('capitalizeNameWords: заглавная буква у каждого слова имени', () => {
  assert.equal(capitalizeNameWords('иван иванов'), 'Иван Иванов');
  assert.equal(capitalizeNameWords('степан степанов'), 'Степан Степанов');
  assert.equal(capitalizeNameWords('анна-мария петрова'), 'Анна-Мария Петрова');
  assert.equal(capitalizeNameWords('Иван иванов'), 'Иван Иванов');
  assert.equal(capitalizeNameWords('  иван   петров '), '  Иван   Петров ');
  assert.equal(capitalizeNameWords('ivan petrov'), 'Ivan Petrov');
  assert.equal(capitalizeNameWords(''), '');
  assert.equal(capitalizeNameWords(null), '');
});

test('blockWord / blockLabel: правильные формы слова «тренировка»', () => {
  assert.equal(blockWord(1), 'тренировка');
  assert.equal(blockWord(2), 'тренировки');
  assert.equal(blockWord(4), 'тренировки');
  assert.equal(blockWord(5), 'тренировок');
  assert.equal(blockWord(8), 'тренировок');
  assert.equal(blockWord(10), 'тренировок');
  assert.equal(blockWord(11), 'тренировок');
  assert.equal(blockWord(12), 'тренировок');
  assert.equal(blockWord(21), 'тренировка');
  assert.equal(blockWord(24), 'тренировки');
  assert.equal(blockLabel(1), '1 тренировка');
  assert.equal(blockLabel(4), '4 тренировки');
  assert.equal(blockLabel(8), '8 тренировок');
  assert.equal(blockLabel(10), '10 тренировок');
  assert.equal(blockLabel(12), '12 тренировок');
  assert.equal(blockLabel(24), '24 тренировки');
});

/* ----------------------------- Суммы ----------------------------- */

test('parseAmount: корректные строки и числа', () => {
  assert.equal(parseAmount('1234'), 1234);
  assert.equal(parseAmount(' 1 234,5 '), 1234.5);
  assert.equal(parseAmount('1\u00A0234,56'), 1234.56);
  assert.equal(parseAmount('1234.5'), 1234.5);
  assert.equal(parseAmount('0,5'), 0.5);
  assert.equal(parseAmount('1.005'), 1.01);
  assert.equal(parseAmount(700), 700);
  assert.equal(parseAmount(12.345), 12.35);
});

test('parseAmount: некорректные значения', () => {
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('0'), null);
  assert.equal(parseAmount('0,001'), null);
  assert.equal(parseAmount('-5'), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount('1,2,3'), null);
  assert.equal(parseAmount('1 2 3,'), null);
  assert.equal(parseAmount(null), null);
  assert.equal(parseAmount(NaN), null);
  assert.equal(parseAmount(0), null);
});

test('formatAmount: пробелы между разрядами и запятая для копеек', () => {
  assert.equal(formatAmount(0), '0');
  assert.equal(formatAmount(700), '700');
  assert.equal(formatAmount(1500), `1${NBSP}500`);
  assert.equal(formatAmount(1234.5), `1${NBSP}234,5`);
  assert.equal(formatAmount(1234.56), `1${NBSP}234,56`);
  assert.equal(formatAmount(1234.05), `1${NBSP}234,05`);
  assert.equal(formatAmount(1234567.89), `1${NBSP}234${NBSP}567,89`);
  assert.equal(formatAmount(100), '100');
});

test('formatCompact: компактные подписи', () => {
  assert.equal(formatCompact(700), '700');
  assert.equal(formatCompact(1000), `1${NBSP}тыс.`);
  assert.equal(formatCompact(12500), `12,5${NBSP}тыс.`);
  assert.equal(formatCompact(120000), `120${NBSP}тыс.`);
  assert.equal(formatCompact(1500000), `1,5${NBSP}млн`);
  assert.equal(formatCompact(2000000000), `2${NBSP}млрд`);
});

test('round2 убирает хвосты плавающей точки', () => {
  assert.equal(round2(0.1 + 0.2), 0.3);
  assert.equal(round2(1.005), 1.01);
});

/* ----------------------------- Даты ----------------------------- */

test('дни месяца и конец месяца', () => {
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2026, 2), 28);
  assert.equal(daysInMonth(2000, 2), 29);
  assert.equal(daysInMonth(1900, 2), 28);
  assert.equal(daysInMonth(2026, 12), 31);
  assert.equal(monthEndStr(2026, 12), '2026-12-31');
  assert.equal(monthEndStr(2026, 2), '2026-02-28');
  assert.equal(monthStartStr(2026, 3), '2026-03-01');
  assert.equal(endOfMonthOf('2026-02-17'), '2026-02-28');
  assert.equal(endOfMonthOf('2024-02-02'), '2024-02-29');
  assert.equal(endOfMonthOf('мусор'), null);
});

test('валидация дат', () => {
  assert.deepEqual(parseDateStr('2026-12-17'), { y: 2026, m: 12, d: 17 });
  assert.equal(isValidDateStr('2026-02-30'), false);
  assert.equal(isValidDateStr('2026-13-01'), false);
  assert.equal(isValidDateStr('2026-00-10'), false);
  assert.equal(isValidDateStr('17.12.2026'), false);
  assert.equal(isValidDateStr(''), false);
  assert.equal(isValidDateStr(null), false);
  assert.equal(isValidDateStr('2024-02-29'), true);
  assert.equal(isValidDateStr('2026-02-29'), false);
});

test('todayStr использует локальную дату', () => {
  assert.equal(todayStr(new Date(2026, 11, 17, 23, 59)), '2026-12-17');
  assert.equal(todayStr(new Date(2026, 0, 1, 0, 1)), '2026-01-01');
  assert.equal(makeDateStr(2026, 3, 5), '2026-03-05');
});

test('monthsRange: подряд, без пропусков, через границу года', () => {
  assert.deepEqual(monthsRange('2025-11', '2026-02'), ['2025-11', '2025-12', '2026-01', '2026-02']);
  assert.deepEqual(monthsRange('2026-05', '2026-05'), ['2026-05']);
  assert.deepEqual(monthsRange('2026-06', '2026-05'), []);
  assert.equal(monthsRange('2020-01', '2026-12').length, 84);
});

test('подписи дат и месяцев: все даты в формате дд.мм.гггг', () => {
  assert.equal(formatDateShort('2026-01-05'), '05.01.26');
  assert.equal(formatDateShort('2026-12-31'), '31.12.26');
  assert.equal(formatDateShort('2024-02-29'), '29.02.24');
  assert.equal(monthKeyLabel('2026-12'), 'дек 2026');
  assert.equal(monthTitle('2026-03'), 'мар 2026');
});

/* ----------------------------- УЧЁТ ----------------------------- */

test('computeAccounting: период включительно, только оплаченные в ВСЕГО', () => {
  const payments = [
    pay({ name: 'Интернет', amount: 700, date: '2026-01-01', paid: true }),
    pay({ name: 'Интернет', amount: 300, date: '2026-01-31', paid: false }),
    pay({ name: 'Свет', amount: 1000, date: '2026-01-15', paid: true, block: 8 }),
    pay({ name: 'Свет', amount: 500, date: '2026-02-01', paid: true }),
    pay({ name: 'Аренда', amount: 30000, date: '2026-01-10', paid: false }),
  ];
  const res = computeAccounting(payments, '2026-01-01', '2026-01-31');
  assert.equal(res.total, 1700);
  assert.equal(res.count, 4);
  assert.deepEqual(
    res.groups.map((g) => [g.name, g.paid, g.unpaid]),
    [
      ['Аренда', 0, 30000],
      ['Интернет', 700, 300],
      ['Свет', 1000, 0],
    ],
  );
});

test('computeAccounting: группировка без учёта регистра и пробелов, порядок по алфавиту', () => {
  const payments = [
    pay({ name: '  ЖКХ ', amount: 100, date: '2026-03-01', paid: true }),
    pay({ name: 'жкх', amount: 200, date: '2026-03-02', paid: true }),
    pay({ name: 'ЖКХ', amount: 50, date: '2026-03-03', paid: false }),
    pay({ name: 'Банк', amount: 10, date: '2026-03-04', paid: true }),
  ];
  const res = computeAccounting(payments, '2026-03-01', '2026-03-31');
  assert.equal(res.total, 310);
  assert.deepEqual(
    res.groups.map((g) => [g.name, g.paid, g.unpaid]),
    [
      ['Банк', 10, 0],
      ['ЖКХ', 300, 50],
    ],
  );
});

test('computeAccounting: копейки не теряются', () => {
  const payments = [
    pay({ name: 'A', amount: 0.1, date: '2026-01-01', paid: true }),
    pay({ name: 'A', amount: 0.2, date: '2026-01-02', paid: true }),
  ];
  const res = computeAccounting(payments, '2026-01-01', '2026-01-31');
  assert.equal(res.total, 0.3);
  assert.equal(res.groups[0].paid, 0.3);
});

test('computeAccounting: пустой период', () => {
  const res = computeAccounting([pay()], '2025-01-01', '2025-12-31');
  assert.equal(res.total, 0);
  assert.equal(res.groups.length, 0);
  assert.equal(res.count, 0);
});

/* --------------------- Отметки и контракты --------------------- */

test('marksOf: отметки одной оплаты по датам, затем по времени создания', () => {
  const trainings = [
    mark({ id: 'b', paymentId: 'p1', createdAt: 20, date: '2026-01-12' }),
    mark({ id: 'c', paymentId: 'p2', createdAt: 5, date: '2026-01-05' }),
    mark({ id: 'a', paymentId: 'p1', createdAt: 10, date: '2026-01-11' }),
    mark({ id: 'd', paymentId: 'p1', createdAt: 30, date: '2026-01-05' }), // дата раньше, создана позже
    mark({ id: 'e', paymentId: 'p1', createdAt: 5, date: '2026-01-11' }), // та же дата, создана раньше
  ];
  assert.deepEqual(marksOf(trainings, 'p1').map((m) => m.id), ['d', 'e', 'a', 'b']);
  assert.deepEqual(marksOf(trainings, 'нет'), []);
});

test('contractOf: шкала, остаток и завершённость блока', () => {
  const p = pay({ id: 'p1', name: 'Костя', block: 4, date: '2026-01-02' });
  const trainings = [
    mark({ id: 'a', paymentId: 'p1', createdAt: 10, date: '2026-01-04' }),
    mark({ id: 'x', paymentId: 'other', createdAt: 11, date: '2026-01-04' }),
  ];
  const c1 = contractOf(p, trainings);
  assert.equal(c1.total, 4);
  assert.equal(c1.done, 1);
  assert.equal(c1.remaining, 3);
  assert.equal(c1.completed, false);
  assert.deepEqual(c1.marks.map((m) => m.id), ['a']);
  assert.equal(c1.training, true);

  // Ведение: отметки тренировок не учитываются и не показываются
  const service = contractOf(
    pay({ id: 'p4', format: '1m', block: 1 }),
    [mark({ id: 's1', paymentId: 'p4', date: '2026-01-04' })],
  );
  assert.equal(service.training, false);
  assert.equal(service.total, 0);
  assert.equal(service.done, 0);
  assert.equal(service.completed, false);
  assert.deepEqual(service.marks, []);

  const full = [10, 20, 30, 40].map((t, i) => mark({ id: 'm' + i, paymentId: 'p1', createdAt: t, date: '2026-01-0' + (4 + i) }));
  const c2 = contractOf(p, full);
  assert.equal(c2.done, 4);
  assert.equal(c2.remaining, 0);
  assert.equal(c2.completed, true);

  const one = contractOf(pay({ id: 'p3', block: 1 }), []);
  assert.equal(one.done, 0);
  assert.equal(one.remaining, 1);
  assert.equal(one.completed, false);
});

test('reconcileTrainings: убирает сирот, дубли id, некорректные даты и отметки ведения', () => {
  const payments = [pay({ id: 'p1' }), pay({ id: 'p2' }), pay({ id: 's1', format: '3m', block: 1 })];
  const trainings = [
    mark({ id: 'a', paymentId: 'p1', date: '2026-01-11' }),
    mark({ id: 'a', paymentId: 'p2', date: '2026-01-12' }), // дубль id
    mark({ id: 'b', paymentId: 'нет', date: '2026-01-12' }), // сирота
    mark({ id: 'c', paymentId: 'p2', date: '2026-02-30' }), // плохая дата
    mark({ id: '', paymentId: 'p2', date: '2026-01-12' }), // без id
    mark({ id: 'd', paymentId: 'p2', date: '2026-01-13', createdAt: 50 }),
    mark({ id: 'e', paymentId: 's1', date: '2026-01-14' }), // ведение — не тренировка
    null,
  ];
  const out = reconcileTrainings(trainings, payments);
  assert.deepEqual(out.map((t) => t.id), ['a', 'd']);
  assert.deepEqual(out[0], { id: 'a', paymentId: 'p1', date: '2026-01-11', createdAt: 10, updatedAt: 0 });
  assert.deepEqual(reconcileTrainings(null, payments), []);
});

test('sortPaymentsNewest: новые сверху (дата оплаты, затем создание)', () => {
  const payments = [
    pay({ id: 'old', name: 'Дима', date: '2026-01-01', createdAt: 1 }),
    pay({ id: 'new', name: 'Миша', date: '2026-03-03', createdAt: 2 }),
    pay({ id: 'mid1', name: 'Костя', date: '2026-02-02', createdAt: 5 }),
    pay({ id: 'mid2', name: 'Костя', date: '2026-02-02', createdAt: 9 }),
  ];
  assert.deepEqual(sortPaymentsNewest(payments).map((p) => p.id), ['new', 'mid2', 'mid1', 'old']);
  // исходный массив не меняется
  assert.equal(payments[0].id, 'old');
});

test('contractGroups: группировка по имени, новые оплаты сверху под именем', () => {
  const payments = [
    pay({ id: 'k1', name: 'Костя', block: 4, date: '2026-01-02', createdAt: 1 }),
    pay({ id: 'm1', name: 'Миша', block: 8, date: '2026-01-03', createdAt: 2 }),
    pay({ id: 'k2', name: ' костя ', block: 8, date: '2026-02-10', createdAt: 3 }),
    pay({ id: 'd1', name: 'Дима', block: 1, date: '2025-12-20', createdAt: 4 }),
    pay({ id: 'k3', name: 'Костя', block: 4, date: '2025-11-01', createdAt: 5, paid: false }),
  ];
  const trainings = [
    mark({ id: 't1', paymentId: 'k1', date: '2026-01-04', createdAt: 10 }),
    mark({ id: 't2', paymentId: 'k1', date: '2026-01-06', createdAt: 11 }),
    mark({ id: 't3', paymentId: 'k2', date: '2026-02-12', createdAt: 12 }),
  ];
  const groups = contractGroups(payments, trainings);
  // Люди: у кого последняя оплата свежее — тот выше.
  assert.deepEqual(groups.map((g) => [g.key, g.name]), [
    ['костя', 'костя'],
    ['миша', 'Миша'],
    ['дима', 'Дима'],
  ]);
  // Внутри Кости: оплаты от новой к старой, последняя — внизу.
  assert.deepEqual(groups[0].items.map((c) => c.payment.id), ['k2', 'k1', 'k3']);
  assert.deepEqual(groups[0].items.map((c) => c.payment.date), ['2026-02-10', '2026-01-02', '2025-11-01']);
  assert.equal(groups[0].name, 'костя'); // имя из последней оплаты (trim)
  assert.equal(groups[0].items[0].done, 1);
  assert.equal(groups[0].items[0].total, 8);
  assert.deepEqual(groups[0].items[1].marks.map((m) => m.date), ['2026-01-04', '2026-01-06']);
  assert.equal(groups[0].items[2].payment.paid, false);
  assert.deepEqual(contractGroups([], trainings), []);
});

/* ------------------- Сводка по контрактам за период ------------------- */

test('computeContractSummary: итоги, разбивка по блокам только оплаченных, суммы по именам', () => {
  const payments = [
    pay({ id: 'p1', name: 'Костя', amount: 5000, block: 8, date: '2026-01-05', paid: true }),
    pay({ id: 'p2', name: ' костя ', amount: 1000.5, block: 4, date: '2026-01-31', paid: true }),
    pay({ id: 'p3', name: 'Костя', amount: 3000, block: 4, date: '2026-02-01', paid: false }),
    pay({ id: 'p4', name: 'Миша', amount: 2000, block: 1, date: '2026-02-10', paid: true }),
    pay({ id: 'p5', name: 'Дима', amount: 700, block: 8, date: '2026-02-28', paid: false }),
    pay({ id: 'p6', name: 'Вне периода', amount: 9999, block: 24, date: '2025-12-31', paid: true }),
    pay({ id: 'p7', name: 'Удалённая', amount: 8888, block: 12, date: '2026-01-10', paid: true, deleted: true }),
  ];
  const res = computeContractSummary(payments, '2026-01', '2026-02');
  assert.equal(res.hasData, true);
  assert.equal(res.count, 5);
  assert.equal(res.paidTotal, 8000.5);
  assert.equal(res.unpaidTotal, 3700);
  assert.equal(res.paidCents, 800050);
  assert.equal(res.unpaidCents, 370000);
  // Только оплаченные и только ненулевые строки, в порядке форматов.
  assert.deepEqual(res.formats, [
    { format: '1', label: '1 тренировка', amount: 2000, cents: 200000, count: 1 },
    { format: '4', label: '4 тренировки', amount: 1000.5, cents: 100050, count: 1 },
    { format: '8', label: '8 тренировок', amount: 5000, cents: 500000, count: 1 },
  ]);
  assert.deepEqual(res.names, [
    { name: 'Дима', paid: 0, unpaid: 700, paidCents: 0, unpaidCents: 70000 },
    { name: 'Костя', paid: 6000.5, unpaid: 3000, paidCents: 600050, unpaidCents: 300000 },
    { name: 'Миша', paid: 2000, unpaid: 0, paidCents: 200000, unpaidCents: 0 },
  ]);

  // Только неоплаченное: blocks пуст, unpaidTotal есть.
  const onlyUnpaid = computeContractSummary(
    [pay({ amount: 500, block: 4, date: '2026-04-10', paid: false })],
    '2026-04',
    '2026-04',
  );
  assert.equal(onlyUnpaid.hasData, true);
  assert.equal(onlyUnpaid.paidTotal, 0);
  assert.equal(onlyUnpaid.unpaidTotal, 500);
  assert.deepEqual(onlyUnpaid.formats, []);
  assert.deepEqual(onlyUnpaid.names, [
    { name: 'Тест', paid: 0, unpaid: 500, paidCents: 0, unpaidCents: 50000 },
  ]);

  const empty = computeContractSummary(payments, '2024-01', '2024-02');
  assert.equal(empty.hasData, false);
  assert.deepEqual(empty.formats, []);
  assert.deepEqual(empty.names, []);
  assert.equal(computeContractSummary(payments, '2026-05', '2026-01').hasData, false);
  assert.equal(computeContractSummary([], '2026-01', '2026-01').hasData, false);
});

test('computeContractSummary: ведение входит в сводку по форматам, именам и «Оплачено всего»', () => {
  const payments = [
    pay({ id: 'p1', name: 'Костя', amount: 5000, format: '8', block: 8, date: '2026-01-05', paid: true }),
    pay({ id: 'p2', name: 'Миша', amount: 4000, format: '1m', block: 1, date: '2026-01-10', paid: true }),
    pay({ id: 'p3', name: 'Костя', amount: 9000, format: '1y', block: 1, date: '2026-01-12', paid: false }),
    pay({ id: 'p4', name: 'Герман', amount: 6000, format: '3m', block: 1, date: '2026-01-15', paid: true }),
  ];
  const res = computeContractSummary(payments, '2026-01', '2026-01');
  assert.equal(res.count, 4);
  assert.equal(res.paidTotal, 15000);
  assert.equal(res.unpaidTotal, 9000);
  assert.deepEqual(res.formats, [
    { format: '8', label: '8 тренировок', amount: 5000, cents: 500000, count: 1 },
    { format: '1m', label: '1 месяц ведения', amount: 4000, cents: 400000, count: 1 },
    { format: '3m', label: '3 месяца ведения', amount: 6000, cents: 600000, count: 1 },
  ]);
  assert.deepEqual(res.names.map((n) => [n.name, n.paid, n.unpaid]), [
    ['Герман', 6000, 0],
    ['Костя', 5000, 9000],
    ['Миша', 4000, 0],
  ]);
});

/* --------------------------- РАСПИСАНИЕ --------------------------- */

test('Расписание: даты, недели, месяцы и подписи', () => {
  assert.equal(addDaysStr('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysStr('2026-03-01', -1), '2026-02-28');
  assert.equal(addDaysStr('2024-02-28', 1), '2024-02-29');
  assert.equal(addDaysStr('не дата', 1), 'не дата');
  assert.equal(addMonthsStr('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonthsStr('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonthsStr('2026-12-15', 1), '2027-01-15');
  assert.equal(addMonthsStr('2026-01-15', -1), '2025-12-15');
  assert.equal(addMonthsStr('2026-01-15', 14), '2027-03-15');
  // 18 декабря 2026 — пятница.
  assert.equal(weekdayOfDate('2026-12-18'), 5);
  assert.equal(startOfWeekStr('2026-12-18'), '2026-12-14');
  assert.equal(startOfWeekStr('2026-12-14'), '2026-12-14');
  assert.equal(startOfWeekStr('2026-12-20'), '2026-12-14');
  assert.equal(formatDayHeader('2026-12-18'), 'пятница 18 декабря');
  assert.equal(formatMonthHeader('2026-12-18'), 'декабрь 2026');
  assert.equal(formatWeekRange('2026-12-14'), '14 – 20 декабря');
  assert.equal(formatWeekRange('2026-12-28'), '28 декабря 2026 – 3 января 2027');
  assert.equal(minutesToTime(450), '07:30');
  assert.equal(minutesToTime(0), '00:00');
  assert.equal(durationLabel(30), '30 мин');
  assert.equal(durationLabel(60), '1 ч');
  assert.equal(durationLabel(90), '1,5 ч');
  assert.equal(durationLabel(180), '3 ч');
});

test('normalizeScheduleSettings: вид, целые часы и корректный диапазон', () => {
  assert.deepEqual(normalizeScheduleSettings(null), { view: 'day', from: 7, to: 23 });
  assert.deepEqual(normalizeScheduleSettings({ view: 'month', from: '6.4', to: '22.6' }), { view: 'month', from: 6, to: 23 });
  assert.deepEqual(normalizeScheduleSettings({ view: 'week', from: 9, to: 18 }), { view: 'week', from: 9, to: 18 });
  assert.deepEqual(normalizeScheduleSettings({ view: 'xxx', from: -5, to: 0 }), { view: 'day', from: 0, to: 1 });
  assert.deepEqual(normalizeScheduleSettings({ from: 30, to: 40 }), { view: 'day', from: 23, to: 24 });
  assert.deepEqual(normalizeScheduleSettings({ from: 20, to: 20 }), { view: 'day', from: 20, to: 21 });
  assert.deepEqual(normalizeScheduleSettings({ from: 20, to: 10 }), { view: 'day', from: 20, to: 21 });
  assert.deepEqual(normalizeScheduleSettings({ from: 24, to: 24 }), { view: 'day', from: 23, to: 24 });
});

test('Расписание: пересечения, слоты, перенос через полночь и части дня', () => {
  assert.equal(dayIndex('1970-01-02'), 1);
  const ev1 = { id: 'e1', title: 'A', date: '2026-12-18', start: 7 * 60, duration: 90 }; // 07:00–08:30
  const ev2 = { id: 'e2', title: 'B', date: '2026-12-18', start: 8 * 60 + 30, duration: 30 }; // 08:30–09:00
  const ev3 = { id: 'e3', title: 'C', date: '2026-12-18', start: 8 * 60, duration: 60 }; // пересекается с e1
  assert.equal(eventsOverlap(ev1, ev1), false); // та же запись
  assert.equal(eventsOverlap(ev1, ev2), false); // встык
  assert.equal(eventsOverlap(ev1, ev3), true);
  assert.equal(isRangeFree([ev1, ev2], '2026-12-18', 9 * 60, 30), true);
  assert.equal(isRangeFree([ev1, ev2], '2026-12-18', 8 * 60, 60), false);
  assert.equal(isRangeFree([ev1, ev2], '2026-12-18', 7 * 60, 90, 'e1'), true); // игнорируем себя (даже при ev2 встык)
  assert.equal(isRangeFree([ev1, ev2], '2026-12-18', 8 * 60, 60, 'e2'), false);

  // 07:00 + 1,5 ч занимает слоты 07:00, 07:30, 08:00; первый свободный — 08:30.
  assert.equal(isSlotOccupied([ev1], '2026-12-18', 7 * 60), true);
  assert.equal(isSlotOccupied([ev1], '2026-12-18', 7 * 60 + 30), true);
  assert.equal(isSlotOccupied([ev1], '2026-12-18', 8 * 60), true);
  assert.equal(isSlotOccupied([ev1], '2026-12-18', 8 * 60 + 30), false);
  assert.deepEqual(nextFreeSlot([ev1], '2026-12-18', 7 * 60), { date: '2026-12-18', start: 8 * 60 + 30 });

  // Событие на 23:00 длительностью 3 ч переходит на следующий день (23:00–02:00).
  const late = { id: 'late', title: 'Ночь', date: '2026-12-18', start: 23 * 60, duration: 180 };
  assert.equal(isSlotOccupied([late], '2026-12-18', 23 * 60), true);
  assert.equal(isSlotOccupied([late], '2026-12-19', 0), true);
  assert.equal(isSlotOccupied([late], '2026-12-19', 60), true);
  assert.equal(isSlotOccupied([late], '2026-12-19', 90), true);
  assert.equal(isSlotOccupied([late], '2026-12-19', 120), false);
  assert.equal(isSlotOccupied([late], '2026-12-19', 150), false);
  assert.equal(isRangeFree([late], '2026-12-19', 60, 60), false);
  assert.equal(isRangeFree([late], '2026-12-19', 120, 60), true);

  const seg18 = eventSegmentsOnDay([late], '2026-12-18');
  assert.deepEqual(
    seg18.map((s) => [s.event.id, s.startMin, s.endMin, s.continuesFromPrev, s.continuesToNext]),
    [['late', 1380, 1440, false, true]],
  );
  const seg19 = eventSegmentsOnDay([late], '2026-12-19');
  assert.deepEqual(
    seg19.map((s) => [s.event.id, s.startMin, s.endMin, s.continuesFromPrev, s.continuesToNext]),
    [['late', 0, 120, true, false]],
  );
  assert.equal(eventSegmentsOnDay([late], '2026-12-20').length, 0);

  // Сверхдлинное событие через несколько дней (6 ч, начало 23:00 — не больше 3 ч, но проверим 3 ч и перенос).
  const early = { id: 'night2', title: 'Ночь2', date: '2026-12-18', start: 23 * 60, duration: 180 };
  const next = nextFreeSlot([early], '2026-12-18', 23 * 60 + 30);
  assert.deepEqual(next, { date: '2026-12-19', start: 2 * 60 });

  assert.deepEqual(
    eventsStartingOnDate([ev2, ev1, late], '2026-12-18').map((e) => e.id),
    ['e1', 'e3', 'e2', 'late'].filter((id) => id !== 'e3'),
  );
});

/* ---------------------- Диаграмма «Деньги» ---------------------- */

test('computeMoneyRange: оплачено выше нуля, не оплачено ниже нуля, копейки точные', () => {
  const payments = [
    pay({ amount: 0.1, date: '2026-01-01', paid: true }),
    pay({ amount: 0.2, date: '2026-01-02', paid: true }),
    pay({ amount: 700, date: '2026-01-03', paid: true, block: 8 }),
    pay({ amount: 5000, date: '2026-01-04', paid: false }),
    pay({ amount: 1200, date: '2026-02-04', paid: false, block: 4 }),
  ];
  const res = computeMoneyRange(payments, '2026-01', '2026-02');
  assert.equal(res.hasData, true);
  assert.equal(res.hasPaid, true);
  assert.equal(res.hasUnpaid, true);
  assert.deepEqual(res.months.map((m) => m.key), ['2026-01', '2026-02']);
  assert.equal(res.months[0].paid, 700.3);
  assert.equal(res.months[0].unpaid, 5000);
  assert.equal(res.months[0].paidCount, 3);
  assert.equal(res.months[0].unpaidCount, 1);
  assert.equal(res.months[1].paid, 0);
  assert.equal(res.months[1].unpaid, 1200);
  assert.equal(res.months[0].paidCents, 70030);
  assert.equal(res.months[0].unpaidCents, 500000);

  const outside = computeMoneyRange(payments, '2024-01', '2024-06');
  assert.equal(outside.hasData, false);
  assert.equal(outside.months.length, 6);

  const invalid = computeMoneyRange(payments, '2026-05', '2026-01');
  assert.deepEqual(invalid.months, []);
  assert.equal(invalid.hasData, false);
});

test('computeMoneyRange: только неоплаченные — тоже данные для диаграммы', () => {
  const res = computeMoneyRange([pay({ amount: 300, paid: false, date: '2026-03-10' })], '2026-03', '2026-03');
  assert.equal(res.hasData, true);
  assert.equal(res.hasPaid, false);
  assert.equal(res.hasUnpaid, true);
  assert.equal(res.months[0].unpaid, 300);
  assert.equal(res.months[0].paid, 0);
});

test('monthlyRange: учитывает оплаты и отметки тренировок', () => {
  assert.equal(monthlyRange([], '2026-12-17', []), null);
  const payments = [pay({ date: '2026-01-10' }), pay({ date: '2026-03-05', paid: false })];
  const trainings = [mark({ date: '2025-12-25' }), mark({ date: '2026-05-01' })];
  const range = monthlyRange(payments, '2026-02-01', trainings);
  assert.deepEqual(range, { from: '2025-12', to: '2026-05' });
  const noTrainings = monthlyRange(payments, '2026-04-01', []);
  assert.deepEqual(noTrainings, { from: '2026-01', to: '2026-04' });
  // только отметки (например, все оплаты без дат не бывает, но диапазон считается)
  assert.deepEqual(monthlyRange([], '2026-12-17', [mark({ date: '2026-02-02' })]), { from: '2026-02', to: '2026-12' });
});

test('computeMoney: диапазон по умолчанию', () => {
  const payments = [
    pay({ amount: 100, date: '2025-11-20', paid: true }),
    pay({ amount: 50, date: '2026-05-05', paid: true, block: 12 }),
  ];
  const trainings = [mark({ date: '2026-06-10' })];
  const res = computeMoney(payments, '2026-03-15', trainings);
  assert.equal(res.startKey, '2025-11');
  assert.equal(res.endKey, '2026-06');
  assert.equal(res.months.length, 8);
  assert.equal(res.months.at(-1).paid, 0);
  assert.deepEqual(computeMoney([], '2026-12-17').months, []);
});

/* -------------------- Диаграмма «Тренировки» -------------------- */

test('computeTrainingsByDates: группировка по датам, период по месяцам, имена без повторов', () => {
  const payments = [
    pay({ id: 'p1', name: 'Костя', date: '2026-01-02', block: 4 }),
    pay({ id: 'p2', name: 'Миша', date: '2026-01-03', block: 8 }),
    pay({ id: 'p3', name: 'Дима', date: '2026-01-01', block: 1 }),
    pay({ id: 's1', name: 'Ведение', date: '2026-01-01', format: '1m', block: 1 }),
  ];
  const trainings = [
    mark({ paymentId: 'p2', date: '2026-01-04', createdAt: 1 }),
    mark({ paymentId: 'p1', date: '2026-01-04', createdAt: 2 }),
    mark({ paymentId: 'p2', date: '2026-01-04', createdAt: 3 }),
    mark({ paymentId: 'p1', date: '2026-01-06', createdAt: 4 }),
    mark({ paymentId: 'p3', date: '2026-02-01', createdAt: 5 }),
    mark({ paymentId: 'p1', date: '2026-03-01', createdAt: 6 }),
    mark({ paymentId: 'нет', date: '2026-01-05', createdAt: 7 }),
    mark({ paymentId: 's1', date: '2026-01-07', createdAt: 8 }), // ведение не считается тренировкой
  ];
  const res = computeTrainingsByDates(trainings, payments, '2026-01', '2026-02');
  assert.equal(res.hasData, true);
  assert.equal(res.total, 5);
  assert.deepEqual(
    res.dates.map((d) => [d.date, d.count, d.names]),
    [
      ['2026-01-04', 3, ['Костя', 'Миша']],
      ['2026-01-06', 1, ['Костя']],
      ['2026-02-01', 1, ['Дима']],
    ],
  );
  // март в периоде 2026-01..2026-02 не учитывается, сирота игнорируется
  assert.equal(res.dates.some((d) => d.date === '2026-03-01'), false);

  const empty = computeTrainingsByDates(trainings, payments, '2025-01', '2025-12');
  assert.equal(empty.hasData, false);
  assert.deepEqual(empty.dates, []);
  const invalid = computeTrainingsByDates(trainings, payments, '2026-03', '2026-01');
  assert.equal(invalid.hasData, false);
});

test('computeTrainingsByDates: конец периода включает последний день месяца', () => {
  const payments = [pay({ id: 'p1', name: 'A' })];
  const trainings = [mark({ paymentId: 'p1', date: '2026-02-28' }), mark({ paymentId: 'p1', date: '2026-03-01' })];
  const res = computeTrainingsByDates(trainings, payments, '2026-02', '2026-02');
  assert.equal(res.total, 1);
  assert.equal(res.dates[0].date, '2026-02-28');
});

/* ------------------------- Резервная копия ------------------------- */

test('makeBackup / parseBackup: оплаты, отметки и события расписания, обратимость', () => {
  const payments = [
    pay({ id: 'a', name: 'Интернет', amount: 700, block: 8, date: '2026-01-05', paid: true, createdAt: 111 }),
    pay({ id: 'b', name: 'Курс', amount: 1500.5, block: 1, date: '2026-02-01', paid: false, createdAt: 222 }),
  ];
  const trainings = [
    { id: 't1', paymentId: 'a', date: '2026-01-06', createdAt: 333 },
    { id: 't2', paymentId: 'a', date: '2026-01-08', createdAt: 444 },
  ];
  const events = [
    { id: 'e1', title: 'Тренировка', date: '2026-12-18', start: 600, duration: 90, createdAt: 555 },
  ];
  const text = makeBackup(payments, trainings, events, new Date('2026-12-17T10:00:00Z'));
  const parsed = parseBackup(text);
  assert.deepEqual(parsed, {
    payments: payments.map((p) => ({ ...p, format: String(p.block), updatedAt: p.createdAt })),
    trainings: trainings.map((t) => ({ ...t, updatedAt: t.createdAt })),
    events: events.map((e) => ({ ...e, updatedAt: e.createdAt })),
  });
  const obj = JSON.parse(text);
  assert.equal(obj.app, 'gympay');
  assert.equal(obj.version, 3);
  assert.equal(obj.exportedAt, '2026-12-17T10:00:00.000Z');
  assert.equal(obj.events.length, 1);
  // Старый вызов без событий (3-й аргумент — дата) тоже работает.
  const oldCall = parseBackup(makeBackup(payments, trainings, new Date('2026-12-17T10:00:00Z')));
  assert.deepEqual(oldCall.events, []);
  assert.equal(oldCall.payments.length, 2);
  // Удалённые записи и надгробия в резервную копию не попадают.
  const cleaned = parseBackup(
    makeBackup(
      [{ ...payments[0], deleted: true }, payments[1]],
      [{ ...trainings[0], deleted: true }],
      [{ ...events[0], deleted: true }],
    ),
  );
  assert.deepEqual(cleaned.payments.map((p) => p.id), ['b']);
  assert.deepEqual(cleaned.trainings, []);
  assert.deepEqual(cleaned.events, []);
});

test('parseBackup: старые файлы Money и kirill-finance, «месяц» → блок 1', () => {
  const money = JSON.stringify({
    app: 'money',
    version: 1,
    payments: [
      { id: 'a', name: 'Абонемент', amount: 5000, kind: 'month', date: '2026-01-01', paid: true, createdAt: 1 },
      { id: 'b', name: 'Разовое', amount: 700, kind: 'once', date: '2026-01-02', paid: false, createdAt: 2 },
    ],
  });
  const parsed = parseBackup(money);
  assert.deepEqual(parsed.trainings, []);
  assert.deepEqual(
    parsed.payments.map((p) => [p.name, p.block, p.paid]),
    [
      ['Абонемент', 1, true],
      ['Разовое', 1, false],
    ],
  );
  assert.equal('kind' in parsed.payments[0], false);

  const legacy = JSON.stringify({
    app: 'kirill-finance',
    version: 1,
    payments: [{ id: 'x', name: 'Старое', amount: 100, kind: 'month', date: '2026-01-01', paid: true }],
    usedCodes: ['a'.repeat(64)],
  });
  assert.equal(parseBackup(legacy).payments[0].block, 1);
  assert.equal('usedCodes' in JSON.parse(makeBackup([], [], new Date())), false);

  const arr = parseBackup(JSON.stringify([{ name: 'X', amount: 1, date: '2026-01-01' }]));
  assert.equal(arr.payments.length, 1);
  assert.equal(arr.payments[0].block, 1);
  assert.equal(arr.payments[0].format, '1');
});

test('parseBackup: формат ведения сохраняется, отметки у ведения отбрасываются', () => {
  const payments = [
    pay({ id: 's1', name: 'Ведение', amount: 3000, format: '3m', block: 1, date: '2026-01-10', paid: true, createdAt: 10 }),
    pay({ id: 's2', name: 'Год', amount: 12000, format: '1y', block: 1, date: '2026-01-11', paid: false, createdAt: 11 }),
  ];
  const parsed = parseBackup(JSON.stringify({
    payments,
    trainings: [
      { id: 't1', paymentId: 's1', date: '2026-01-12', createdAt: 1 },
      { id: 't2', paymentId: 's2', date: '2026-01-13', createdAt: 2 },
    ],
  }));
  assert.deepEqual(parsed.payments.map((p) => [p.id, p.format, p.block]), [
    ['s1', '3m', 1],
    ['s2', '1y', 1],
  ]);
  assert.deepEqual(parsed.trainings, []);
});

test('parseBackup: ошибки, нормализация и фильтрация отметок', () => {
  assert.throws(() => parseBackup('не json'), /JSON/);
  assert.throws(() => parseBackup('{"foo":1}'), /списка оплат/);
  const parsed = parseBackup(
    JSON.stringify({
      payments: [
        { id: 'p1', name: '  Ок ', amount: '1 000,50', block: 10, date: '2026-01-01', paid: true },
        { id: 'p2', name: 'Без даты', amount: 10, date: '2026-02-30' },
        { id: 'p3', name: '', amount: 10, date: '2026-01-01' },
        { id: 'p4', name: 'Кривая сумма', amount: -5, date: '2026-01-01' },
        null,
        { id: 'p5', name: 'Тип', amount: 5, block: 'нечто', date: '2026-03-03', paid: 'да' },
      ],
      trainings: [
        { id: 't1', paymentId: 'p1', date: '2026-01-02', createdAt: 1 },
        { id: 't1', paymentId: 'p1', date: '2026-01-03', createdAt: 2 }, // дубль id
        { id: 't2', paymentId: 'нет', date: '2026-01-03', createdAt: 3 }, // сирота
        { id: 't3', paymentId: 'p1', date: '2026-02-30', createdAt: 4 }, // плохая дата
        { id: 't4', paymentId: 'p5', date: '2026-03-04', createdAt: 5 },
        null,
      ],
    }),
  );
  assert.equal(parsed.payments.length, 2);
  assert.deepEqual(parsed.payments[0], {
    id: 'p1',
    name: 'Ок',
    amount: 1000.5,
    format: '10',
    block: 10,
    date: '2026-01-01',
    paid: true,
    createdAt: 0,
    updatedAt: 0,
  });
  assert.equal(parsed.payments[1].block, 1);
  assert.equal(parsed.payments[1].format, '1');
  assert.equal(parsed.payments[1].paid, false);
  assert.deepEqual(parsed.trainings.map((t) => t.id), ['t1', 't4']);
  assert.equal(parsed.trainings[0].date, '2026-01-02');
  assert.equal(parsed.trainings[0].updatedAt, 1);
  assert.deepEqual(parsed.events, []);
});

test('parseBackup: события расписания: валидация, дубли id и updatedAt', () => {
  const parsed = parseBackup(
    JSON.stringify({
      payments: [],
      events: [
        { id: 'e1', title: ' Зал ', date: '2026-12-18', start: 480, duration: 60, createdAt: 1, updatedAt: 9 },
        { id: 'e1', title: 'Дубль', date: '2026-12-18', start: 600, duration: 60 },
        { id: 'e2', title: 'Плохое время', date: '2026-12-18', start: 475, duration: 60 },
        { id: 'e3', title: 'Плохая длительность', date: '2026-12-18', start: 600, duration: 45 },
        { id: 'e4', title: '', date: '2026-12-18', start: 600, duration: 60 },
        { id: 'e5', title: 'Удалено', date: '2026-12-18', start: 600, duration: 60, deleted: true },
        null,
      ],
    }),
  );
  assert.deepEqual(parsed.events, [
    { id: 'e1', title: 'Зал', date: '2026-12-18', start: 480, duration: 60, createdAt: 1, updatedAt: 9 },
  ]);
});

/* --------------------------- SHA-256 и коды --------------------------- */

test('sha256Hex: совпадает с node:crypto на разных строках', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const samples = [
    'ABCD2345EFGH',
    'привет',
    'Порядок в финансах рождает свободу.',
    'a'.repeat(1000),
    'x'.repeat(55),
    'x'.repeat(56),
    'x'.repeat(64),
    '😀 emoji 🚀',
  ];
  for (const s of samples) {
    const expected = createHash('sha256').update(s, 'utf8').digest('hex');
    assert.equal(sha256Hex(s), expected, `не совпало для ${JSON.stringify(s)}`);
  }
});

test('коды: нормализация и формат', () => {
  assert.equal(normalizeCode(' ab-cd ef '), 'ABCDEF');
  assert.equal(formatCode('abcdefghjklm'), 'ABCD-EFGH-JKLM');
  assert.equal(formatCode('ABCD-EFGH-JKLM-лишнее'), 'ABCD-EFGH-JKLM');
  // Русская раскладка: похожие буквы засчитываются как латинские
  assert.equal(normalizeCode('а-в-с-е-н-к-м-о-р-т-у-х-з'), 'ABCEHKMOPTYX3');
  assert.equal(hashCode('ABCEHKM23456'), sha256Hex('ABCEHKM23456'));
});

test('parseAccessList: формат access.json и устойчивость к мусору', () => {
  const h1 = sha256Hex('CODEONE23456');
  const h2 = sha256Hex('CODETWO23456');
  const valid = {
    app: 'money',
    version: 1,
    codes: [
      { id: 1, hash: h1, status: 'open' },
      { id: 2, hash: h2.toUpperCase(), status: 'block' },
    ],
  };
  assert.deepEqual(parseAccessList(valid), {
    codes: [
      { id: 1, hash: h1, status: 'open' },
      { id: 2, hash: h2, status: 'block' },
    ],
  });
  assert.equal(parseAccessList(JSON.stringify(valid)).codes.length, 2);
  assert.equal(parseAccessList('не json'), null);
  assert.equal(parseAccessList('{}'), null);
  assert.equal(parseAccessList(null), null);
  assert.equal(parseAccessList({ codes: 'x' }), null);

  const tolerant = parseAccessList({
    codes: [
      { id: 5, hash: h1, status: 'open' },
      { id: 6, hash: h1, status: 'block' }, // дубль хэша
      { id: 7, hash: 'bad', status: 'open' },
      null,
      { hash: h2, status: 'что-то' }, // статус не open → block; id нет → номер по порядку
    ],
  });
  assert.deepEqual(tolerant.codes, [
    { id: 5, hash: h1, status: 'open' },
    { id: 2, hash: h2, status: 'block' },
  ]);

  // Необязательное имя для приветствия: без фамилии, пустое не сохраняется
  const withNames = parseAccessList({
    codes: [
      { id: 1, hash: h1, status: 'open', name: '  Александр  ' },
      { id: 2, hash: h2, status: 'open', name: '   ' },
      { id: 3, hash: sha256Hex('CODETHREE345'), status: 'open', name: 42 },
    ],
  });
  assert.deepEqual(withNames.codes, [
    { id: 1, hash: h1, status: 'open', name: 'Александр' },
    { id: 2, hash: h2, status: 'open' },
    { id: 3, hash: sha256Hex('CODETHREE345'), status: 'open' },
  ]);
});

test('firstNameFromNote: имя для приветствия из заметки после «кому:»', () => {
  assert.equal(firstNameFromNote('Александр'), 'Александр');
  assert.equal(firstNameFromNote('Александр Иванов'), 'Александр');
  assert.equal(firstNameFromNote('  Анна-Мария  Петрова '), 'Анна-Мария');
  assert.equal(firstNameFromNote(''), '');
  assert.equal(firstNameFromNote('   '), '');
  assert.equal(firstNameFromNote('123'), '');
  assert.equal(firstNameFromNote(null), '');
});

test('verifyAccessCode: ok / blocked / invalid / empty и русская раскладка', () => {
  const hash = sha256Hex('ABCEHKM23456');
  const other = sha256Hex('WXYZ6789PQRS');
  const codes = [
    { id: 1, hash, status: ACCESS_OPEN },
    { id: 2, hash: other, status: ACCESS_BLOCK },
  ];

  assert.equal(verifyAccessCode('', codes).status, 'empty');
  assert.equal(verifyAccessCode('   ', codes).status, 'empty');
  assert.equal(verifyAccessCode('ABC', codes).status, 'invalid');
  assert.equal(verifyAccessCode('AAAA-AAAA-AAAA', codes).status, 'invalid');

  const ok = verifyAccessCode('abce-hkm2-3456', codes);
  assert.equal(ok.status, 'ok');
  assert.equal(ok.hash, hash);
  assert.equal(ok.id, 1);

  // Код, набранный в русской раскладке (похожие буквы), тоже принимается
  const cyr = verifyAccessCode('а-в-с-е-н-к-м-2-3-4-5-6', codes);
  assert.equal(cyr.status, 'ok');
  assert.equal(cyr.hash, hash);

  const blocked = verifyAccessCode('WXYZ-6789-PQRS', codes);
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.hash, other);
  assert.equal(blocked.id, 2);

  assert.equal(findAccessStatus(hash, codes), ACCESS_OPEN);
  assert.equal(findAccessStatus(other, codes), ACCESS_BLOCK);
  assert.equal(findAccessStatus('f'.repeat(64), codes), null);
  assert.equal(findAccessStatus(null, codes), null);

  const named = [
    { id: 1, hash, status: ACCESS_OPEN, name: 'Александр' },
    { id: 2, hash: other, status: ACCESS_BLOCK },
  ];
  assert.equal(findAccessName(hash, named), 'Александр');
  assert.equal(findAccessName(other, named), '');
  assert.equal(findAccessName('f'.repeat(64), named), '');
  assert.equal(findAccessName(null, named), '');
});

test('access.json: уникальные валидные хэши, все open, приложение money', () => {
  const raw = readFileSync(new URL('../access.json', import.meta.url), 'utf8');
  const parsed = parseAccessList(raw);
  assert.ok(parsed);
  assert.equal(JSON.parse(raw).app, 'money');
  assert.ok(parsed.codes.length >= 10);
  assert.equal(new Set(parsed.codes.map((c) => c.hash)).size, parsed.codes.length);
  assert.equal(parsed.codes.every((c) => /^[0-9a-f]{64}$/.test(c.hash)), true);
  assert.equal(parsed.codes.every((c) => c.status === ACCESS_OPEN), true);
});

/* --------------------------- Масштаб оси --------------------------- */

test('niceScale: «красивый» верх и шаги', () => {
  const s1 = niceScale(700, 4);
  assert.equal(s1.top, 800);
  assert.deepEqual(s1.ticks, [0, 200, 400, 600, 800]);

  const s2 = niceScale(45000, 4);
  assert.equal(s2.top, 60000);
  assert.deepEqual(s2.ticks, [0, 20000, 40000, 60000]);

  const s3 = niceScale(100, 4);
  assert.equal(s3.top, 100);
  assert.equal(s3.ticks.at(-1), 100);

  const s4 = niceScale(0, 4);
  assert.equal(s4.ticks[0], 0);
  assert.equal(s4.top > 0, true);
});

test('niceCountScale: целые шаги для количества тренировок', () => {
  assert.deepEqual(niceCountScale(0, 4).ticks, [0, 1, 2, 3, 4]);
  assert.deepEqual(niceCountScale(1, 4), { step: 1, top: 1, ticks: [0, 1] });
  assert.deepEqual(niceCountScale(4, 4), { step: 1, top: 4, ticks: [0, 1, 2, 3, 4] });
  assert.deepEqual(niceCountScale(5, 4), { step: 2, top: 6, ticks: [0, 2, 4, 6] });
  assert.deepEqual(niceCountScale(13, 4), { step: 5, top: 15, ticks: [0, 5, 10, 15] });
  for (const max of [1, 2, 3, 7, 12, 25, 100]) {
    const s = niceCountScale(max, 4);
    assert.equal(s.ticks.every((t) => Number.isInteger(t)), true);
    assert.equal(s.top >= max, true);
  }
});
