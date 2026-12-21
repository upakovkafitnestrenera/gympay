import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TRIAL_MS,
  PLANS,
  PLAN_IDS,
  planById,
  planName,
  formatRub,
  formatRemaining,
  formatDateTimeShort,
  normalizeLicense,
  parseLicenseResponse,
  effectiveNow,
  licenseState,
  isActiveLicenseState,
  isPaywallState,
  isAdminLicense,
  licenseStatusText,
  licenseHintText,
  licenseAccountInfo,
  formatFullDate,
  normalizeAdminRecord,
  parseAdminListResponse,
  parseAdminRecordResponse,
  adminState,
  adminStateLabel,
  adminPeriodText,
  previewPeriod,
  canExtendRecord,
  telegramUrl,
  telegramCheckUrl,
  inviteMessage,
} from '../js/subscription.js';
import { todayStr, addDaysStr, addMonthsStr, formatDateShort } from '../js/logic.js';

const TODAY = '2026-12-19';

function localMs(dateStr, h = 12, m = 0) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  return new Date(y, mo - 1, d, h, m, 0, 0).getTime();
}

function makeLicense(over = {}) {
  const now = localMs(TODAY);
  return normalizeLicense({
    id: 7,
    name: 'Пётр',
    status: 'open',
    admin: false,
    activatedAt: null,
    trialEndsAt: null,
    plan: '',
    subStart: '',
    subEnd: '',
    now,
    cachedAt: now,
    ...over,
  });
}

test('тарифы: 3/6/12 месяцев, цены со скриншота, скидки и выгода, формат рублей', () => {
  assert.deepEqual(PLANS.map((p) => p.id), ['3m', '6m', '12m']);
  assert.deepEqual(PLANS.map((p) => p.label), ['3 месяца', '6 месяцев', '12 месяцев']);
  assert.deepEqual(PLANS.map((p) => p.perMonth), [900, 765, 540]);
  assert.deepEqual(PLANS.map((p) => p.price), [2700, 4590, 6480]);
  assert.deepEqual(PLANS.map((p) => p.basePrice), [2700, 5400, 10800]);
  assert.deepEqual(PLANS.map((p) => p.saving), [0, 810, 4320]);
  assert.deepEqual(PLANS.map((p) => p.savingPercent), [0, 15, 40]);
  assert.deepEqual(PLANS.map((p) => p.badge), ['', '−15%', '−40%']);
  assert.equal(PLANS[2].holiday, true);
  assert.equal(PLANS[2].holidayNote, 'Скидка до Нового года −40%');
  assert.equal(PLANS[0].holidayNote, '');
  assert.equal(planById('3m').label, '3 месяца');
  assert.equal(planById('1m'), null);
  assert.equal(planById('nope'), null);
  assert.equal(planName(''), 'Только тестовый период');
  assert.equal(planName('free'), 'Свободный доступ');
  assert.equal(formatRub(900).replace(/\u00a0/g, ' '), '900 ₽');
  assert.equal(formatRub(4590).replace(/\u00a0/g, ' '), '4 590 ₽');
  assert.equal(formatRub(6480).replace(/\u00a0/g, ' '), '6 480 ₽');
  assert.deepEqual(PLAN_IDS, ['', '1m', '3m', '6m', '12m', 'free']);
});

