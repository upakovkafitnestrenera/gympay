import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DATA_KEY,
  DATA_OWNER_KEY,
  SCHEDULE_KEY,
  normalizePayment,
  loadDataForIdentity,
  saveDataForIdentity,
  loadDataOwner,
  saveDataOwner,
  clearActiveData,
  dataKeyForIdentity,
  normalizeTraining,
  normalizeEvent,
  normalizeTombstone,
  loadData,
  saveData,
  loadScheduleSettings,
  saveScheduleSettings,
  FONT_SIZE_KEY,
  SOUND_KEY,
  FONT_SIZES,
  DEFAULT_FONT_SIZE,
  normalizeFontSize,
  loadFontSize,
  saveFontSize,
  loadSoundEnabled,
  saveSoundEnabled,
  ONBOARDING_KEY,
  LAST_PAGE_KEY,
  MAIN_PAGES,
  loadOnboarding,
  saveOnboarding,
  loadLastPage,
  saveLastPage,
  LICENSE_KEY,
  loadLicense,
  saveLicense,
} from '../js/storage.js';

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('normalizePayment: формат из format/block/kind, старые записи → 1 тренировка, updatedAt', () => {
  const p1 = normalizePayment({ id: 'a', name: '  Костя ', amount: '5 000', block: 8, date: '2026-01-02', paid: true, createdAt: 5 });
  assert.deepEqual(p1, { id: 'a', name: 'Костя', amount: 5000, format: '8', block: 8, date: '2026-01-02', paid: true, createdAt: 5, updatedAt: 5 });
  const oldMonth = normalizePayment({ id: 'b', name: 'Старое', amount: 100, kind: 'month', date: '2026-01-01', paid: false });
  assert.equal(oldMonth.block, 1);
  assert.equal(oldMonth.format, '1');
  assert.equal('kind' in oldMonth, false);
  assert.ok(oldMonth.updatedAt > 0);
  const service = normalizePayment({ id: 's', name: 'Ведение', amount: 3000, format: '3m', block: 1, date: '2026-01-03', paid: true, createdAt: 6 });
  assert.equal(service.format, '3m');
  assert.equal(service.block, 1);
  const year = normalizePayment({ id: 'y', name: 'Год', amount: 12000, format: '1y', date: '2026-01-04', paid: true, createdAt: 7 });
  assert.equal(year.format, '1y');
  assert.equal(year.block, 1);
  const stamped = normalizePayment({ id: 'c', name: 'X', amount: 10, block: 4, date: '2026-01-01', createdAt: 5, updatedAt: 99 });
  assert.equal(stamped.updatedAt, 99);
  assert.equal(stamped.format, '4');
  const badBlock = normalizePayment({ id: 'c', name: 'X', amount: 10, block: 5, date: '2026-01-01' });
  assert.equal(badBlock.block, 1);
  assert.equal(badBlock.format, '1');
  assert.equal(normalizePayment({ name: '', amount: 10, date: '2026-01-01' }), null);
  assert.equal(normalizePayment({ name: 'X', amount: 0, date: '2026-01-01' }), null);
  assert.equal(normalizePayment({ name: 'X', amount: 10, date: '2026-02-30' }), null);
});

test('normalizeTraining: привязка к оплате, дата, id, updatedAt', () => {
  const t = normalizeTraining({ id: 't1', paymentId: 'p1', date: '2026-01-04', createdAt: 10 });
  assert.deepEqual(t, { id: 't1', paymentId: 'p1', date: '2026-01-04', createdAt: 10, updatedAt: 10 });
  const noId = normalizeTraining({ paymentId: 'p1', date: '2026-01-04' });
  assert.ok(noId.id);
  assert.equal(noId.createdAt > 0, true);
  assert.equal(normalizeTraining({ id: 'x', paymentId: '', date: '2026-01-04' }), null);
  assert.equal(normalizeTraining({ id: 'x', paymentId: 'p1', date: '2026-02-30' }), null);
  assert.equal(normalizeTraining(null), null);
});

