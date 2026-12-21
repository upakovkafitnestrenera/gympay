// Синхронизация оплат, отметок тренировок и событий расписания с облачным хранилищем (doGet / doPost).
// Версия протокола 3: каждая запись имеет updatedAt, удаления — надгробия (deleted: true);
// несколько устройств с одним кодом объединяют изменения без потери данных.
// Старый сервер может не знать о событиях (в ответе нет поля events) — тогда они
// остаются только на устройстве и не считаются потерянными. Приложение работает офлайн.

import { normalizePayment, normalizeTraining, normalizeTombstone, normalizeEvent } from './storage.js';
import { isTrainingFormat } from './logic.js';
import { normalizeCode } from './codes.js';
import { SYNC_URL } from './config.js';

const REQUEST_TIMEOUT_MS = 20000;
export const SYNC_VERSION = 3;

export function syncEnabled() {
  return typeof SYNC_URL === 'string' && /^https?:\/\//i.test(SYNC_URL.trim());
}

/** Каноническая строка записи для сравнения (одинаковые id и updatedAt → одинаковые данные). */
function canonicalRecord(rec) {
  if (!rec || !rec.id) return '';
  if (rec.deleted === true) return `0|${rec.id}|${rec.updatedAt || 0}`;
  if (rec.paymentId !== undefined && rec.name === undefined) {
    return `1|${rec.id}|${rec.updatedAt || 0}|${rec.paymentId}|${rec.date}|${rec.createdAt || 0}`;
  }
  if (rec.title !== undefined || rec.start !== undefined || rec.duration !== undefined) {
    return `2|${rec.id}|${rec.updatedAt || 0}|${rec.title}|${rec.date}|${rec.start}|${rec.duration}|${rec.createdAt || 0}`;
  }
  return `1|${rec.id}|${rec.updatedAt || 0}|${rec.name}|${rec.amount}|${rec.format || rec.block}|${rec.block}|${rec.date}|${rec.paid}|${rec.createdAt || 0}`;
}

export function syncRecordEqual(a, b) {
  return canonicalRecord(a) === canonicalRecord(b);
}

/**
 * Нормализует массив оплат из ответа/запроса (активные записи и надгробия).
 * Некорректные записи отбрасываются.
 */
export function normalizeSyncPayments(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  const ids = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    if (item.deleted === true) {
      const t = normalizeTombstone(item);
      if (!t || ids.has(t.id)) continue;
      ids.add(t.id);
      out.push({ id: t.id, deleted: true, updatedAt: t.updatedAt });
      continue;
    }
    const p = normalizePayment(item);
    if (!p || ids.has(p.id)) continue;
    if (Number.isFinite(item.updatedAt) && item.updatedAt >= 0) p.updatedAt = item.updatedAt;
    ids.add(p.id);
    out.push(p);
  }
  return out;
}

/** Нормализует массив отметок тренировок (активные и надгробия). Сироты отбрасываются. */
export function normalizeSyncTrainings(raw, payments) {
  if (!Array.isArray(raw)) return null;
  // Отметки тренировок допустимы только для тренировочных форматов (не для ведения).
  const activePayIds = new Set(
    (payments || []).filter((p) => p && !p.deleted && isTrainingFormat(p)).map((p) => p.id),
  );
  const out = [];
  const ids = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    if (item.deleted === true) {
      const t = normalizeTombstone(item);
      if (!t || ids.has(t.id)) continue;
      ids.add(t.id);
      out.push({ id: t.id, deleted: true, updatedAt: t.updatedAt });
      continue;
    }
    const t = normalizeTraining(item);
    if (!t || !activePayIds.has(t.paymentId) || ids.has(t.id)) continue;
    if (Number.isFinite(item.updatedAt) && item.updatedAt >= 0) t.updatedAt = item.updatedAt;
    ids.add(t.id);
    out.push(t);
  }
  return out;
}

/** Нормализует массив событий расписания (активные записи и надгробия). */
export function normalizeSyncEvents(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  const ids = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    if (item.deleted === true) {
      const t = normalizeTombstone(item);
      if (!t || ids.has(t.id)) continue;
      ids.add(t.id);
      out.push({ id: t.id, deleted: true, updatedAt: t.updatedAt });
      continue;
    }
    const ev = normalizeEvent(item);
    if (!ev || ids.has(ev.id)) continue;
    if (Number.isFinite(item.updatedAt) && item.updatedAt >= 0) ev.updatedAt = item.updatedAt;
    ids.add(ev.id);
    out.push(ev);
  }
  return out;
}