test('нормализация лицензии и разбор ответа сервера', () => {
  assert.equal(normalizeLicense(null), null);
  assert.equal(normalizeLicense({ id: 0, status: 'open' }), null);
  assert.equal(normalizeLicense({ id: 1, status: 'weird' }), null);

  const now = localMs(TODAY);
  const activatedAt = new Date(now - 1000).toISOString();
  const lic = normalizeLicense({
    id: 2,
    name: '  Анна   Мария ',
    status: 'open',
    admin: false,
    activatedAt,
    trialEndsAt: now + TRIAL_MS,
    plan: '',
    now,
    cachedAt: now,
  });
  assert.equal(lic.name, 'Анна Мария');
  assert.equal(lic.activatedAt, activatedAt);
  assert.equal(lic.trialEndsAt, now + TRIAL_MS);
  assert.equal(lic.serverNow, now);
  assert.equal(lic.cachedAt, now);
  assert.equal(lic.onboardingDone, false);
  assert.equal(normalizeLicense({ id: 2, status: 'open', onboardingDone: true }).onboardingDone, true);

  const parsed = parseLicenseResponse({
    ok: true,
    v: 1,
    action: 'access',
    license: {
      id: 1,
      name: 'Александр',
      status: 'open',
      admin: true,
      activatedAt: null,
      trialEndsAt: null,
      plan: 'free',
      subStart: '',
      subEnd: '',
      onboardingDone: true,
      state: 'free',
      now,
    },
  });
  assert.equal(parsed.id, 1);
  assert.equal(parsed.admin, true);
  assert.equal(parsed.plan, 'free');
  assert.equal(parsed.onboardingDone, true);
  assert.equal(isAdminLicense(parsed), true);
  assert.equal(parseLicenseResponse({ ok: false, error: 'forbidden', action: 'access' }), null);
  assert.equal(parseLicenseResponse({ ok: true, license: {} }), null); // старый сервер без action
});

test('состояния лицензии: тест 72 часа, подписка, свободный доступ, блокировка', () => {
  const now = localMs(TODAY);
  // Нет активации и нет плана — истёк (сервер активирует тест при первом входе).
  assert.equal(licenseState(makeLicense({ now, cachedAt: now }), now), 'expired');

  const act = now - 1000;
  const trial = makeLicense({
    activatedAt: new Date(act).toISOString(),
    trialEndsAt: act + TRIAL_MS,
    now,
    cachedAt: now,
  });
  assert.equal(licenseState(trial, act + TRIAL_MS - 1), 'trial');
  assert.equal(licenseState(trial, act + TRIAL_MS), 'expired');
  assert.equal(isActiveLicenseState('trial'), true);
  assert.equal(isPaywallState('expired'), true);

  const paid = makeLicense({
    plan: '3m',
    subStart: addDaysStr(TODAY, -10),
    subEnd: addDaysStr(TODAY, 20),
    now,
    cachedAt: now,
  });
  assert.equal(licenseState(paid, localMs(TODAY)), 'active');
  assert.equal(licenseState(paid, localMs(addDaysStr(TODAY, 20), 23)), 'active');
  assert.equal(licenseState(paid, localMs(addDaysStr(TODAY, 21), 0, 1)), 'expired');
  // Тест не важнее активной подписки
  const paidWithExpiredTrial = makeLicense({
    plan: '1m',
    subStart: TODAY,
    subEnd: addMonthsStr(TODAY, 1),
    activatedAt: new Date(now - 100 * 3600 * 1000).toISOString(),
    now,
    cachedAt: now,
  });
  assert.equal(licenseState(paidWithExpiredTrial, now), 'active');

  const free = makeLicense({ plan: 'free', status: 'open', now, cachedAt: now });
  assert.equal(licenseState(free, now), 'free');
  assert.equal(isActiveLicenseState('free'), true);

  const blocked = makeLicense({ status: 'block', plan: 'free', now, cachedAt: now });
  assert.equal(licenseState(blocked, now), 'blocked');
  assert.equal(isAdminLicense(blocked), false);
  assert.equal(licenseState(null, now), 'unknown');
});

test('эффективное время: серверное время + прошедшее с кэширования (часы назад не откатывают)', () => {
  const serverNow = 1_800_000_000_000;
  const cachedAt = 5_000_000;
  const lic = normalizeLicense({
    id: 1,
    status: 'open',
    plan: '',
    activatedAt: null,
    trialEndsAt: serverNow + TRIAL_MS,
    now: serverNow,
    cachedAt,
  });
  assert.equal(effectiveNow(lic, cachedAt + 10_000), serverNow + 10_000);
  assert.equal(effectiveNow(lic, cachedAt - 5_000), serverNow);
});