test('normalizeEvent: заголовок, дата, время начала кратно 30 мин, длительность из списка', () => {
  const ev = normalizeEvent({ id: 'e1', title: '  Тренировка  ', date: '2026-12-18', start: 480, duration: 90, createdAt: 7 });
  assert.deepEqual(ev, {
    id: 'e1',
    title: 'Тренировка',
    date: '2026-12-18',
    start: 480,
    duration: 90,
    createdAt: 7,
    updatedAt: 7,
  });
  assert.equal(normalizeEvent({ title: '', date: '2026-12-18', start: 480, duration: 60 }), null);
  assert.equal(normalizeEvent({ title: 'X', date: '2026-02-30', start: 480, duration: 60 }), null);
  assert.equal(normalizeEvent({ title: 'X', date: '2026-12-18', start: 470, duration: 60 }), null);
  assert.equal(normalizeEvent({ title: 'X', date: '2026-12-18', start: 1440, duration: 60 }), null);
  assert.equal(normalizeEvent({ title: 'X', date: '2026-12-18', start: 480, duration: 45 }), null);
  assert.equal(normalizeEvent({ title: 'X', date: '2026-12-18', start: 480, duration: 60, deleted: true }), null);
  assert.equal(normalizeEvent(null), null);
  assert.equal(normalizeTombstone({ id: 'p1', updatedAt: 5, deleted: true }).id, 'p1');
  assert.equal(normalizeTombstone({ id: '', updatedAt: 5 }), null);
  assert.equal(normalizeTombstone({ id: 'x' }), null);
  assert.equal(normalizeTombstone({ id: 'x', updatedAt: 'плохо' }), null);
});

test('loadData: старый формат version 1 с kind читается как version 3 с block 1', () => {
  globalThis.localStorage = makeStorage();
  localStorage.setItem(
    DATA_KEY,
    JSON.stringify({
      version: 1,
      payments: [
        { id: 'p1', name: 'Костя', amount: 5000, kind: 'month', date: '2026-01-02', paid: true, createdAt: 5 },
        { id: 'p2', name: 'Дима', amount: 1000, kind: 'once', date: '2026-01-01', paid: false, createdAt: 3 },
      ],
    }),
  );
  const d = loadData();
  assert.equal(d.version, 3);
  assert.deepEqual(d.trainings, []);
  assert.deepEqual(d.events, []);
  assert.deepEqual(d.deletedPayments, []);
  assert.deepEqual(d.deletedTrainings, []);
  assert.deepEqual(
    d.payments.map((p) => [p.name, p.block, p.paid, 'kind' in p, p.updatedAt]),
    [
      ['Костя', 1, true, false, 5],
      ['Дима', 1, false, false, 3],
    ],
  );
});

test('loadData: отметки без оплаты и с плохой датой отбрасываются, дубли id получают новый id', () => {
  globalThis.localStorage = makeStorage();
  localStorage.setItem(
    DATA_KEY,
    JSON.stringify({
      version: 2,
      payments: [{ id: 'p1', name: 'Костя', amount: 5000, block: 4, date: '2026-01-02', paid: true, createdAt: 5 }],
      trainings: [
        { id: 't1', paymentId: 'p1', date: '2026-01-04', createdAt: 1 },
        { id: 't1', paymentId: 'p1', date: '2026-01-06', createdAt: 2 },
        { id: 't2', paymentId: 'нет', date: '2026-01-05', createdAt: 3 },
        { id: 't3', paymentId: 'p1', date: '2026-02-30', createdAt: 4 },
        null,
      ],
    }),
  );
  const d = loadData();
  assert.equal(d.payments.length, 1);
  assert.equal(d.payments[0].block, 4);
  assert.equal(d.trainings.length, 2);
  assert.equal(new Set(d.trainings.map((t) => t.id)).size, 2);
  assert.deepEqual(d.trainings.map((t) => t.date), ['2026-01-04', '2026-01-06']);

  globalThis.localStorage = makeStorage();
  assert.deepEqual(loadData(), {
    version: 3,
    payments: [],
    trainings: [],
    events: [],
    deletedPayments: [],
    deletedTrainings: [],
    deletedEvents: [],
  });
});