/**
 * Объединяет два набора записей (локальный и удалённый) по id:
 * побеждает запись с большим updatedAt; при равенстве — детерминированно
 * (надгробие важнее активной, затем лексикографическое сравнение).
 */
export function mergeSyncRecords(localList, remoteList) {
  const map = new Map();
  const consider = (rec) => {
    if (!rec || typeof rec !== 'object' || !rec.id) return;
    const prev = map.get(rec.id);
    if (!prev) {
      map.set(rec.id, rec);
      return;
    }
    const a = Number(rec.updatedAt) || 0;
    const b = Number(prev.updatedAt) || 0;
    if (a > b) {
      map.set(rec.id, rec);
      return;
    }
    if (a < b) return;
    // При равном updatedAt надгробие важнее активной записи, иначе — детерминированно.
    const recDel = rec.deleted === true;
    const prevDel = prev.deleted === true;
    if (recDel !== prevDel) {
      if (recDel) map.set(rec.id, rec);
      return;
    }
    if (canonicalRecord(rec) > canonicalRecord(prev)) map.set(rec.id, rec);
  };
  for (const r of localList || []) consider(r);
  for (const r of remoteList || []) consider(r);
  return [...map.values()];
}

/** Есть ли в merged записи, которых нет в base (или они отличаются) — значит нужна отправка. */
export function syncListCoveredBy(mergedList, baseList) {
  const baseMap = new Map();
  for (const rec of baseList || []) if (rec && rec.id) baseMap.set(rec.id, rec);
  for (const rec of mergedList || []) {
    const base = rec && rec.id ? baseMap.get(rec.id) : null;
    if (!base || !syncRecordEqual(rec, base)) return false;
  }
  return true;
}

/**
 * Разделяет объединённый список на активные записи и надгробия для локального
 * хранилища. Активные отметки без активной оплаты превращаются в надгробия.
 */
export function splitSyncSnapshot(paymentsList, trainingsList, eventsList = []) {
  const payments = [];
  const deletedPayments = [];
  for (const rec of paymentsList || []) {
    if (!rec || !rec.id) continue;
    if (rec.deleted === true) {
      deletedPayments.push({ id: rec.id, updatedAt: Number(rec.updatedAt) || 0 });
    } else {
      const copy = { ...rec };
      delete copy.deleted;
      payments.push(copy);
    }
  }
  const activePayIds = new Set(payments.map((p) => p.id));
  const trainings = [];
  const deletedTrainings = [];
  const deletedTrainIds = new Set();
  for (const rec of trainingsList || []) {
    if (!rec || !rec.id) continue;
    if (rec.deleted === true) {
      if (deletedTrainIds.has(rec.id)) continue;
      deletedTrainIds.add(rec.id);
      deletedTrainings.push({ id: rec.id, updatedAt: Number(rec.updatedAt) || 0 });
    } else if (activePayIds.has(rec.paymentId)) {
      const copy = { ...rec };
      delete copy.deleted;
      trainings.push(copy);
    } else {
      if (deletedTrainIds.has(rec.id)) continue;
      deletedTrainIds.add(rec.id);
      deletedTrainings.push({ id: rec.id, updatedAt: Number(rec.updatedAt) || 0 });
    }
  }
  const events = [];
  const deletedEvents = [];
  const deletedEventIds = new Set();
  for (const rec of eventsList || []) {
    if (!rec || !rec.id) continue;
    if (rec.deleted === true) {
      if (deletedEventIds.has(rec.id)) continue;
      deletedEventIds.add(rec.id);
      deletedEvents.push({ id: rec.id, updatedAt: Number(rec.updatedAt) || 0 });
    } else {
      const copy = { ...rec };
      delete copy.deleted;
      events.push(copy);
    }
  }
  return { payments, trainings, deletedPayments, deletedTrainings, events, deletedEvents };
}

/**
 * Разбирает ответ doGet (v3). Возвращает { ok: true, payments, trainings, updatedAt } или null.
 * Ответ старого скрипта (v2 и ниже) не принимается, чтобы не затереть данные.
 */
export function parseSnapshotResponse(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || data.ok !== true || data.v !== SYNC_VERSION) return null;
  const payments = normalizeSyncPayments(data.payments);
  if (!payments) return null;
  const trainings = normalizeSyncTrainings(data.trainings, payments);
  if (!trainings) return null;
  // Старый сервер не присылает events — null означает «события сервер не поддерживает».
  const events = Array.isArray(data.events) ? normalizeSyncEvents(data.events) : null;
  const onboardingDone = typeof data.onboarding_done === 'boolean' ? data.onboarding_done : null;
  return {
    ok: true,
    payments,
    trainings,
    events,
    onboardingDone,
    updatedAt:
      typeof data.updated_at === 'string' && data.updated_at.trim() ? data.updated_at.trim() : null,
  };
}