test('тексты статуса и остатка времени', () => {
  const now = localMs(TODAY);
  assert.equal(formatRemaining(0), '0 мин');
  assert.equal(formatRemaining(59_000), '0 мин');
  assert.equal(formatRemaining(15 * 60_000), '15 мин');
  assert.equal(formatRemaining(2 * 3600_000 + 5 * 60_000), '2 ч 5 мин');
  assert.equal(formatRemaining(2 * 86400_000 + 3 * 3600_000 + 59 * 60_000), '2 д 3 ч');

  const act = now - 3600_000;
  const trial = makeLicense({
    activatedAt: new Date(act).toISOString(),
    trialEndsAt: act + TRIAL_MS,
    now,
    cachedAt: now,
  });
  const trialText = licenseStatusText(trial, act + 3600_000);
  assert.match(trialText, /^Тестовый период: осталось 2 д 23 ч$/);
  assert.match(licenseHintText(trial, act), /^Код активирован \d\d\.\d\d\.\d\d \d\d:\d\d\.$/);

  const paid = makeLicense({
    plan: '3m',
    subStart: '2026-12-01',
    subEnd: '2027-03-01',
    now,
    cachedAt: now,
  });
  assert.equal(licenseStatusText(paid, now), `Подписка до ${formatDateShort('2027-03-01')}`);
  assert.equal(licenseHintText(paid, now), `Период: с ${formatDateShort('2026-12-01')} по ${formatDateShort('2027-03-01')}.`);
  assert.equal(licenseHintText(makeLicense({ plan: 'free', now, cachedAt: now }), now), 'Доступ открыт без ограничения срока.');
  assert.equal(licenseStatusText(makeLicense({ plan: 'free', now, cachedAt: now }), now), 'Свободный доступ');
  assert.equal(licenseStatusText(makeLicense({ status: 'block', now, cachedAt: now }), now), 'Доступ закрыт');
  assert.match(formatDateTimeShort(now), /^\d\d\.\d\d\.\d\d \d\d:\d\d$/);
});

