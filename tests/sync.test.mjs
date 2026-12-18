import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSyncPayments,
  normalizeSyncTrainings,
  mergeSyncRecords,
  syncListCoveredBy,
  splitSyncSnapshot,
  parseSnapshotResponse,
  parsePushResponse,
} from '../js/sync.js';

const pay = (over = {}) => ({
  id: 'p1',
  name: 'Интернет',
  amount: 700,
  block: 8,
  date: '2026-12-05',
  paid: true,
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
  ...over,
});

const mark = (over = {}) => ({
  id: 't1',
  paymentId: 'p1',
  date: '2026-12-06',
  createdAt: 1700000000100,
  updatedAt: 1700000000100,
  ...over,
});

const tomb = (id, updatedAt) => ({ id, deleted: true, updatedAt });

test('normalizeSyncPayments: валидные записи, блок, старый kind, надгробия и фильтрация мусора', () => {
  assert.equal(normalizeSyncPayments(null), null);
  const out = normalizeSyncPayments([
    pay(),
    pay({ id: 'p2', name: '  Курс ', amount: 1500.5, block: 'нечто', paid: 'да', createdAt: 0, updatedAt: 5 }),
    pay({ id: 'p3', name: 'Старое', block: undefined, kind: 'month', date: '2026-01-01' }),
    pay({ id: 'p1', name: 'Дубль id', date: '2026-02-02' }),
    { id: 'gone', deleted: true, updatedAt: 42 },
    { id: 'bad-tomb', deleted: true },
    null,
    { name: '', amount: 10, date: '2026-01-01' },
    { name: 'Плохая дата', amount: 10, date: '2026-02-30' },
    { name: 'Нулевая сумма', amount: 0, date: '2026-01-01' },
  ]);
  assert.equal(out.length, 4);
  assert.equal(out[0].name, 'Интернет');
  assert.equal(out[0].amount, 700);
  assert.equal(out[0].block, 8);
  assert.equal(out[0].updatedAt, 1700000000000);
  assert.equal('kind' in out[0], false);
  assert.equal(out[1].name, 'Курс');
  assert.equal(out[1].amount, 1500.5);
  assert.equal(out[1].block, 1);
  assert.equal(out[1].paid, false);
  assert.equal(out[1].updatedAt, 5);
  assert.equal(out[2].id, 'p3');
  assert.equal(out[2].block, 1);
  assert.equal(out[2].paid, true);
  assert.deepEqual(out[3], tomb('gone', 42));
});

test('normalizeSyncTrainings: фильтрация сирот, дублей, мусора; надгробия сохраняются', () => {
  const payments = normalizeSyncPayments([pay({ id: 'p1' }), pay({ id: 'p2' })]);
  assert.equal(normalizeSyncTrainings(null, payments), null);
  const out = normalizeSyncTrainings(
    [
      mark({ id: 't1', paymentId: 'p1' }),
      mark({ id: 't1', paymentId: 'p1', date: '2026-12-07' }), // дубль id
      mark({ id: 't2', paymentId: 'нет', date: '2026-12-07' }), // сирота
      mark({ id: 't3', paymentId: 'p2', date: '2026-02-30' }), // плохая дата
      mark({ id: '', paymentId: 'p2', date: '2026-12-08' }), // id будет сгенерирован
      { id: 'gone-t', deleted: true, updatedAt: 77 },
      null,
    ],
    payments,
  );
  assert.equal(out.length, 3);
  assert.equal(out[0].id, 't1');
  assert.equal(out[0].paymentId, 'p1');
  assert.equal(out[0].updatedAt, 1700000000100);
  assert.equal(out[1].paymentId, 'p2');
  assert.equal(out[1].date, '2026-12-08');
  assert.ok(out[1].id);
  assert.notEqual(out[1].id, 't1');
  assert.deepEqual(out[2], tomb('gone-t', 77));
});

test('parseSnapshotResponse: принимает только v3 с оплатами и тренировками', () => {
  const ok = parseSnapshotResponse(
    JSON.stringify({
      ok: true,
      v: 3,
      id: 1,
      updated_at: '2026-12-17T10:00:00.000Z',
      payments: [pay(), { id: 'gone', deleted: true, updatedAt: 50 }],
      trainings: [mark(), mark({ id: 't2', paymentId: 'нет' }), { id: 'tg', deleted: true, updatedAt: 60 }],
    }),
  );
  assert.ok(ok);
  assert.equal(ok.updatedAt, '2026-12-17T10:00:00.000Z');
  assert.equal(ok.payments.length, 2);
  assert.equal(ok.payments[0].id, 'p1');
  assert.equal(ok.payments[0].block, 8);
  assert.deepEqual(ok.payments[1], tomb('gone', 50));
  assert.equal(ok.trainings.length, 2);
  assert.equal(ok.trainings[0].id, 't1');
  assert.deepEqual(ok.trainings[1], tomb('tg', 60));

  const empty = parseSnapshotResponse(JSON.stringify({ ok: true, v: 3, payments: [], trainings: [], updated_at: null }));
  assert.ok(empty);
  assert.equal(empty.updatedAt, null);
  assert.deepEqual(empty.payments, []);
  assert.deepEqual(empty.trainings, []);

  // Старый сервер (v2 и ниже) — ответ не принимается, чтобы не потерять данные.
  assert.equal(parseSnapshotResponse(JSON.stringify({ ok: true, v: 2, payments: [pay()], trainings: [], updated_at: null })), null);
  assert.equal(parseSnapshotResponse(JSON.stringify({ ok: true, payments: [pay()], updated_at: null })), null);
  assert.equal(parseSnapshotResponse(JSON.stringify({ ok: true, v: 3, payments: [pay()], updated_at: null })), null);

  assert.equal(parseSnapshotResponse('не json'), null);
  assert.equal(parseSnapshotResponse(JSON.stringify({ ok: false, error: 'forbidden' })), null);
  assert.equal(parseSnapshotResponse(JSON.stringify({ ok: true, v: 3 })), null);
  assert.equal(parseSnapshotResponse(JSON.stringify({ ok: true, v: 3, payments: 'x', trainings: [] })), null);
  assert.equal(parseSnapshotResponse(JSON.stringify({ ok: true, v: 3, payments: [], trainings: 'x' })), null);
});

