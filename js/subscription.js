// Подписка и доступ: тарифы, тестовый период 72 часа, расчёт состояния, тексты и ссылка в Telegram.
// Чистые функции без DOM — используются в приложении, админке и тестах.
// Валюта (₽) показывается только на банере выбора тарифа; в остальном интерфейсе — без символов валюты.

import { todayStr, addMonthsStr, isValidDateStr, formatDateShort } from './logic.js';
import { formatCode, firstNameFromNote } from './codes.js';
import { SUPPORT_TELEGRAM, APP_URL } from './config.js';

export const TRIAL_MS = 72 * 60 * 60 * 1000;
export const SUBSCRIPTION_VERSION = 1;

/** Базовые и продаваемые тарифы: 3 / 6 / 12 месяцев (1 месяц убран). */
export const BASE_MONTHLY_PRICE = 900;

const SALE_PLANS = [
  { id: '3m', months: 3, label: '3 месяца', perMonth: 900, holiday: false },
  { id: '6m', months: 6, label: '6 месяцев', perMonth: 765, holiday: false },
  { id: '12m', months: 12, label: '12 месяцев', perMonth: 540, holiday: true },
];

export const PLANS = SALE_PLANS.map((item) => {
  const price = item.perMonth * item.months;
  const basePrice = BASE_MONTHLY_PRICE * item.months;
  const saving = basePrice - price;
  const savingPercent = basePrice > 0 ? Math.round((saving / basePrice) * 100) : 0;
  return {
    ...item,
    price,
    basePrice,
    saving,
    savingPercent,
    badge: savingPercent > 0 ? `−${savingPercent}%` : '',
    holidayNote: item.holiday ? `Скидка до Нового года −${savingPercent}%` : '',
  };
});

export const PLAN_MONTHS = { '1m': 1, '3m': 3, '6m': 6, '12m': 12 };
export const PLAN_IDS = ['', '1m', '3m', '6m', '12m', 'free'];

export const PLAN_NAMES = {
  '': 'Только тестовый период',
  '1m': '1 месяц',
  '3m': '3 месяца',
  '6m': '6 месяцев',
  '12m': '12 месяцев',
  free: 'Свободный доступ',
};

export const ADMIN_FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'new', label: 'Новые' },
  { id: 'trial', label: 'Тест' },
  { id: 'active', label: 'Активные' },
  { id: 'expired', label: 'Истекли' },
  { id: 'blocked', label: 'Закрыты' },
];

export function planById(id) {
  return PLANS.find((p) => p.id === id) || null;
}

export function planName(id) {
  return PLAN_NAMES[id] || PLAN_NAMES[''];
}

export function formatNumber(n) {
  const num = Math.round(Number(n) || 0);
  return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
}