test('loadData: события расписания и надгробия читаются и фильтруются', () => {
  globalThis.localStorage = makeStorage();
  localStorage.setItem(
    DATA_KEY,
    JSON.stringify({
      version: 3,
      payments: [{ id: 'p1', name: 'Костя', amount: 5000, block: 4, date: '2026-01-02', paid: true, createdAt: 5, updatedAt: 5 }],
      trainings: [],
      events: [
        { id: 'e1', title: 'Зал', date: '2026-12-18', start: 480, duration: 60, createdAt: 1, updatedAt: 1 },
        { id: 'e1', title: 'Дубль', date: '2026-12-18', start: 600, duration: 60, createdAt: 2 },
        { id: 'e2', title: 'Плохая', date: '2026-12-18', start: 481, duration: 60 },
        null,
      ],
      deletedEvents: [
        { id: 'e1', updatedAt: 1 }, // активная запись важнее надгробия
        { id: 'eold', updatedAt: 10 },
        { id: 'eold', updatedAt: 30 }, // берётся более свежее
        { id: '', updatedAt: 5 },
      ],
      deletedPayments: [
        { id: 'p1', updatedAt: 1 }, // активная запись важнее надгробия
        { id: 'old', updatedAt: 10 },
        { id: 'old', updatedAt: 20 }, // берётся более свежее
        { id: '', updatedAt: 5 },
      ],
      deletedTrainings: [{ id: 'told', updatedAt: 7 }],
    }),
  );
  const d = loadData();
  assert.equal(d.payments.length, 1);
  assert.equal(d.trainings.length, 0);
  assert.equal(d.events.length, 2);
  assert.equal(new Set(d.events.map((e) => e.id)).size, 2);
  assert.deepEqual(d.deletedPayments, [{ id: 'old', updatedAt: 20 }]);
  assert.deepEqual(d.deletedTrainings, [{ id: 'told', updatedAt: 7 }]);
  assert.deepEqual(d.deletedEvents, [{ id: 'eold', updatedAt: 30 }]);
});

test('saveData: пишет version 3 с оплатами, отметками, событиями и надгробиями', () => {
  globalThis.localStorage = makeStorage();
  const data = {
    payments: [{ id: 'p1', name: 'Костя', amount: 5000, block: 4, date: '2026-01-02', paid: true, createdAt: 5, updatedAt: 5 }],
    trainings: [{ id: 't1', paymentId: 'p1', date: '2026-01-04', createdAt: 10, updatedAt: 10 }],
    events: [{ id: 'e1', title: 'Зал', date: '2026-12-18', start: 480, duration: 60, createdAt: 1, updatedAt: 1 }],
    deletedPayments: [{ id: 'x', updatedAt: 2 }],
    deletedTrainings: [{ id: 'y', updatedAt: 3 }],
    deletedEvents: [{ id: 'z', updatedAt: 4 }],
  };
  assert.equal(saveData(data), true);
  const raw = JSON.parse(localStorage.getItem(DATA_KEY));
  assert.equal(raw.version, 3);
  assert.deepEqual(raw.payments, data.payments);
  assert.deepEqual(raw.trainings, data.trainings);
  assert.deepEqual(raw.events, data.events);
  assert.deepEqual(raw.deletedPayments, data.deletedPayments);
  assert.deepEqual(raw.deletedTrainings, data.deletedTrainings);
  assert.deepEqual(raw.deletedEvents, data.deletedEvents);
  assert.equal(saveData({ payments: [] }), true);
  assert.deepEqual(JSON.parse(localStorage.getItem(DATA_KEY)), {
    version: 3,
    payments: [],
    trainings: [],
    events: [],
    deletedPayments: [],
    deletedTrainings: [],
    deletedEvents: [],
  });
});

