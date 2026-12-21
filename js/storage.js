// Хранение данных, темы, привязки кода к устройству, кэша доступов и состояния синхронизации.
// Ключи приложения — с префиксом money.; старые ключи kirill-finance.* один раз переносятся.

import {
  formatOf,
  formatBlock,
  isTrainingFormat,
  isValidDateStr,
  parseAmount,
  normalizeScheduleSettings,
  EVENT_DURATIONS,
  SLOT_MINUTES,
} from './logic.js';

export const DATA_KEY = 'money.data.v1';
export const DATA_OWNER_KEY = 'money.dataOwner.v1';
export const THEME_KEY = 'money.theme';
export const DEVICE_KEY = 'money.device.v1';
export const DEVICE_CODE_KEY = 'money.code.v1';
export const ACCESS_CACHE_KEY = 'money.access.v1';
export const SYNC_KEY = 'money.sync.v1';
export const SCHEDULE_KEY = 'money.schedule.v1';
export const FONT_SIZE_KEY = 'money.font.v1';
export const SOUND_KEY = 'money.sound.v1';
export const ONBOARDING_KEY = 'money.onboarding.v1';
export const LAST_PAGE_KEY = 'money.lastPage.v1';
export const LICENSE_KEY = 'money.license.v1';

/** Основные страницы приложения (без инструкции) — их можно запоминать как последнюю. */
export const MAIN_PAGES = ['trainings', 'payments', 'schedule', 'contracts'];

/** Размеры текста: мелкий (12), средний (14), крупный (16). */
export const FONT_SIZES = ['small', 'medium', 'large'];
export const DEFAULT_FONT_SIZE = 'medium';

const LEGACY_PREFIX = 'kirill-finance.';
const LEGACY_KEYS = {
  [`${LEGACY_PREFIX}data.v1`]: DATA_KEY,
  [`${LEGACY_PREFIX}theme`]: THEME_KEY,
  [`${LEGACY_PREFIX}device.v1`]: DEVICE_KEY,
  [`${LEGACY_PREFIX}access.v1`]: ACCESS_CACHE_KEY,
};

/**
 * Переносит данные старой версии (kirill-finance.*) в новые ключи money.*.
 * Вызывается один раз при загрузке модуля. Старые ключи удаляются.
 */
export function migrateLegacyStorage() {
  if (typeof window === 'undefined') return;
  try {
    for (const [oldKey, newKey] of Object.entries(LEGACY_KEYS)) {
      const oldVal = localStorage.getItem(oldKey);
      if (oldVal === null) continue;
      if (localStorage.getItem(newKey) === null) localStorage.setItem(newKey, oldVal);
      localStorage.removeItem(oldKey);
    }
    // Старые ключи старой модели доступа больше не нужны.
    localStorage.removeItem(`${LEGACY_PREFIX}usedCodes.v1`);
    try {
      sessionStorage.removeItem(`${LEGACY_PREFIX}unlocked`);
    } catch {
      /* sessionStorage может быть недоступен */
    }
  } catch {
    /* localStorage может быть недоступен */
  }
}

migrateLegacyStorage();

export function makeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function stampOf(raw, fallback) {
  if (Number.isFinite(raw && raw.updatedAt) && raw.updatedAt >= 0) return raw.updatedAt;
  if (Number.isFinite(raw && raw.createdAt) && raw.createdAt >= 0) return raw.createdAt;
  return fallback;
}

/**
 * Приводит оплату к каноническому виду; возвращает null, если запись невалидна.
 * Формат: тренировки ('1','2','4','8','10','12','24') и ведение ('1m','3m','6m','1y').
 * Старые записи с kind ('разовая' / 'месяц') и без format получают формат '1'.
 */
export function normalizePayment(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return null;
  const amount = parseAmount(raw.amount);
  if (amount === null) return null;
  if (!isValidDateStr(raw.date)) return null;
  const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  const format = formatOf(raw);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    name,
    amount,
    format,
    block: formatBlock(format),
    date: raw.date,
    paid: raw.paid === true,
    createdAt,
    updatedAt: stampOf(raw, createdAt),
  };
}