test('админка: состояния, подписи, периоды и продление', () => {
  const now = localMs(TODAY);
  const base = {
    id: 5,
    code: 'ABCD-EFGH-JKLM',
    name: 'Пётр',
    note: '',
    status: 'open',
    activatedAt: null,
    trialEndsAt: null,
    plan: '',
    subStart: '',
    subEnd: '',
    updatedAt: '',
  };
  assert.equal(adminState(base, now), 'new');
  assert.equal(adminStateLabel(base, now), 'Ожидает активации');
  assert.equal(adminPeriodText(base), 'Без подписки');

  const trial = {
    ...base,
    activatedAt: new Date(now - 3600_000).toISOString(),
    trialEndsAt: now + TRIAL_MS - 3600_000,
  };
  assert.equal(adminState(trial, now), 'trial');
  assert.match(adminStateLabel(trial, now), /^Тест · /);

  const active = { ...trial, plan: '1m', subStart: addDaysStr(TODAY, -1), subEnd: addDaysStr(TODAY, 29) };
  assert.equal(adminState(active, now), 'active');
  assert.equal(adminStateLabel(active, now), `Активна до ${formatDateShort(active.subEnd)}`);
  assert.equal(canExtendRecord(active, now), true);
  assert.equal(adminPeriodText(active), `1 месяц · ${formatDateShort(active.subStart)}–${formatDateShort(active.subEnd)}`);

  const future = { ...trial, plan: '3m', subStart: addDaysStr(TODAY, 5), subEnd: addDaysStr(TODAY, 95) };
  assert.equal(adminState(future, now), 'scheduled');
  assert.equal(adminStateLabel(future, now), `С ${formatDateShort(future.subStart)}`);

  assert.equal(adminState({ ...active, plan: 'free' }, now), 'free');
  assert.equal(adminPeriodText({ ...active, plan: 'free' }), 'Свободный доступ');
  assert.equal(adminState({ ...active, status: 'block' }, now), 'blocked');
  assert.equal(adminStateLabel({ ...active, status: 'block' }, now), 'Закрыт');

  const expired = { ...trial, activatedAt: new Date(now - 100 * 3600_000).toISOString(), trialEndsAt: now - 10_000 };
  assert.equal(adminState(expired, now), 'expired');
  assert.equal(adminStateLabel(expired, now), 'Истекла');

  // Продление от текущего окончания и новый период
  const extendPreview = previewPeriod({ plan: '3m', start: TODAY, existing: active, extend: true, today: TODAY });
  assert.deepEqual(extendPreview, { start: active.subStart, end: addMonthsStr(active.subEnd, 3) });
  const freshPreview = previewPeriod({ plan: '6m', start: '2027-01-10', existing: active, extend: false, today: TODAY });
  assert.deepEqual(freshPreview, { start: '2027-01-10', end: addMonthsStr('2027-01-10', 6) });
  const expiredExtend = previewPeriod({ plan: '1m', start: TODAY, existing: expired, extend: true, today: TODAY });
  assert.deepEqual(expiredExtend, { start: TODAY, end: addMonthsStr(TODAY, 1) });
  assert.equal(previewPeriod({ plan: 'free', existing: active, today: TODAY }), null);
  assert.equal(previewPeriod({ plan: '', existing: active, today: TODAY }), null);

  const rec = normalizeAdminRecord({
    ...active,
    state: 'active',
    trialEndsAt: active.trialEndsAt,
  });
  assert.equal(rec.code, 'ABCD-EFGH-JKLM');
  const list = parseAdminListResponse({ ok: true, now, records: [active], created: [base] });
  assert.equal(list.records.length, 1);
  assert.equal(list.created.length, 1);
  assert.equal(parseAdminRecordResponse({ ok: true, now, record: active }).record.id, 5);
  assert.equal(parseAdminListResponse({ ok: false }), null);
});

test('Telegram: сообщение с тарифом, суммой, скидкой и кодом; повторная проверка доступа', () => {
  const url6 = telegramUrl('6m', { code: 'DKNGZRSNYYDA' });
  assert.ok(url6.startsWith('https://t.me/upakovka_fitnes_trenera?text='));
  const text6 = decodeURIComponent(url6.split('?text=')[1]).replace(/\u00a0/g, ' ');
  assert.equal(
    text6,
    'Добрый день!\nВыбранный тариф: 6 месяцев\nИтого со скидкой 4 590 рублей.\nМой код: DKNG-ZRSN-YYDA.',
  );

  const text12 = decodeURIComponent(telegramUrl('12m', { code: 'ABCD-EFGH-JKLM' }).split('?text=')[1]).replace(/\u00a0/g, ' ');
  assert.equal(
    text12,
    'Добрый день!\nВыбранный тариф: 12 месяцев\nИтого со скидкой 6 480 рублей.\nМой код: ABCD-EFGH-JKLM.',
  );

  const text3 = decodeURIComponent(telegramUrl('3m', { code: 'ABCD-EFGH-JKLM' }).split('?text=')[1]).replace(/\u00a0/g, ' ');
  assert.equal(
    text3,
    'Добрый день!\nВыбранный тариф: 3 месяца\nИтого без скидки 2 700 рублей.\nМой код: ABCD-EFGH-JKLM.',
  );

  // «Проверить доступ»: если тариф выбран — то же сообщение, иначе короткое с кодом.
  assert.equal(telegramCheckUrl({ planId: '6m', code: 'ABCD-EFGH-JKLM' }), telegramUrl('6m', { code: 'ABCD-EFGH-JKLM' }));
  const checkText = decodeURIComponent(telegramCheckUrl({ planId: '', code: 'ABCD-EFGH-JKLM' }).split('?text=')[1]);
  assert.equal(checkText, 'Добрый день!\nДоступ в Gym&Pay пока не открылся.\nМой код: ABCD-EFGH-JKLM.');
  assert.equal(telegramCheckUrl({ planId: '1m', code: 'ABCD-EFGH-JKLM' }), telegramCheckUrl({ planId: '', code: 'ABCD-EFGH-JKLM' }));

  const inv = inviteMessage('ABCD-EFGH-JKLM');
  assert.ok(inv.includes('ABCD-EFGH-JKLM'));
  assert.ok(inv.includes('https://gym-pay.tech/'));
  assert.ok(inv.includes('3 дня'));
});