test('настройки расписания хранятся локально отдельным ключом', () => {
  globalThis.localStorage = makeStorage();
  assert.equal(localStorage.getItem(SCHEDULE_KEY), null);
  assert.deepEqual(loadScheduleSettings(), { view: 'day', from: 7, to: 23 });
  assert.equal(saveScheduleSettings({ view: 'week', from: 8, to: 21 }), true);
  assert.deepEqual(JSON.parse(localStorage.getItem(SCHEDULE_KEY)), { view: 'week', from: 8, to: 21 });
  assert.deepEqual(loadScheduleSettings(), { view: 'week', from: 8, to: 21 });
  localStorage.setItem(SCHEDULE_KEY, 'не json');
  assert.deepEqual(loadScheduleSettings(), { view: 'day', from: 7, to: 23 });
});

test('размер текста: ключ money.font.v1, значения small/medium/large, по умолчанию medium', () => {
  globalThis.localStorage = makeStorage();
  assert.equal(FONT_SIZE_KEY, 'money.font.v1');
  assert.deepEqual(FONT_SIZES, ['small', 'medium', 'large']);
  assert.equal(DEFAULT_FONT_SIZE, 'medium');
  assert.equal(normalizeFontSize('small'), 'small');
  assert.equal(normalizeFontSize('large'), 'large');
  assert.equal(normalizeFontSize('huge'), 'medium');
  assert.equal(normalizeFontSize(null), 'medium');
  assert.equal(localStorage.getItem(FONT_SIZE_KEY), null);
  assert.equal(loadFontSize(), 'medium');
  assert.equal(saveFontSize('small'), true);
  assert.equal(localStorage.getItem(FONT_SIZE_KEY), 'small');
  assert.equal(loadFontSize(), 'small');
  saveFontSize('large');
  assert.equal(loadFontSize(), 'large');
  saveFontSize('unknown');
  assert.equal(localStorage.getItem(FONT_SIZE_KEY), 'medium');
  localStorage.setItem(FONT_SIZE_KEY, 'xxl');
  assert.equal(loadFontSize(), 'medium');
});

test('звуки: ключ money.sound.v1, on/off, по умолчанию включены', () => {
  globalThis.localStorage = makeStorage();
  assert.equal(SOUND_KEY, 'money.sound.v1');
  assert.equal(localStorage.getItem(SOUND_KEY), null);
  assert.equal(loadSoundEnabled(), true);
  assert.equal(saveSoundEnabled(false), true);
  assert.equal(localStorage.getItem(SOUND_KEY), 'off');
  assert.equal(loadSoundEnabled(), false);
  saveSoundEnabled(true);
  assert.equal(localStorage.getItem(SOUND_KEY), 'on');
  assert.equal(loadSoundEnabled(), true);
  localStorage.setItem(SOUND_KEY, 'maybe');
  assert.equal(loadSoundEnabled(), true);
});

test('обучение и последняя страница: отдельные локальные ключи money.onboarding.v1 и money.lastPage.v1', () => {
  globalThis.localStorage = makeStorage();
  assert.equal(ONBOARDING_KEY, 'money.onboarding.v1');
  assert.equal(LAST_PAGE_KEY, 'money.lastPage.v1');
  assert.deepEqual(MAIN_PAGES, ['trainings', 'payments', 'schedule', 'contracts']);

  assert.equal(loadOnboarding(), null);
  assert.equal(loadLastPage(), null);

  const state = { v: 1, done: false, step: 'pay_amount', lessons: { payDone: false } };
  assert.equal(saveOnboarding(state), true);
  assert.deepEqual(loadOnboarding(), state);
  localStorage.setItem(ONBOARDING_KEY, 'not json');
  assert.equal(loadOnboarding(), null);

  assert.equal(saveLastPage('contracts'), true);
  assert.equal(loadLastPage(), 'contracts');
  localStorage.setItem(LAST_PAGE_KEY, 'instructions');
  assert.equal(loadLastPage(), null);
  localStorage.setItem(LAST_PAGE_KEY, 'totals');
  assert.equal(loadLastPage(), null);
  assert.equal(saveLastPage('instructions'), false);
  assert.equal(saveLastPage(''), false);
  assert.equal(loadLastPage(), null);
});