/**
 * Приводит отметку тренировки к каноническому виду; возвращает null, если запись невалидна.
 * Отметка привязана к оплате (paymentId); порядок отметок задаётся createdAt.
 */
export function normalizeTraining(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const paymentId = typeof raw.paymentId === 'string' ? raw.paymentId.trim() : '';
  if (!paymentId) return null;
  if (!isValidDateStr(raw.date)) return null;
  const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    paymentId,
    date: raw.date,
    createdAt,
    updatedAt: stampOf(raw, createdAt),
  };
}

/** Приводит событие расписания к каноническому виду; null — если запись невалидна. */
export function normalizeEvent(raw) {
  if (!raw || typeof raw !== 'object' || raw.deleted === true) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : '';
  if (!title) return null;
  if (!isValidDateStr(raw.date)) return null;
  const start = Number(raw.start);
  if (!Number.isInteger(start) || start < 0 || start >= 1440 || start % SLOT_MINUTES !== 0) return null;
  const duration = Number(raw.duration);
  if (!EVENT_DURATIONS.includes(duration)) return null;
  const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    title,
    date: raw.date,
    start,
    duration,
    createdAt,
    updatedAt: stampOf(raw, createdAt),
  };
}

/** Надгробие удалённой записи для синхронизации: { id, updatedAt }. */
export function normalizeTombstone(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id ? raw.id : '';
  if (!id) return null;
  const stamp = raw.updatedAt === undefined || raw.updatedAt === null ? NaN : Number(raw.updatedAt);
  if (!Number.isFinite(stamp) || stamp < 0) return null;
  return { id, updatedAt: stamp };
}

function readTombstones(rawList, activeIds) {
  const out = [];
  if (!Array.isArray(rawList)) return out;
  const map = new Map();
  for (const raw of rawList) {
    const t = normalizeTombstone(raw);
    if (!t || activeIds.has(t.id)) continue;
    const prev = map.get(t.id);
    if (!prev || t.updatedAt > prev.updatedAt) map.set(t.id, t);
  }
  for (const t of map.values()) out.push(t);
  return out;
}

function emptyData() {
  return {
    version: 3,
    payments: [],
    trainings: [],
    events: [],
    deletedPayments: [],
    deletedTrainings: [],
    deletedEvents: [],
  };
}

function readDataFromKey(key) {
  const empty = emptyData();
  let parsed;
  try {
    const text = localStorage.getItem(key);
    if (!text) return empty;
    parsed = JSON.parse(text);
  } catch {
    return empty;
  }
  const payList = parsed && Array.isArray(parsed.payments) ? parsed.payments : [];
  const payments = [];
  const paymentIds = new Set();
  for (const raw of payList) {
    const p = normalizePayment(raw);
    if (!p) continue;
    if (paymentIds.has(p.id)) p.id = makeId();
    paymentIds.add(p.id);
    payments.push(p);
  }
  const payById = new Map(payments.map((p) => [p.id, p]));
  const trainList = parsed && Array.isArray(parsed.trainings) ? parsed.trainings : [];
  const trainings = [];
  const markIds = new Set();
  for (const raw of trainList) {
    const t = normalizeTraining(raw);
    if (!t) continue;
    const pay = payById.get(t.paymentId);
    if (!pay || !isTrainingFormat(pay)) continue;
    if (markIds.has(t.id)) t.id = makeId();
    markIds.add(t.id);
    trainings.push(t);
  }
  const eventList = parsed && Array.isArray(parsed.events) ? parsed.events : [];
  const events = [];
  const eventIds = new Set();
  for (const raw of eventList) {
    const ev = normalizeEvent(raw);
    if (!ev) continue;
    if (eventIds.has(ev.id)) ev.id = makeId();
    eventIds.add(ev.id);
    events.push(ev);
  }
  const deletedPayments = readTombstones(parsed && parsed.deletedPayments, paymentIds);
  const deletedTrainings = readTombstones(parsed && parsed.deletedTrainings, markIds);
  const deletedEvents = readTombstones(parsed && parsed.deletedEvents, eventIds);
  return { version: 3, payments, trainings, events, deletedPayments, deletedTrainings, deletedEvents };
}