/** Разбирает ответ doPost (v3) с объединённым снимком. */
export function parsePushResponse(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || data.ok !== true || data.v !== SYNC_VERSION) return null;
  const payments = normalizeSyncPayments(data.payments);
  if (!payments) return null;
  const trainings = normalizeSyncTrainings(data.trainings, payments);
  if (!trainings) return null;
  const events = Array.isArray(data.events) ? normalizeSyncEvents(data.events) : null;
  return {
    ok: true,
    payments,
    trainings,
    events,
    onboardingDone: typeof data.onboarding_done === 'boolean' ? data.onboarding_done : null,
    updatedAt:
      typeof data.updated_at === 'string' && data.updated_at.trim() ? data.updated_at.trim() : null,
    count: Number.isFinite(data.count) ? data.count : payments.filter((p) => !p.deleted).length,
    trainingsCount: Number.isFinite(data.trainings_count)
      ? data.trainings_count
      : trainings.filter((t) => !t.deleted).length,
  };
}

async function requestText(url, options) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
  try {
    const res = await fetch(url, {
      ...options,
      cache: 'no-store',
      redirect: 'follow',
      signal: controller ? controller.signal : undefined,
    });
    if (!res || !res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Загружает последний объединённый снимок оплат и отметок этого кода с сервера. */
export async function pullSnapshot(id, code) {
  if (!syncEnabled()) return { ok: false, error: 'disabled' };
  try {
    const url = new URL(SYNC_URL.trim());
    url.searchParams.set('id', String(id));
    url.searchParams.set('code', String(code));
    url.searchParams.set('t', String(Date.now()));
    const text = await requestText(url.toString(), { method: 'GET' });
    const parsed = text === null ? null : parseSnapshotResponse(text);
    if (!parsed) return { ok: false, error: 'request_failed' };
    return parsed;
  } catch {
    return { ok: false, error: 'bad_url' };
  }
}

/**
 * Отправляет локальные записи (активные и надгробия) на сервер.
 * Сервер объединяет их со своим снимком и возвращает объединённый результат.
 */
export async function pushSnapshot(id, code, payments, trainings = [], events = [], onboardingDone = false) {
  if (!syncEnabled()) return { ok: false, error: 'disabled' };
  try {
    const body = JSON.stringify({ id, code, payments, trainings, events, onboarding_done: onboardingDone === true });
    const text = await requestText(SYNC_URL.trim(), {
      method: 'POST',
      // text/plain — простой CORS-запрос без preflight, который принимает сервер.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
    });
    const parsed = text === null ? null : parsePushResponse(text);
    if (!parsed) return { ok: false, error: 'request_failed' };
    return parsed;
  } catch {
    return { ok: false, error: 'request_failed' };
  }
}

/* --------------------- Доступ и администрирование --------------------- */

async function postAction(payload) {
  if (!syncEnabled()) return { ok: false, error: 'disabled' };
  try {
    const text = await requestText(SYNC_URL.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (text === null) return null;
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return null;
    }
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

/**
 * Проверка/активация кода на сервере. Возвращает ответ с action: 'access'
 * (в т.ч. { ok:false, error:'forbidden' }), либо { ok:false, error:'unsupported' } —
 * если сервер ещё старой версии и не знает про доступы.
 */
export async function fetchLicense(code) {
  const data = await postAction({ action: 'access', code: normalizeCode(code) });
  if (!data) return { ok: false, error: 'request_failed' };
  if (data.action !== 'access') return { ok: false, error: 'unsupported' };
  return data;
}

export async function adminList(code) {
  const data = await postAction({ action: 'admin_list', code: normalizeCode(code) });
  if (!data) return { ok: false, error: 'request_failed' };
  if (data.action !== 'admin_list') return { ok: false, error: 'unsupported' };
  return data;
}

export async function adminCreate(code, count = 1) {
  const data = await postAction({ action: 'admin_create', code: normalizeCode(code), count });
  if (!data) return { ok: false, error: 'request_failed' };
  if (data.action !== 'admin_create') return { ok: false, error: 'unsupported' };
  return data;
}

export async function adminUpdate(code, payload = {}) {
  const data = await postAction({ action: 'admin_update', code: normalizeCode(code), ...payload });
  if (!data) return { ok: false, error: 'request_failed' };
  if (data.action !== 'admin_update') return { ok: false, error: 'unsupported' };
  return data;
}