test('лицензия: локальный кэш money.license.v1 (сохранение, чтение, очистка)', () => {
  globalThis.localStorage = makeStorage();
  assert.equal(LICENSE_KEY, 'money.license.v1');
  assert.equal(loadLicense(), null);

  const license = {
    id: 3,
    name: 'Пётр',
    status: 'open',
    admin: false,
    plan: '3m',
    subStart: '2026-12-19',
    subEnd: '2027-03-19',
    serverNow: 1000,
    cachedAt: 2000,
  };
  assert.equal(saveLicense(license), true);
  assert.deepEqual(loadLicense(), license);
  localStorage.setItem(LICENSE_KEY, 'bad json');
  assert.equal(loadLicense(), null);
  saveLicense(license);
  assert.equal(saveLicense(null), true);
  assert.equal(loadLicense(), null);
  assert.equal(localStorage.getItem(LICENSE_KEY), null);
});

test('данные по кодам: копии в money.data.v1.<id>, активный владелец и очистка активных', () => {
  globalThis.localStorage = makeStorage();
  assert.equal(DATA_OWNER_KEY, 'money.dataOwner.v1');
  assert.equal(dataKeyForIdentity(7), 'money.data.v1.7');
  assert.equal(dataKeyForIdentity(0), '');
  assert.equal(dataKeyForIdentity('7'), '');
  assert.equal(loadDataOwner(), null);

  const payA = normalizePayment({ id: 'a1', name: 'Анна', amount: 5000, format: '4', date: '2026-12-10', paid: true, createdAt: 10, updatedAt: 10 });
  const payB = normalizePayment({ id: 'b1', name: 'Борис', amount: 3000, format: '8', date: '2026-12-11', paid: true, createdAt: 20, updatedAt: 20 });
  const dataA = { version: 3, payments: [payA], trainings: [], events: [], deletedPayments: [], deletedTrainings: [] };
  const dataB = { version: 3, payments: [payB], trainings: [], events: [], deletedPayments: [], deletedTrainings: [] };

  assert.equal(saveDataForIdentity(7, dataA), true);
  assert.equal(saveDataForIdentity(8, dataB), true);
  assert.equal(saveDataOwner(7), true);
  assert.equal(loadDataOwner(), 7);
  assert.deepEqual(loadDataForIdentity(7).payments.map((p) => p.id), ['a1']);
  assert.deepEqual(loadDataForIdentity(8).payments.map((p) => p.id), ['b1']);
  assert.deepEqual(loadDataForIdentity(99).payments, []);
  assert.equal(saveDataForIdentity(0, dataA), false);
  assert.equal(loadDataForIdentity(0).payments.length, 0);

  // Активный ключ и копии кодов независимы; очистка активного не удаляет копии.
  saveData(dataA);
  assert.equal(clearActiveData(), true);
  assert.equal(localStorage.getItem(DATA_KEY), null);
  assert.equal(loadData().payments.length, 0);
  assert.deepEqual(loadDataForIdentity(7).payments.map((p) => p.id), ['a1']);
  assert.deepEqual(loadDataForIdentity(8).payments.map((p) => p.id), ['b1']);

  saveDataOwner(null);
  assert.equal(loadDataOwner(), null);
  assert.equal(localStorage.getItem(DATA_OWNER_KEY), null);
  saveDataOwner('7');
  assert.equal(loadDataOwner(), null);
  saveDataOwner(7);
  assert.equal(loadDataOwner(), 7);
});