function writeDataToKey(key, data) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 3,
        payments: data.payments || [],
        trainings: data.trainings || [],
        events: data.events || [],
        deletedPayments: data.deletedPayments || [],
        deletedTrainings: data.deletedTrainings || [],
        deletedEvents: data.deletedEvents || [],
      }),
    );
    return true;
  } catch {
    return false;
  }
}

function validOwnerId(id) {
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Ключ локальной копии данных конкретного кода доступа. */
export function dataKeyForIdentity(id) {
  const owner = validOwnerId(id);
  return owner ? `${DATA_KEY}.${owner}` : '';
}

/** Загружает данные (версия 3): оплаты, отметки, события и надгробия удалений. */
export function loadData() {
  return readDataFromKey(DATA_KEY);
}

export function saveData(data) {
  return writeDataToKey(DATA_KEY, data);
}

/** Сохранённые данные конкретного кода (для переключения доступа на устройстве). */
export function loadDataForIdentity(id) {
  const key = dataKeyForIdentity(id);
  if (!key) return emptyData();
  return readDataFromKey(key);
}

export function saveDataForIdentity(id, data) {
  const key = dataKeyForIdentity(id);
  if (!key) return false;
  return writeDataToKey(key, data);
}

/** Код, которому принадлежат данные в активном ключе money.data.v1 (или null). */
export function loadDataOwner() {
  try {
    const raw = localStorage.getItem(DATA_OWNER_KEY);
    const id = Number(raw);
    return validOwnerId(id);
  } catch {
    return null;
  }
}

export function saveDataOwner(id) {
  try {
    const owner = validOwnerId(id);
    if (owner) localStorage.setItem(DATA_OWNER_KEY, String(owner));
    else localStorage.removeItem(DATA_OWNER_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Очистить активные данные на устройстве (копии по кодам остаются). */
export function clearActiveData() {
  try {
    localStorage.removeItem(DATA_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Настройки РАСПИСАНИЯ (вид и диапазон часов); хранятся только на устройстве. */
export function loadScheduleSettings() {
  try {
    const raw = localStorage.getItem(SCHEDULE_KEY);
    if (raw) return normalizeScheduleSettings(JSON.parse(raw));
  } catch {
    /* игнорируем */
  }
  return normalizeScheduleSettings(null);
}

export function saveScheduleSettings(settings) {
  try {
    localStorage.setItem(SCHEDULE_KEY, JSON.stringify(normalizeScheduleSettings(settings)));
    return true;
  } catch {
    return false;
  }
}

export function loadTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === 'light' || t === 'dark') return t;
  } catch {
    /* игнорируем */
  }
  return 'dark';
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* игнорируем */
  }
}

export function normalizeFontSize(value) {
  return FONT_SIZES.includes(value) ? value : DEFAULT_FONT_SIZE;
}

/** Выбранный размер текста: 'small' | 'medium' | 'large' (по умолчанию 'medium'). */
export function loadFontSize() {
  try {
    const value = localStorage.getItem(FONT_SIZE_KEY);
    if (FONT_SIZES.includes(value)) return value;
  } catch {
    /* игнорируем */
  }
  return DEFAULT_FONT_SIZE;
}

export function saveFontSize(size) {
  try {
    localStorage.setItem(FONT_SIZE_KEY, normalizeFontSize(size));
    return true;
  } catch {
    return false;
  }
}

/** Звуки включены по умолчанию; отключаются переключателем в настройках. */
export function loadSoundEnabled() {
  try {
    const value = localStorage.getItem(SOUND_KEY);
    if (value === 'on') return true;
    if (value === 'off') return false;
  } catch {
    /* игнорируем */
  }
  return true;
}

export function saveSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off');
    return true;
  } catch {
    return false;
  }
}

/** Сохранённое состояние первого обучения (сырое; нормализуется в onboarding.js). */
export function loadOnboarding() {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

export function saveOnboarding(state) {
  try {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Последняя открытая основная страница (trainings|payments|schedule|contracts) или null. */
export function loadLastPage() {
  try {
    const value = localStorage.getItem(LAST_PAGE_KEY);
    if (MAIN_PAGES.includes(value)) return value;
  } catch {
    /* игнорируем */
  }
  return null;
}

export function saveLastPage(page) {
  if (!MAIN_PAGES.includes(page)) return false;
  try {
    localStorage.setItem(LAST_PAGE_KEY, page);
    return true;
  } catch {
    return false;
  }
}

/** Хэш кода, привязанного к этому устройству (или null). */
export function loadDeviceCodeHash() {
  try {
    const h = localStorage.getItem(DEVICE_KEY);
    return typeof h === 'string' && /^[0-9a-f]{64}$/.test(h) ? h : null;
  } catch {
    return null;
  }
}

export function saveDeviceCodeHash(hash) {
  try {
    if (hash) localStorage.setItem(DEVICE_KEY, hash);
    else localStorage.removeItem(DEVICE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Сам код доступа (нормализованный, без дефисов) — нужен для авторизации синхронизации.
 * В репозиторий он не попадает: на сервер уходят только данные оплат и отметок.
 */
export function loadDeviceCode() {
  try {
    const c = localStorage.getItem(DEVICE_CODE_KEY);
    return typeof c === 'string' && /^[A-Z0-9]{12}$/.test(c) ? c : null;
  } catch {
    return null;
  }
}

export function saveDeviceCode(code) {
  try {
    if (code) localStorage.setItem(DEVICE_CODE_KEY, code);
    else localStorage.removeItem(DEVICE_CODE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Последний удачно загруженный список кодов из access.json (для офлайна). */
export function loadAccessCache() {
  try {
    const raw = localStorage.getItem(ACCESS_CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && Array.isArray(data.codes) ? data : null;
  } catch {
    return null;
  }
}

export function saveAccessCache(data) {
  try {
    localStorage.setItem(ACCESS_CACHE_KEY, JSON.stringify({ codes: data.codes }));
    return true;
  } catch {
    return false;
  }
}

/** Кэш лицензии (доступ, тест, подписка) с сервера — для офлайн-работы. */
export function loadLicense() {
  try {
    const raw = localStorage.getItem(LICENSE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

export function saveLicense(license) {
  try {
    if (license) localStorage.setItem(LICENSE_KEY, JSON.stringify(license));
    else localStorage.removeItem(LICENSE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Состояние синхронизации: { id, pending, serverUpdatedAt }. */
export function loadSyncMeta() {
  const empty = { id: null, pending: false, serverUpdatedAt: null };
  try {
    const raw = localStorage.getItem(SYNC_KEY);
    if (!raw) return empty;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return empty;
    return {
      id: Number.isInteger(data.id) ? data.id : null,
      pending: data.pending === true,
      serverUpdatedAt: typeof data.serverUpdatedAt === 'string' && data.serverUpdatedAt ? data.serverUpdatedAt : null,
    };
  } catch {
    return empty;
  }
}

export function saveSyncMeta(meta) {
  try {
    localStorage.setItem(
      SYNC_KEY,
      JSON.stringify({
        id: Number.isInteger(meta.id) ? meta.id : null,
        pending: meta.pending === true,
        serverUpdatedAt: typeof meta.serverUpdatedAt === 'string' && meta.serverUpdatedAt ? meta.serverUpdatedAt : null,
      }),
    );
    return true;
  } catch {
    return false;
  }
}