test('карточка профиля в настройках: имя, статус и срок (свободный доступ, тест, подписка)', () => {
  const now = localMs(TODAY);
  assert.equal(formatFullDate('2027-03-01'), '01.03.2027');
  assert.equal(formatFullDate(''), '');

  // Нет лицензии (режим совместимости)
  assert.deepEqual(licenseAccountInfo(null, now), {
    name: '', status: 'доступ по коду', detail: '', tone: 'legacy',
  });

  // Свободный доступ
  const free = makeLicense({ name: 'Александр', plan: 'free', now, cachedAt: now });
  assert.deepEqual(licenseAccountInfo(free, now), {
    name: 'Александр', status: 'свободный доступ', detail: '', tone: 'free',
  });

  // Тестовый период 72 часа = 3 дня, дата окончания с 4-значным годом; фамилия отбрасывается
  const trial = makeLicense({
    name: 'Марина Иванова',
    activatedAt: new Date(now - 3600_000).toISOString(),
    trialEndsAt: now + TRIAL_MS - 3600_000,
    now,
    cachedAt: now,
  });
  const trialInfo = licenseAccountInfo(trial, now);
  assert.equal(trialInfo.name, 'Марина');
  assert.equal(trialInfo.status, 'тестовый период на 3 дня');
  assert.equal(trialInfo.detail, `до ${formatFullDate(addDaysStr(TODAY, 3))}`);
  assert.equal(trialInfo.tone, 'trial');

  // Активная подписка: название тарифа и дата окончания; остаётся только имя без фамилии
  const paid = makeLicense({
    name: 'Василий Петров',
    plan: '3m',
    subStart: '2026-12-01',
    subEnd: '2027-03-01',
    now,
    cachedAt: now,
  });
  assert.deepEqual(licenseAccountInfo(paid, now), {
    name: 'Василий',
    status: 'подписка 3 месяца',
    detail: 'до 01.03.2027',
    tone: 'active',
  });

  // Истёкшая подписка
  const expiredPaid = makeLicense({
    name: 'Василий',
    plan: '6m',
    subStart: '2026-05-01',
    subEnd: '2026-11-01',
    now,
    cachedAt: now,
  });
  assert.deepEqual(licenseAccountInfo(expiredPaid, now), {
    name: 'Василий',
    status: 'подписка истекла',
    detail: 'до 01.11.2026',
    tone: 'expired',
  });

  // Истёкший тестовый период
  const expiredTrial = makeLicense({
    name: 'Марина',
    activatedAt: new Date(now - 100 * 3600_000).toISOString(),
    trialEndsAt: now - 10 * 3600_000,
    now,
    cachedAt: now,
  });
  assert.deepEqual(licenseAccountInfo(expiredTrial, now), {
    name: 'Марина',
    status: 'тестовый период завершён',
    detail: 'до 19.12.2026',
    tone: 'expired',
  });

  // Закрытый доступ
  const blocked = makeLicense({ name: 'Пётр', status: 'block', now, cachedAt: now });
  assert.equal(licenseAccountInfo(blocked, now).status, 'доступ закрыт');
  assert.equal(licenseAccountInfo(blocked, now).tone, 'blocked');

  // Составное имя через дефис сохраняется целиком, фамилия после него — нет
  const hyphen = makeLicense({ name: 'Анна-Мария Сидорова', now, cachedAt: now });
  assert.equal(licenseAccountInfo(hyphen, now).name, 'Анна-Мария');
});