test('parsePushResponse: ответ doPost v3 с объединённым снимком; старый скрипт не принимается', () => {
  const ok = parsePushResponse(
    JSON.stringify({
      ok: true,
      v: 3,
      updated_at: '2026-12-17T10:00:00.000Z',
      count: 1,
      trainings_count: 2,
      payments: [pay()],
      trainings: [mark()],
    }),
  );
  assert.ok(ok);
  assert.equal(ok.updatedAt, '2026-12-17T10:00:00.000Z');
  assert.equal(ok.count, 1);
  assert.equal(ok.trainingsCount, 2);
  assert.equal(ok.payments.length, 1);
  assert.equal(ok.trainings.length, 1);
  const minimal = parsePushResponse(JSON.stringify({ ok: true, v: 3, payments: [pay(), tomb('x', 1)], trainings: [] }));
  assert.equal(minimal.count, 1);
  assert.equal(minimal.trainingsCount, 0);
  assert.equal(parsePushResponse(JSON.stringify({ ok: true, v: 2, updated_at: '2026-12-17T10:00:00.000Z', count: 1 })), null);
  assert.equal(parsePushResponse(JSON.stringify({ ok: true, updated_at: '2026-12-17T10:00:00.000Z', count: 1 })), null);
  assert.equal(parsePushResponse(JSON.stringify({ ok: false, error: 'forbidden' })), null);
  assert.equal(parsePushResponse('<html>'), null);
});

test('mergeSyncRecords: побеждает более свежий updatedAt, при равенстве — надгробие и детерминизм', () => {
  const local = [
    pay({ id: 'a', name: 'Локальная', updatedAt: 10 }),
    pay({ id: 'b', name: 'Локальная', updatedAt: 20 }),
    tomb('c', 30),
    tomb('d', 40),
  ];
  const remote = [
    pay({ id: 'a', name: 'Удалённая', updatedAt: 15 }),
    pay({ id: 'b', name: 'Удалённая', updatedAt: 5 }),
    pay({ id: 'c', name: 'Воскресшая', updatedAt: 25 }),
    tomb('d', 40),
    pay({ id: 'e', name: 'Только удалённая', amount: 100, updatedAt: 7 }),
  ];
  const merged = mergeSyncRecords(local, remote);
  assert.deepEqual(
    merged.map((r) => [r.id, r.deleted === true ? 'deleted' : r.name, r.updatedAt]),
    [
      ['a', 'Удалённая', 15],
      ['b', 'Локальная', 20],
      ['c', 'deleted', 30],
      ['d', 'deleted', 40],
      ['e', 'Только удалённая', 7],
    ],
  );
  // При равном updatedAt надгробие важнее активной записи.
  const tie = mergeSyncRecords([pay({ id: 'x', updatedAt: 5 })], [tomb('x', 5)]);
  assert.deepEqual(tie, [tomb('x', 5)]);
  // Исходные списки не мутируются.
  assert.equal(local.length, 4);
  assert.equal(remote.length, 5);
});

test('syncListCoveredBy: определяет, есть ли в объединении что-то новое относительно базы', () => {
  const base = [pay({ id: 'a', updatedAt: 10 }), tomb('b', 20)];
  assert.equal(syncListCoveredBy(base, base), true);
  assert.equal(syncListCoveredBy([pay({ id: 'a', updatedAt: 10 })], base), true);
  assert.equal(syncListCoveredBy([...base, pay({ id: 'c', updatedAt: 1 })], base), false);
  assert.equal(syncListCoveredBy([pay({ id: 'a', name: 'Другая', updatedAt: 10 }), tomb('b', 20)], base), false);
  assert.equal(syncListCoveredBy([], base), true);
});

test('splitSyncSnapshot: раскладывает активные записи и надгробия, сироты-отметки → надгробия', () => {
  const snap = splitSyncSnapshot(
    [pay({ id: 'a' }), tomb('gone', 11)],
    [mark({ id: 't1', paymentId: 'a' }), mark({ id: 't2', paymentId: 'gone' }), tomb('t3', 12)],
  );
  assert.deepEqual(snap.payments.map((p) => p.id), ['a']);
  assert.equal('deleted' in snap.payments[0], false);
  assert.deepEqual(snap.deletedPayments, [{ id: 'gone', updatedAt: 11 }]);
  assert.deepEqual(snap.trainings.map((t) => t.id), ['t1']);
  assert.equal('deleted' in snap.trainings[0], false);
  assert.deepEqual(snap.deletedTrainings, [
    { id: 't2', updatedAt: 1700000000100 },
    { id: 't3', updatedAt: 12 },
  ]);
});