/** «2 700 ₽» — только для банера и сообщений (в Telegram суммы пишутся словами «рублей»). */
export function formatRub(n) {
  return `${formatNumber(n)}\u00a0₽`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

/** Дата и время «19.12.26 10:15» по локальному времени. */
export function formatDateTimeShort(value) {
  if (value === null || value === undefined || value === '') return '';
  const ms = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${String(d.getFullYear()).slice(-2)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Остаток времени: «2 д 5 ч», «4 ч 12 мин», «15 мин». */
export function formatRemaining(ms) {
  const total = Math.max(0, Number(ms) || 0);
  const minutes = Math.floor(total / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days} д ${hours} ч`;
  if (hours > 0) return `${hours} ч ${mins} мин`;
  return `${mins} мин`;
}

function validIso(value) {
  if (typeof value !== 'string' || !value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? value : null;
}

function validPlan(value) {
  return typeof value === 'string' && PLAN_IDS.includes(value) ? value : '';
}

/** Нормализует лицензию из ответа сервера или из кэша localStorage. */
export function normalizeLicense(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = Number(raw.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const status = raw.status === 'block' ? 'block' : raw.status === 'open' ? 'open' : null;
  if (!status) return null;
  const activatedAt = validIso(raw.activatedAt);
  const trialRaw = Number(raw.trialEndsAt);
  let trialEndsAt = null;
  if (Number.isFinite(trialRaw) && trialRaw > 0) trialEndsAt = trialRaw;
  else if (activatedAt) trialEndsAt = Date.parse(activatedAt) + TRIAL_MS;
  const serverRaw = Number(raw.serverNow !== undefined ? raw.serverNow : raw.now);
  const cachedRaw = Number(raw.cachedAt);
  return {
    id,
    name: typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ').slice(0, 60) : '',
    status,
    admin: raw.admin === true,
    activatedAt,
    trialEndsAt,
    plan: validPlan(raw.plan),
    subStart: isValidDateStr(raw.subStart) ? raw.subStart : '',
    subEnd: isValidDateStr(raw.subEnd) ? raw.subEnd : '',
    onboardingDone: raw.onboardingDone === true,
    serverNow: Number.isFinite(serverRaw) && serverRaw > 0 ? serverRaw : Date.now(),
    cachedAt: Number.isFinite(cachedRaw) && cachedRaw > 0 ? cachedRaw : Date.now(),
  };
}

/** Разбор ответа access от сервера (только новая версия сервера с action: 'access'). */
export function parseLicenseResponse(obj) {
  if (!obj || obj.ok !== true || obj.action !== 'access') return null;
  return normalizeLicense(obj.license);
}

/** Серверное «сейчас» с поправкой на время, прошедшее с момента кэширования. */
export function effectiveNow(license, localNow = Date.now()) {
  if (!license) return localNow;
  const base = Number.isFinite(license.serverNow) ? license.serverNow : localNow;
  const cached = Number.isFinite(license.cachedAt) ? license.cachedAt : localNow;
  return base + Math.max(0, localNow - cached);
}

function paidActive(plan, subStart, subEnd, today) {
  return Boolean(PLAN_MONTHS[plan]) && subStart && subEnd && today >= subStart && today <= subEnd;
}

/** Состояние доступа для клиента: blocked | free | active | trial | expired. */
export function licenseState(license, nowMs = effectiveNow(license)) {
  if (!license) return 'unknown';
  if (license.status !== 'open') return 'blocked';
  if (license.plan === 'free') return 'free';
  const today = todayStr(new Date(nowMs));
  if (paidActive(license.plan, license.subStart, license.subEnd, today)) return 'active';
  if (Number.isFinite(license.trialEndsAt) && nowMs < license.trialEndsAt) return 'trial';
  return 'expired';
}

export function isActiveLicenseState(state) {
  return state === 'free' || state === 'active' || state === 'trial';
}

export function isPaywallState(state) {
  return state === 'expired';
}

export function isAdminLicense(license) {
  return Boolean(license && license.admin === true && license.status === 'open');
}

/** Короткий статус для настроек (без символов валюты). */
export function licenseStatusText(license, nowMs = effectiveNow(license)) {
  if (!license) return '';
  const state = licenseState(license, nowMs);
  if (state === 'blocked') return 'Доступ закрыт';
  if (state === 'free') return 'Свободный доступ';
  if (state === 'active') return `Подписка до ${formatDateShort(license.subEnd)}`;
  if (state === 'trial') return `Тестовый период: осталось ${formatRemaining(license.trialEndsAt - nowMs)}`;
  return 'Доступ не активен';
}

/** Пояснение для настроек. */
export function licenseHintText(license, nowMs = effectiveNow(license)) {
  if (!license) return '';
  const state = licenseState(license, nowMs);
  if (state === 'free') return 'Доступ открыт без ограничения срока.';
  if (state === 'active') return `Период: с ${formatDateShort(license.subStart)} по ${formatDateShort(license.subEnd)}.`;
  if (state === 'trial') {
    const act = formatDateTimeShort(license.activatedAt);
    return act ? `Код активирован ${act}.` : 'Пробный период — 72 часа с первой активации.';
  }
  if (state === 'blocked') return 'Введите другой код доступа.';
  return 'Пробный период и подписка закончились.';
}

/** Дата «дд.мм.гггг» (год из 4 цифр) — для карточки профиля в настройках. */
export function formatFullDate(dateStr) {
  if (!isValidDateStr(dateStr)) return '';
  return `${dateStr.slice(8, 10)}.${dateStr.slice(5, 7)}.${dateStr.slice(0, 4)}`;
}

function trialEndDateText(trialEndsAt) {
  if (!Number.isFinite(trialEndsAt) || trialEndsAt <= 0) return '';
  return formatFullDate(todayStr(new Date(trialEndsAt)));
}

/**
 * Карточка профиля в самом верху настроек: имя, статус и срок.
 * tone — для цветового акцента: free | active | trial | expired | blocked | legacy.
 */
export function licenseAccountInfo(license, nowMs = effectiveNow(license)) {
  const name = license && license.name ? firstNameFromNote(license.name) : '';
  if (!license) return { name, status: 'доступ по коду', detail: '', tone: 'legacy' };
  const state = licenseState(license, nowMs);
  if (state === 'free') return { name, status: 'свободный доступ', detail: '', tone: 'free' };
  if (state === 'active') {
    return {
      name,
      status: `подписка ${planName(license.plan)}`,
      detail: `до ${formatFullDate(license.subEnd)}`,
      tone: 'active',
    };
  }
  if (state === 'trial') {
    const end = trialEndDateText(license.trialEndsAt);
    return {
      name,
      status: 'тестовый период на 3 дня',
      detail: end ? `до ${end}` : '',
      tone: 'trial',
    };
  }
  if (state === 'blocked') return { name, status: 'доступ закрыт', detail: '', tone: 'blocked' };
  if (PLAN_MONTHS[license.plan] && isValidDateStr(license.subEnd)) {
    return {
      name,
      status: 'подписка истекла',
      detail: `до ${formatFullDate(license.subEnd)}`,
      tone: 'expired',
    };
  }
  const end = trialEndDateText(license.trialEndsAt);
  return {
    name,
    status: 'тестовый период завершён',
    detail: end ? `до ${end}` : '',
    tone: 'expired',
  };
}

export function normalizeAdminRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = Number(raw.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const code = formatCode(raw.code);
  if (code.replace(/-/g, '').length !== 12) return null;
  const status = raw.status === 'block' ? 'block' : raw.status === 'open' ? 'open' : null;
  if (!status) return null;
  const activatedAt = validIso(raw.activatedAt);
  const trialRaw = Number(raw.trialEndsAt);
  let trialEndsAt = null;
  if (Number.isFinite(trialRaw) && trialRaw > 0) trialEndsAt = trialRaw;
  else if (activatedAt) trialEndsAt = Date.parse(activatedAt) + TRIAL_MS;
  return {
    id,
    code,
    name: typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ').slice(0, 60) : '',
    note: typeof raw.note === 'string' ? raw.note.trim().replace(/\s+/g, ' ').slice(0, 200) : '',
    status,
    activatedAt,
    trialEndsAt,
    plan: validPlan(raw.plan),
    subStart: isValidDateStr(raw.subStart) ? raw.subStart : '',
    subEnd: isValidDateStr(raw.subEnd) ? raw.subEnd : '',
    updatedAt: validIso(raw.updatedAt) || '',
  };
}

/** Разбор ответа admin_list / admin_create (у admin_create дополнительно created). */
export function parseAdminListResponse(obj) {
  if (!obj || obj.ok !== true || !Array.isArray(obj.records)) return null;
  const records = [];
  for (const raw of obj.records) {
    const rec = normalizeAdminRecord(raw);
    if (rec) records.push(rec);
  }
  let created = [];
  if (Array.isArray(obj.created)) {
    created = obj.created.map(normalizeAdminRecord).filter(Boolean);
  }
  return { now: Number(obj.now) || Date.now(), records, created };
}

export function parseAdminRecordResponse(obj) {
  if (!obj || obj.ok !== true) return null;
  const record = normalizeAdminRecord(obj.record);
  if (!record) return null;
  return { now: Number(obj.now) || Date.now(), record };
}

/** Состояние записи для админки: new | trial | active | expired | blocked | free | scheduled. */
export function adminState(record, nowMs = Date.now()) {
  if (!record) return 'new';
  if (record.status !== 'open') return 'blocked';
  if (record.plan === 'free') return 'free';
  const today = todayStr(new Date(nowMs));
  if (PLAN_MONTHS[record.plan] && record.subStart && record.subEnd) {
    if (today >= record.subStart && today <= record.subEnd) return 'active';
    if (today < record.subStart) return 'scheduled';
  }
  if (Number.isFinite(record.trialEndsAt) && nowMs < record.trialEndsAt) return 'trial';
  if (!record.activatedAt && !record.plan) return 'new';
  return 'expired';
}

export function adminStateLabel(record, nowMs = Date.now()) {
  const state = adminState(record, nowMs);
  if (state === 'blocked') return 'Закрыт';
  if (state === 'free') return 'Свободный доступ';
  if (state === 'active') return `Активна до ${formatDateShort(record.subEnd)}`;
  if (state === 'trial') return `Тест · ${formatRemaining(record.trialEndsAt - nowMs)}`;
  if (state === 'scheduled') return `С ${formatDateShort(record.subStart)}`;
  if (state === 'new') return 'Ожидает активации';
  return 'Истекла';
}

export function adminPeriodText(record) {
  if (!record) return '';
  if (record.plan === 'free') return 'Свободный доступ';
  if (PLAN_MONTHS[record.plan] && record.subStart && record.subEnd) {
    return `${planName(record.plan)} · ${formatDateShort(record.subStart)}–${formatDateShort(record.subEnd)}`;
  }
  return 'Без подписки';
}

/** Предпросмотр периода в админке (совпадает с расчётом сервера). */
export function previewPeriod({ plan, start, existing, extend, today }) {
  if (!plan || plan === 'free') return null;
  const months = PLAN_MONTHS[plan];
  if (!months) return null;
  const todayValue = isValidDateStr(today) ? today : todayStr();
  const activeEnd = Boolean(existing)
    && Boolean(PLAN_MONTHS[existing.plan])
    && isValidDateStr(existing.subEnd)
    && existing.subEnd >= todayValue;
  if (extend && activeEnd) {
    return {
      start: isValidDateStr(existing.subStart) ? existing.subStart : todayValue,
      end: addMonthsStr(existing.subEnd, months),
    };
  }
  const startValue = isValidDateStr(start) ? start : todayValue;
  return { start: startValue, end: addMonthsStr(startValue, months) };
}

/** Может ли запись быть продлена от текущего окончания (активный платный период). */
export function canExtendRecord(record, nowMs = Date.now()) {
  if (!record) return false;
  if (!PLAN_MONTHS[record.plan]) return false;
  const today = todayStr(new Date(nowMs));
  return Boolean(record.subEnd && record.subEnd >= today);
}

/** Ссылка в Telegram с готовым первым сообщением о выбранном тарифе. */
export function telegramUrl(planId, { code = '' } = {}) {
  const plan = planById(planId);
  const lines = ['Добрый день!'];
  if (plan) {
    lines.push(`Выбранный тариф: ${plan.label}`);
    const total = `${formatNumber(plan.price)} рублей.`;
    lines.push(plan.saving > 0 ? `Итого со скидкой ${total}` : `Итого без скидки ${total}`);
  }
  const formatted = code ? formatCode(code) : '';
  if (formatted) lines.push(`Мой код: ${formatted}.`);
  return `https://t.me/${SUPPORT_TELEGRAM}?text=${encodeURIComponent(lines.join('\n'))}`;
}

/**
 * Ссылка в Telegram для кнопки «Проверить доступ», если доступ ещё не открыт:
 * то же сообщение выбранного тарифа, либо короткое сообщение с кодом.
 */
export function telegramCheckUrl({ planId = '', code = '' } = {}) {
  if (planById(planId)) return telegramUrl(planId, { code });
  const lines = ['Добрый день!', 'Доступ в Gym&Pay пока не открылся.'];
  const formatted = code ? formatCode(code) : '';
  if (formatted) lines.push(`Мой код: ${formatted}.`);
  return `https://t.me/${SUPPORT_TELEGRAM}?text=${encodeURIComponent(lines.join('\n'))}`;
}

/** Текст приглашения для нового кода (копируется в админке). */
export function inviteMessage(code) {
  return (
    'Gym&Pay — оплаты, тренировки, расписание и контракты.\n' +
    `Ссылка: ${APP_URL}\n` +
    `Код доступа: ${formatCode(code)}\n` +
    'Тестовый период — 3 дня с первой активации.'
  );
}
