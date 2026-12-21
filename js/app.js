// Gym&Pay — состояние, роутинг, рендер и обработка событий.

import {
  blockWord,
  formatOf,
  normalizeFormat,
  formatLabel,
  formatShortLabel,
  isTrainingFormat,
  formatBlock,
  PAYMENT_FORMATS,
  DEFAULT_FORMAT,
  capitalizeNameWords,
  todayStr,
  monthStartStr,
  monthEndStr,
  endOfMonthOf,
  isValidDateStr,
  parseAmount,
  formatAmount,
  formatDateShort,
  computeMoneyRange,
  computeTrainingsByDates,
  computeContractSummary,
  monthlyRange,
  monthKeyOfDate,
  isValidMonthKey,
  makeBackup,
  parseBackup,
  marksOf,
  contractOf,
  contractGroups,
  nameKey,
  sortPaymentsNewest,
  reconcileTrainings,
  addDaysStr,
  addMonthsStr,
  startOfWeekStr,
  weekdayOfDate,
  formatDayHeader,
  formatMonthHeader,
  formatWeekRange,
  minutesToTime,
  durationLabel,
  normalizeScheduleSettings,
  eventSegmentsOnDay,
  isRangeFree,
  parseDateStr,
  daysInMonth,
  EVENT_DURATIONS,
  SCHEDULE_VIEWS,
  SLOT_MINUTES,
  WEEKDAYS_SHORT,
} from './logic.js';
import {
  loadData,
  saveData,
  loadDataForIdentity,
  saveDataForIdentity,
  loadDataOwner,
  saveDataOwner,
  clearActiveData,
  loadTheme,
  saveTheme,
  makeId,
  loadDeviceCodeHash,
  saveDeviceCodeHash,
  loadDeviceCode,
  saveDeviceCode,
  loadAccessCache,
  saveAccessCache,
  loadSyncMeta,
  saveSyncMeta,
  loadScheduleSettings,
  saveScheduleSettings,
  loadFontSize,
  saveFontSize,
  normalizeFontSize,
  FONT_SIZES,
  loadSoundEnabled,
  saveSoundEnabled,
  loadOnboarding,
  saveOnboarding,
  loadLastPage,
  saveLastPage,
  loadLicense,
  saveLicense,
  MAIN_PAGES,
} from './storage.js';
import {
  ACCESS_OPEN,
  parseAccessList,
  findAccessStatus,
  findAccessName,
  firstNameFromNote,
  verifyAccessCode,
  normalizeCode,
  formatCode,
  hashCode,
} from './codes.js';
import { renderMoneyChart, renderTrainingsChart, clearChart, monthTitle } from './charts.js';
import {
  playCoin,
  playTap,
  playPick,
  playAdd,
  playMarkAdd,
  playMarkRemove,
  playDate,
  playSlot,
  playEventSaved,
  playEventDeleted,
  playSwipe,
  unlockSounds,
  setSoundEnabled,
} from './sound.js';
import {
  SPLASH_SPIN_MS,
  drawCoinFrame,
  splashSpinAngle,
} from './splash-coin.js';
import {
  normalizeOnboardingState,
  createCompletedOnboardingState,
  withOnboardingStep,
  completePayStatus,
  completePayEdit,
  completeTrainMark,
  completeTrainDate,
  completeTrainFinish,
  completeContractsView,
  completeScheduleIntro,
  completeSettingsHint,
  startSettingsHint,
  enterOnboardingPage,
  isPageAllowed,
  isGearUnlocked,
  isFreeStep,
  needsSettingsHint,
  launchPage,
  fallbackPage,
  stepPage,
  infoDurationMs,
  EDIT_AUTOCLOSE_MS,
  TRAIN_FINISH_MS,
  SETTINGS_HINT_MS,
  INSTALL_REVEAL_MS,
  createOnboardingOverlay,
} from './onboarding.js';
import {
  syncEnabled,
  pullSnapshot,
  pushSnapshot,
  mergeSyncRecords,
  syncListCoveredBy,
  splitSyncSnapshot,
  fetchLicense,
} from './sync.js';
import {
  PLANS,
  normalizeLicense,
  parseLicenseResponse,
  effectiveNow,
  licenseState,
  isActiveLicenseState,
  isAdminLicense,
  licenseStatusText,
  licenseHintText,
  licenseAccountInfo,
  formatRub,
  formatNumber,
  telegramUrl,
  telegramCheckUrl,
} from './subscription.js';
import { createAdminPage } from './admin.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PAGES = ['trainings', 'payments', 'schedule', 'contracts', 'access', 'instructions'];
const TITLES = {
  trainings: 'ТРЕНИРОВКИ',
  payments: 'ОПЛАТЫ',
  schedule: 'РАСПИСАНИЕ',
  contracts: 'КОНТРАКТЫ',
  access: 'ДОСТУПЫ',
  instructions: 'ИНСТРУКЦИЯ',
};
const APP_NAME = 'Gym&Pay';
const FONT_SIZE_LABELS = { small: '12', medium: '14', large: '16' };
const HINT_MONEY = 'нажмите на столбец — покажу подробно';
const HINT_TRAININGS = 'нажмите на столбец — покажу даты и имена';
const DATE_PLACEHOLDER = 'дд.мм.гггг';

const $ = (id) => document.getElementById(id);

/* ------------------------------ Состояние ------------------------------ */

const initialData = loadData();
let payments = initialData.payments;
let trainings = initialData.trainings;
let events = Array.isArray(initialData.events) ? initialData.events : [];
let deletedPayments = Array.isArray(initialData.deletedPayments) ? initialData.deletedPayments : [];
let deletedTrainings = Array.isArray(initialData.deletedTrainings) ? initialData.deletedTrainings : [];
let deletedEvents = Array.isArray(initialData.deletedEvents) ? initialData.deletedEvents : [];
let theme = loadTheme();
let fontSize = loadFontSize();
let soundEnabled = loadSoundEnabled();
let currentPage = 'trainings';
let instructionsOrigin = null;
let deferredInstallPrompt = null;
let settingsHistoryPushed = false;
let pendingSettingsNav = null;
const storedOnboarding = loadOnboarding();
let onboardingState = normalizeOnboardingState(storedOnboarding);
// Сохранённое состояние прежней версии (или завершённое обучение) один раз фиксируем
// в актуальном виде, чтобы обновления больше никогда не показывали обучающие блоки.
if (
  storedOnboarding &&
  (storedOnboarding.v !== onboardingState.v ||
    storedOnboarding.done !== onboardingState.done ||
    storedOnboarding.step !== onboardingState.step)
) {
  saveOnboarding(onboardingState);
}
let onboardingOverlay = null;
let onboardingActive = false;
let onboardingPaymentId = null;
let onboardingEdit = null;
let onboardingDateHold = null;
let onboardingRefreshRaf = 0;
let editId = null;
let editFormat = DEFAULT_FORMAT;
let selectedTrainingId = null;
let toastTimer = null;
let deviceHash = loadDeviceCodeHash();
let deviceCode = loadDeviceCode();
let syncMeta = loadSyncMeta();
let accessCodes = [];
let accessLoaded = false;
let accessLoadPromise = null;
let locked = true;
let checkingCode = false;
let appReady = false;
let license = normalizeLicense(loadLicense());
let licenseCheckPromise = null;
let identityEpoch = 0;
let legacyMode = false;
let paywallActive = false;
let paywallPlan = null;
let paywallBusy = false;
let paywallTimer = null;
let onboardingPendingActivate = false;
let adminPage = null;
let localSeq = 0;
let syncTimer = null;
let syncTimerPull = false;
let syncRetryTimer = null;
let syncInFlight = null;
let syncAgain = false;
let syncAgainPull = false;
const SYNC_PERIOD_MS = 60000;
const SYNC_PERIOD_JITTER_MS = 15000;
const SYNC_RETRY_BASE_MS = 20000;
const SYNC_RETRY_MAX_MS = 60000;
const SYNC_RETRY_JITTER_MS = 5000;
const LICENSE_FOCUS_REFRESH_MS = 5 * 60 * 1000;
let syncPeriodTimer = null;
let syncRetryDelayMs = 0;
let lastLicenseRefreshAt = 0;

const contractsPeriod = { from: null, to: null, custom: false };
const expandedContracts = new Set();

let scheduleSettings = loadScheduleSettings();
let scheduleDate = todayStr();
let eventEditId = null;
let eventDuration = 60;

/* ------------------------------ Утилиты ------------------------------ */

function emptyEl(text) {
  const d = document.createElement('div');
  d.className = 'empty';
  d.textContent = text;
  return d;
}

function toast(message, isError = false) {
  const el = $('toast');
  el.textContent = message;
  el.classList.toggle('error', isError);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

function currentData() {
  return { payments, trainings, events, deletedPayments, deletedTrainings, deletedEvents };
}

function persist({ sync = true } = {}) {
  const ok = saveData(currentData());
  if (!ok) {
    toast('Не удалось сохранить данные на устройстве', true);
    return false;
  }
  if (sync) markLocalChanged();
  return true;
}

/** Сохранение изменений РАСПИСАНИЯ (событий): на устройстве и в автоматической синхронизации. */
function persistSchedule() {
  const ok = saveData(currentData());
  if (!ok) {
    toast('Не удалось сохранить расписание', true);
    return false;
  }
  markLocalChanged();
  return true;
}

/* ------------------- Данные по кодам доступа на устройстве ------------------- */

function emptyLocalData() {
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

/** Подменяет данные в памяти при переключении кода; копии других кодов остаются в хранилище. */
function applyLocalData(data, { render = true } = {}) {
  const src = data || emptyLocalData();
  payments = Array.isArray(src.payments) ? src.payments : [];
  trainings = Array.isArray(src.trainings) ? src.trainings : [];
  events = Array.isArray(src.events) ? src.events : [];
  deletedPayments = Array.isArray(src.deletedPayments) ? src.deletedPayments : [];
  deletedTrainings = Array.isArray(src.deletedTrainings) ? src.deletedTrainings : [];
  deletedEvents = Array.isArray(src.deletedEvents) ? src.deletedEvents : [];
  selectedTrainingId = null;
  editId = null;
  eventEditId = null;
  onboardingPaymentId = null;
  onboardingEdit = null;
  expandedContracts.clear();
  if (render && appReady) renderCurrentPage({ scrollToData: false });
}

/**
 * Переключает активные данные на указанный код.
 * Данные прежнего кода сохраняются в его отдельной копии и больше не попадают
 * в синхронизацию и на экран другого кода. adoptActive — перенос данных
 * старой версии устройства (без раздельных копий) при входе тем же кодом.
 */
function switchLocalDataForIdentity(id, { adoptActive = false } = {}) {
  const target = Number.isInteger(id) && id > 0 ? id : null;
  if (!target) return false;
  const owner = loadDataOwner();
  if (owner === target) return false;
  if (!owner && adoptActive) {
    saveDataOwner(target);
    saveDataForIdentity(target, currentData());
    return false;
  }
  if (owner && owner !== target) saveDataForIdentity(owner, currentData());
  const loaded = loadDataForIdentity(target);
  applyLocalData(loaded);
  saveData(loaded);
  saveDataOwner(target);
  return true;
}

/** Сохраняет данные текущего кода в его копию и очищает активные данные при выходе. */
function archiveActiveLocalData() {
  const ident = currentSyncIdentity();
  const owner =
    (ident && ident.id) ||
    (license && Number.isInteger(license.id) && license.id > 0 ? license.id : null) ||
    (syncMeta && Number.isInteger(syncMeta.id) && syncMeta.id > 0 ? syncMeta.id : null) ||
    loadDataOwner();
  if (owner) saveDataForIdentity(owner, currentData());
  applyLocalData(emptyLocalData(), { render: false });
  clearActiveData();
  saveDataOwner(null);
}

/** Монотонная метка изменения записи для объединения версий с разных устройств. */
function nextUpdatedAt() {
  let max = Date.now();
  const lists = [payments, trainings, events, deletedPayments, deletedTrainings, deletedEvents];
  for (const list of lists) {
    for (const rec of list) {
      if (rec && Number.isFinite(rec.updatedAt) && rec.updatedAt >= max) max = rec.updatedAt + 1;
    }
  }
  return max;
}

function addTombstone(list, id, updatedAt) {
  if (!id) return;
  const existing = list.find((t) => t && t.id === id);
  if (existing) {
    if (updatedAt > existing.updatedAt) existing.updatedAt = updatedAt;
  } else {
    list.push({ id, updatedAt });
  }
}

function pruneTombstones() {
  const payIds = new Set(payments.map((p) => p.id));
  const trainIds = new Set(trainings.map((t) => t.id));
  const eventIds = new Set(events.map((e) => e.id));
  deletedPayments = deletedPayments.filter((t) => t && t.id && !payIds.has(t.id));
  deletedTrainings = deletedTrainings.filter((t) => t && t.id && !trainIds.has(t.id));
  deletedEvents = deletedEvents.filter((t) => t && t.id && !eventIds.has(t.id));
}

/** Активные записи + надгробия для отправки на сервер. */
function syncPayload() {
  const pays = payments.map((p) => ({ ...p }));
  for (const t of deletedPayments) {
    if (!payments.some((p) => p.id === t.id)) pays.push({ id: t.id, deleted: true, updatedAt: t.updatedAt });
  }
  const trains = trainings.map((t) => ({ ...t }));
  for (const t of deletedTrainings) {
    if (!trainings.some((x) => x.id === t.id)) trains.push({ id: t.id, deleted: true, updatedAt: t.updatedAt });
  }
  const evs = events.map((e) => ({ ...e }));
  for (const t of deletedEvents) {
    if (!events.some((e) => e.id === t.id)) evs.push({ id: t.id, deleted: true, updatedAt: t.updatedAt });
  }
  return { payments: pays, trainings: trains, events: evs, onboardingDone: Boolean(onboardingState && onboardingState.done) };
}

function hasLocalSyncData() {
  return (
    payments.length > 0 ||
    trainings.length > 0 ||
    events.length > 0 ||
    deletedPayments.length > 0 ||
    deletedTrainings.length > 0 ||
    deletedEvents.length > 0
  );
}

function createCheckIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M6 12.5l4 4 8-9');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '3');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function findPayment(id) {
  return payments.find((p) => p.id === id) || null;
}

/* --------------------------- Поля дат (дд.мм.гггг) --------------------------- */

/** Показывает дату в формате дд.мм.гггг поверх нативного поля-календаря. */
function syncDateText(id) {
  const input = $(id);
  const text = document.querySelector(`[data-date-text="${id}"]`);
  if (!input || !text) return;
  const value = input.value;
  if (isValidDateStr(value)) {
    text.textContent = formatDateShort(value);
    text.classList.remove('is-placeholder');
  } else {
    text.textContent = DATE_PLACEHOLDER;
    text.classList.add('is-placeholder');
  }
}

function setDateValue(id, value) {
  const input = $(id);
  if (input) input.value = value || '';
  syncDateText(id);
}

function openDatePicker(input) {
  try {
    if (input && typeof input.showPicker === 'function') input.showPicker();
  } catch {
    /* некоторые браузеры не дают открыть календарь программно */
  }
}

function initDateFields() {
  for (const input of document.querySelectorAll('.date-field .date-native')) {
    const update = () => syncDateText(input.id);
    input.addEventListener('input', update);
    input.addEventListener('change', update);
    input.addEventListener('click', () => openDatePicker(input));
    update();
  }
}

/* ------------------------------- Тема ------------------------------- */

function applyTheme(next, persistTheme = true) {
  theme = next;
  document.documentElement.dataset.theme = next;
  if (persistTheme) saveTheme(next);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', next === 'light' ? '#ffffff' : '#151c2a');
  const sw = $('themeToggle');
  const light = next === 'light';
  if (sw) {
    sw.setAttribute('aria-checked', String(light));
    sw.setAttribute('aria-label', light ? 'Переключить на тёмную тему' : 'Переключить на светлую тему');
  }
}

/* --------------------------- Размер текста --------------------------- */

/** Размер текста: 'small' (12) | 'medium' (14) | 'large' (16), применяется сразу. */
function applyFontSize(next, save = true) {
  fontSize = normalizeFontSize(next);
  document.documentElement.dataset.fontSize = fontSize;
  if (save) saveFontSize(fontSize);
  const range = $('fontSizeRange');
  if (range) range.value = String(FONT_SIZES.indexOf(fontSize));
  const value = $('fontSizeValue');
  if (value) value.textContent = FONT_SIZE_LABELS[fontSize] || '14';
  for (const mark of document.querySelectorAll('.font-mark')) {
    mark.classList.toggle('is-active', mark.dataset.size === fontSize);
  }
}

/* ------------------------------ Роутинг ------------------------------ */

function pageFromHash() {
  const h = location.hash.replace(/^#\/?/, '');
  if (h === 'totals') return 'contracts';
  if (h === 'accounting') return 'schedule';
  return PAGES.includes(h) ? h : null;
}

function renderCurrentPage(options = {}) {
  if (currentPage === 'trainings') renderTrainings();
  else if (currentPage === 'payments') renderPayments();
  else if (currentPage === 'schedule') renderSchedule();
  else if (currentPage === 'contracts') renderContracts(options);
}

function route() {
  let page = pageFromHash();
  if (!page) {
    page = 'trainings';
    history.replaceState(null, '', '#trainings');
  } else if (location.hash === '#totals') {
    history.replaceState(null, '', '#contracts');
  } else if (location.hash === '#accounting') {
    history.replaceState(null, '', '#schedule');
  }
  // Страница «Доступы» — только для устройства владельца с завершённым обучением.
  if (page === 'access' && !(isAdminLicense(license) && onboardingState.done)) {
    page = fallbackPage(onboardingState, { lastPage: loadLastPage() });
    history.replaceState(null, '', `#${page}`);
  }
  // Во время незавершённого обучения закрытые страницы недоступны: уводим на допустимую.
  if (!locked && page !== 'access' && !isPageAllowed(onboardingState, page)) {
    page = fallbackPage(onboardingState, { lastPage: loadLastPage() });
    history.replaceState(null, '', `#${page}`);
  }
  currentPage = page;
  if (page !== 'instructions') instructionsOrigin = null;

  for (const p of PAGES) $('page-' + p).hidden = p !== page;
  $('pageTitle').textContent = TITLES[page];
  document.title = `${TITLES[page]} — ${APP_NAME}`;
  for (const a of document.querySelectorAll('.nav-item')) {
    const active = a.dataset.nav === page;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  if (page === 'trainings') renderTrainings();
  else if (page === 'payments') renderPayments();
  else if (page === 'schedule') renderSchedule();
  else if (page === 'contracts') renderContracts({ scrollToData: true });
  else if (page === 'access') {
    if (adminPage) adminPage.render();
  }
  window.scrollTo(0, 0);
  if (!locked && MAIN_PAGES.includes(page)) saveLastPage(page);
  if (!locked && page !== 'access') onboardingOnRoute(page);
}

/* ------------------------------ ТРЕНИРОВКИ ------------------------------ */

function nextCreatedAt() {
  let max = Date.now() - 1;
  for (const t of trainings) {
    if (Number.isFinite(t.createdAt) && t.createdAt > max) max = t.createdAt;
  }
  return max + 1;
}

/** Шкала из ячеек: заполненные — отмеченные тренировки (слева), пустые — оставшиеся. */
function createScale(payment, marks) {
  const block = payment.block;
  const filled = Math.min(marks.length, block);
  const selectedIndex = marks.findIndex((m) => m.id === selectedTrainingId);
  const wrap = document.createElement('div');
  wrap.className = 'scale';
  wrap.dataset.block = String(block);

  for (let i = 0; i < block; i += 1) {
    const on = i < filled;
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell' + (on ? ' is-filled' : '') + (i === selectedIndex ? ' is-selected' : '');
    cell.dataset.action = 'cell';
    cell.dataset.payment = payment.id;
    cell.dataset.idx = String(i);
    cell.setAttribute('aria-pressed', String(on));
    cell.setAttribute(
      'aria-label',
      `Тренировка ${i + 1} из ${block}: ${on ? `отмечена ${formatDateShort(marks[i].date)}` : 'не отмечена'}`,
    );
    if (on) cell.textContent = String(i + 1);
    wrap.append(cell);
  }
  return wrap;
}

function trainingCard(info, completed) {
  const p = info.payment;
  const marks = info.marks;
  const selectedIdx = marks.findIndex((m) => m.id === selectedTrainingId);
  const shown = selectedIdx >= 0 ? marks[selectedIdx] : marks[marks.length - 1] || null;

  const card = document.createElement('article');
  card.className = `train-card${completed ? ' is-completed' : ''}`;
  card.dataset.id = p.id;

  // Верхняя строка: слева дата оплаты, справа дата отметки (и крестик «снять»).
  const top = document.createElement('div');
  top.className = 'train-top';

  const payDate = document.createElement('span');
  payDate.className = 'train-paydate';
  payDate.textContent = formatDateShort(p.date);
  payDate.title = 'Дата оплаты';
  top.append(payDate);

  const markBox = document.createElement('span');
  markBox.className = 'train-markbox';
  if (shown) {
    const dateField = document.createElement('span');
    dateField.className = 'date-field date-field-mark';

    const input = document.createElement('input');
    input.type = 'date';
    input.className = 'date-native';
    input.value = shown.date;
    input.dataset.action = 'mark-date';
    input.dataset.payment = p.id;
    input.dataset.mark = shown.id;
    input.setAttribute('aria-label', `Дата отметки ${formatDateShort(shown.date)} — нажмите, чтобы изменить`);

    const text = document.createElement('span');
    text.className = 'date-text';
    text.textContent = formatDateShort(shown.date);
    text.setAttribute('aria-hidden', 'true');

    dateField.append(input, text);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'mark-remove';
    remove.dataset.action = 'unmark';
    remove.dataset.payment = p.id;
    remove.setAttribute('aria-label', 'Снять отметку');
    remove.textContent = '×';

    markBox.append(dateField, remove);
  }
  top.append(markBox);

  // Имя, пометка об оплате, шкала.
  const main = document.createElement('div');
  main.className = 'train-main';

  const nameWrap = document.createElement('div');
  nameWrap.className = 'train-name-wrap';
  const name = document.createElement('span');
  name.className = 'train-name';
  name.textContent = p.name;
  name.title = p.name;
  nameWrap.append(name);
  if (!p.paid) {
    const badge = document.createElement('span');
    badge.className = 'badge-unpaid';
    badge.textContent = 'не оплачено';
    nameWrap.append(badge);
  }

  main.append(nameWrap, createScale(p, marks));
  card.append(top, main);
  return card;
}

function renderTrainings() {
  const list = $('trainingsList');
  list.replaceChildren();
  // В ТРЕНИРОВКИ попадают только оплаты тренировочных форматов; ведение сюда не попадает.
  const trainingPayments = payments.filter((p) => isTrainingFormat(p));

  if (!trainingPayments.length) {
    list.append(emptyEl('Пока нет оплат тренировок. Добавьте оплату с форматом тренировки в разделе ОПЛАТЫ — здесь появится шкала тренировок.'));
    scheduleOnboardingRefresh();
    return;
  }

  const infos = sortPaymentsNewest(trainingPayments).map((p) => contractOf(p, trainings));
  const active = infos.filter((c) => !c.completed);
  const completed = infos.filter((c) => c.completed);

  const frag = document.createDocumentFragment();
  for (const info of active) frag.append(trainingCard(info, false));

  if (completed.length) {
    const title = document.createElement('div');
    title.className = 'train-section-title';
    title.textContent = `Завершённые · ${completed.length}`;
    frag.append(title);
    for (const info of completed) frag.append(trainingCard(info, true));
  }
  list.append(frag);
  scheduleOnboardingRefresh();
}

function removeMark(markId) {
  const mark = trainings.find((t) => t.id === markId);
  if (!mark) return;
  trainings = trainings.filter((t) => t.id !== markId);
  addTombstone(deletedTrainings, markId, nextUpdatedAt());
  pruneTombstones();
  if (selectedTrainingId === markId) selectedTrainingId = null;
  persist();
  renderTrainings();
}

function handleCellTap(paymentId, idx) {
  const p = findPayment(paymentId);
  if (!p || !isTrainingFormat(p)) return;
  const marks = marksOf(trainings, p.id);

  // Тап по заполненной ячейке: выбрать отметку; повторный тап по выбранной — снять.
  if (idx < marks.length) {
    const mark = marks[idx];
    if (selectedTrainingId === mark.id) {
      playMarkRemove();
      removeMark(mark.id);
    } else {
      playPick();
      selectedTrainingId = mark.id;
      renderTrainings();
    }
    return;
  }

  // Свободная ячейка (следующая свободная вправо): новая отметка с датой «сегодня».
  if (idx >= marks.length && marks.length >= p.block) return;
  playMarkAdd();
  const createdAt = nextCreatedAt();
  const mark = {
    id: makeId(),
    paymentId: p.id,
    date: todayStr(),
    createdAt,
    updatedAt: nextUpdatedAt(),
  };
  trainings.push(mark);
  selectedTrainingId = mark.id;
  persist();
  renderTrainings();
  if (!locked && onboardingState.step === 'train_mark') {
    onboardingPaymentId = p.id;
    releaseOnboardingDate();
    applyOnboardingState(completeTrainMark(onboardingState));
    updateOnboardingOverlay();
  }
}

function handleUnmark(paymentId) {
  const p = findPayment(paymentId);
  if (!p || !isTrainingFormat(p)) return;
  const marks = marksOf(trainings, p.id);
  if (!marks.length) return;
  const selected = marks.find((m) => m.id === selectedTrainingId);
  const shown = selected || marks[marks.length - 1];
  removeMark(shown.id);
}

/* ------------------------------ ОПЛАТЫ ------------------------------ */

function paymentRow(p) {
  const row = document.createElement('div');
  row.className = 'pay-row cols';
  row.dataset.id = p.id;

  // Редактирование открывается нажатием на имя (без карандаша).
  const name = document.createElement('button');
  name.type = 'button';
  name.className = 'pay-name';
  name.dataset.action = 'edit';
  name.setAttribute('aria-label', `${p.name} — изменить оплату`);
  name.title = 'Изменить оплату';
  const nameText = document.createElement('span');
  nameText.className = 'pay-name-text';
  nameText.textContent = p.name;
  name.append(nameText);

  const amount = document.createElement('span');
  amount.className = 'pay-amount';
  amount.textContent = formatAmount(p.amount);
  amount.title = formatAmount(p.amount);

  const formatCell = document.createElement('span');
  formatCell.className = 'pay-format';
  formatCell.textContent = formatShortLabel(p);
  formatCell.title = formatLabel(p);

  const date = document.createElement('span');
  date.className = 'pay-date';
  date.textContent = formatDateShort(p.date);

  const coin = document.createElement('button');
  coin.type = 'button';
  coin.className = 'coin';
  coin.dataset.action = 'toggle-paid';
  coin.setAttribute('role', 'checkbox');
  coin.setAttribute('aria-checked', String(p.paid));
  coin.setAttribute('aria-label', p.paid ? 'Оплачено — снять отметку' : 'Не оплачено — отметить оплаченным');
  coin.append(createCheckIcon());

  row.append(name, amount, formatCell, date, coin);
  return row;
}

function renderPayments() {
  const list = $('paymentsList');
  list.replaceChildren();
  if (!payments.length) {
    list.append(emptyEl('Пока нет оплат. Добавьте первую в строке сверху.'));
    return;
  }
  const frag = document.createDocumentFragment();
  for (const p of sortPaymentsNewest(payments)) frag.append(paymentRow(p));
  list.append(frag);
  scheduleOnboardingRefresh();
}

function addPayment() {
  const nameInput = $('addName');
  const amountInput = $('addAmount');
  const dateInput = $('addDate');

  const name = nameInput.value.trim();
  const amount = parseAmount(amountInput.value);
  const date = dateInput.value;
  const formatSelect = $('addFormat');
  const format = normalizeFormat(formatSelect ? formatSelect.value : '');

  if (!name) {
    toast('Введите имя оплаты', true);
    nameInput.focus();
    return;
  }
  if (amount === null) {
    toast('Введите сумму больше нуля', true);
    amountInput.focus();
    return;
  }
  if (!format) {
    toast('Выберите формат', true);
    if (formatSelect) formatSelect.focus();
    return;
  }
  if (!isValidDateStr(date)) {
    toast('Выберите дату', true);
    dateInput.focus();
    return;
  }

  const createdAt = Date.now();
  const wasOnboardingConfirm = !locked && onboardingState.step === 'pay_confirm';
  const created = {
    id: makeId(),
    name,
    amount,
    format,
    block: formatBlock(format),
    date,
    paid: true,
    createdAt,
    updatedAt: nextUpdatedAt(),
  };
  payments.push(created);
  persist();
  playAdd();
  // После добавления очищаем все поля формы: имя, сумма, формат (снова подсказка «формат») и дата (сегодня).
  nameInput.value = '';
  amountInput.value = '';
  if (formatSelect) {
    formatSelect.value = '';
    syncFormatPlaceholder(formatSelect);
  }
  setDateValue('addDate', todayStr());
  renderPayments();

  if (wasOnboardingConfirm) {
    onboardingPaymentId = created.id;
    releaseOnboardingDate();
    applyOnboardingState(withOnboardingStep(onboardingState, 'pay_status'));
    updateOnboardingOverlay();
    return;
  }

  const first = $('paymentsList').querySelector('.pay-row');
  if (first && first.scrollIntoView) first.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  nameInput.focus({ preventScroll: true });
  scheduleOnboardingRefresh();
}

function togglePaid(id) {
  const p = findPayment(id);
  if (!p) return;
  p.paid = !p.paid;
  p.updatedAt = nextUpdatedAt();
  persist();
  renderPayments();
  // Возвращаем фокус на монетку той же строки (для клавиатуры и скринридеров)
  for (const row of $('paymentsList').querySelectorAll('.pay-row')) {
    if (row.dataset.id === id) {
      const coin = row.querySelector('.coin');
      if (coin) coin.focus({ preventScroll: true });
      break;
    }
  }
}

/* --------------------------- Редактирование --------------------------- */

const dialog = $('editDialog');

function amountToInput(n) {
  return String(n).replace('.', ',');
}

function syncFormatPlaceholder(select) {
  if (!select) return;
  select.classList.toggle('is-placeholder', !select.value);
}

function fillFormatSelect(select, withPlaceholder = false) {
  if (!select) return;
  select.replaceChildren();
  if (withPlaceholder) {
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'формат';
    placeholder.disabled = true;
    select.append(placeholder);
  }
  for (const f of PAYMENT_FORMATS) {
    const option = document.createElement('option');
    option.value = f.id;
    option.textContent = f.label;
    select.append(option);
  }
  if (withPlaceholder) {
    select.value = '';
    syncFormatPlaceholder(select);
  }
}

function showEditError(message) {
  const err = $('editError');
  err.textContent = message;
  err.hidden = !message;
}

function closeEdit() {
  if (dialog.open) dialog.close();
  document.body.classList.remove('modal-open');
}

function openEdit(p) {
  editId = p.id;
  editFormat = formatOf(p);
  $('editName').value = p.name;
  $('editAmount').value = amountToInput(p.amount);
  setDateValue('editDate', p.date);
  $('editFormat').value = editFormat;
  showEditError('');
  document.body.classList.add('modal-open');
  if (!dialog.open) dialog.showModal();
}

$('editForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const p = findPayment(editId);
  if (!p) {
    closeEdit();
    return;
  }
  const name = $('editName').value.trim();
  const amount = parseAmount($('editAmount').value);
  const date = $('editDate').value;
  const format = normalizeFormat($('editFormat').value) || editFormat || DEFAULT_FORMAT;
  const block = formatBlock(format);

  if (!name) {
    showEditError('Введите имя оплаты');
    $('editName').focus();
    return;
  }
  if (amount === null) {
    showEditError('Введите сумму больше нуля');
    $('editAmount').focus();
    return;
  }
  if (!isValidDateStr(date)) {
    showEditError('Выберите дату');
    return;
  }
  const marked = trainings.filter((t) => t.paymentId === p.id).length;
  if (!isTrainingFormat(format) && marked > 0) {
    showEditError(
      `По оплате уже отмечено тренировок: ${marked}. Ведение не отмечается тренировками — сначала снимите отметки в ТРЕНИРОВКАХ.`,
    );
    return;
  }
  if (isTrainingFormat(format) && block < marked) {
    showEditError(
      `Уже отмечено тренировок: ${marked}. Формат не может быть меньше — сначала снимите лишние отметки в ТРЕНИРОВКАХ.`,
    );
    return;
  }

  p.name = name;
  p.amount = amount;
  p.format = format;
  p.block = block;
  p.date = date;
  p.updatedAt = nextUpdatedAt();
  persist();
  closeEdit();
  renderPayments();
});

$('editDelete').addEventListener('click', () => {
  const p = findPayment(editId);
  if (!p) return;
  const count = trainings.filter((t) => t.paymentId === p.id).length;
  const question =
    count > 0
      ? `Удалить оплату «${p.name}» и отметки тренировок (${count})?`
      : `Удалить оплату «${p.name}»?`;
  if (!confirm(question)) return;
  const ts = nextUpdatedAt();
  addTombstone(deletedPayments, p.id, ts);
  for (const t of trainings.filter((x) => x.paymentId === p.id)) {
    addTombstone(deletedTrainings, t.id, ts);
  }
  payments = payments.filter((x) => x.id !== p.id);
  trainings = trainings.filter((t) => t.paymentId !== p.id);
  pruneTombstones();
  expandedContracts.delete(p.id);
  persist();
  closeEdit();
  renderPayments();
  toast('Оплата удалена');
});

$('editCancel').addEventListener('click', closeEdit);

dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closeEdit();
});

// Закрытие по Esc и любое другое закрытие диалога
dialog.addEventListener('close', () => {
  editId = null;
  document.body.classList.remove('modal-open');
  if (onboardingEdit) {
    cleanupOnboardingEdit();
    if (!locked && onboardingState.step === 'pay_edit') {
      setOnboardingStateAndUpdate(completePayEdit(onboardingState));
    }
  }
});

dialog.addEventListener('input', () => {
  if (onboardingEdit) cancelOnboardingEditAutoclose();
});
dialog.addEventListener('change', () => {
  if (onboardingEdit) cancelOnboardingEditAutoclose();
});

/* --------------------------- Резервная копия --------------------------- */

$('exportBtn').addEventListener('click', () => {
  try {
    const blob = new Blob([makeBackup(payments, trainings, events, new Date())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gympay-backup-${todayStr()}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast(`Экспортировано: оплат ${payments.length}, отметок ${trainings.length}, событий ${events.length}`);
  } catch {
    toast('Не удалось сохранить файл', true);
  }
});

$('importBtn').addEventListener('click', () => $('importFile').click());

$('importFile').addEventListener('change', async () => {
  const input = $('importFile');
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const imported = parseBackup(text);
    const ok = confirm(
      `Заменить текущие данные (оплат: ${payments.length}, отметок: ${trainings.length}, событий: ${events.length}) данными из файла (оплат: ${imported.payments.length}, отметок: ${imported.trainings.length}, событий: ${imported.events.length})?`,
    );
    if (!ok) return;
    const ts = nextUpdatedAt();
    const oldPayIds = payments.map((p) => p.id);
    const oldTrainIds = trainings.map((t) => t.id);
    const oldEventIds = events.map((e) => e.id);

    const seen = new Set();
    const base = ts;
    const newPayments = imported.payments.map((raw, i) => {
      const p = { ...raw };
      if (!p.id || seen.has(p.id)) p.id = makeId();
      seen.add(p.id);
      if (!p.createdAt) p.createdAt = base + i;
      // Импорт заменяет данные: помечаем записи самыми свежими, чтобы они победили в объединении.
      p.updatedAt = base + i + 1;
      return p;
    });
    const payIds = new Set(newPayments.map((p) => p.id));
    const seenMarks = new Set();
    const newTrainings = imported.trainings
      .filter((t) => payIds.has(t.paymentId))
      .map((raw, i) => {
        const t = { ...raw };
        if (!t.id || seenMarks.has(t.id)) t.id = makeId();
        seenMarks.add(t.id);
        if (!t.createdAt) t.createdAt = base + i + 1;
        t.updatedAt = base + newPayments.length + i + 1;
        return t;
      });
    const newTrainIds = new Set(newTrainings.map((t) => t.id));

    // Удалённые импортом прежние записи получают надгробия, чтобы удаление дошло до сервера.
    for (const id of oldPayIds) if (!payIds.has(id)) addTombstone(deletedPayments, id, base);
    for (const id of oldTrainIds) if (!newTrainIds.has(id)) addTombstone(deletedTrainings, id, base);

    payments = newPayments;
    trainings = newTrainings;

    const seenEvents = new Set();
    events = (imported.events || [])
      .filter((e) => e && typeof e === 'object' && e.deleted !== true)
      .map((raw, i) => {
        const ev = { ...raw };
        if (!ev.id || seenEvents.has(ev.id)) ev.id = makeId();
        seenEvents.add(ev.id);
        if (!ev.createdAt) ev.createdAt = base + i;
        // Импорт заменяет расписание: события из файла получают самые свежие метки.
        ev.updatedAt = base + newPayments.length + newTrainings.length + i + 1;
        return ev;
      });
    const newEventIds = new Set(events.map((e) => e.id));
    for (const id of oldEventIds) if (!newEventIds.has(id)) addTombstone(deletedEvents, id, base);
    pruneTombstones();

    selectedTrainingId = null;
    expandedContracts.clear();
    persist();
    renderCurrentPage({ scrollToData: false });
    toast(
      `Импортировано: оплат ${payments.length}, отметок ${trainings.length}, событий ${events.length}`,
    );
  } catch (err) {
    toast(err && err.message ? err.message : 'Не удалось прочитать файл', true);
  }
});

/* ------------------------------ НАСТРОЙКИ ------------------------------ */

const settingsDialog = $('settingsDialog');
const MODE_STANDALONE = typeof window.matchMedia === 'function'
  && window.matchMedia('(display-mode: standalone)').matches;

function updateSoundToggle() {
  const btn = $('soundToggle');
  if (!btn) return;
  btn.setAttribute('aria-checked', String(soundEnabled));
  btn.setAttribute('aria-label', soundEnabled ? 'Выключить звуки' : 'Включить звуки');
}

function detectDeviceKind() {
  const standalone = MODE_STANDALONE
    || (typeof navigator !== 'undefined' && navigator.standalone === true);
  if (standalone) return 'installed';
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  const platform = (typeof navigator !== 'undefined' && navigator.platform) || '';
  const touch = (typeof navigator !== 'undefined' && navigator.maxTouchPoints) || 0;
  const ios = /iPad|iPhone|iPod/i.test(ua) || (platform === 'MacIntel' && touch > 1);
  if (ios) return /iPad/i.test(ua) || platform === 'MacIntel' ? 'ipad' : 'iphone';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

const INSTALL_DEVICE_LABELS = {
  installed: 'Приложение уже установлено на этом устройстве',
  iphone: 'Определён телефон: iPhone — нажмите, чтобы добавить на экран',
  ipad: 'Определён планшет: iPad — нажмите, чтобы добавить на экран',
  android: 'Определён телефон: Android — нажмите, чтобы установить',
  desktop: 'Определён компьютер — покажем, как установить на телефон',
};

let installIntroRevealed = false;
let installRevealTimer = null;

function updateInstallUi() {
  const hint = $('installHint');
  const cta = $('installCta');
  const btn = $('installBigBtn');
  const title = $('installBigTitle');
  const label = $('installDeviceLabel');
  const kind = detectDeviceKind();
  if (title) title.textContent = kind === 'installed' ? 'ПРИЛОЖЕНИЕ УСТАНОВЛЕНО' : 'УСТАНОВИТЬ НА ТЕЛЕФОН';
  if (label) {
    label.textContent = kind === 'installed'
      ? INSTALL_DEVICE_LABELS.installed
      : 'Покажем, как установить приложение Gym&Pay на телефон.';
  }
  if (btn) {
    btn.classList.toggle('is-installed', kind === 'installed');
    btn.setAttribute('aria-label', kind === 'installed' ? 'Приложение уже установлено' : 'Установить на телефон');
  }
  if (cta && !cta.hidden) cta.classList.remove('is-installed');
  if (hint) {
    hint.textContent = kind === 'installed'
      ? 'Приложение уже установлено на это устройство и работает офлайн.'
      : 'Установка: большая кнопка «УСТАНОВИТЬ НА ТЕЛЕФОН» вверху настроек — приложение определит устройство и подскажет, как добавить его на экран.';
  }
}

function clearInstallReveal() {
  if (installRevealTimer) {
    clearTimeout(installRevealTimer);
    installRevealTimer = null;
  }
  const cta = $('installCta');
  if (cta) cta.classList.remove('is-reveal');
}

function cancelInstallReveal() {
  clearInstallReveal();
}

function showInstallHelp(kind) {
  const dialog = $('installHelpDialog');
  if (!dialog) return;
  const title = $('installHelpTitle');
  const deviceEl = $('installHelpDevice');
  const stepsEl = $('installHelpSteps');
  const noteEl = $('installHelpNote');
  const ios = kind === 'iphone' || kind === 'ipad';
  let steps;
  let note = '';
  if (ios) {
    if (deviceEl) deviceEl.textContent = kind === 'ipad' ? 'Определён планшет: iPad' : 'Определён телефон: iPhone';
    steps = [
      'Нажмите «Поделиться» — квадрат со стрелкой вверх в нижней панели Safari.',
      'Пролистайте меню и выберите «На экран „Домой“».',
      'Нажмите «Добавить» — значок Gym&Pay появится на экране «Домой».',
    ];
    note = 'На iPhone установка выполняется через меню «Поделиться» в Safari.';
  } else if (kind === 'android') {
    if (deviceEl) deviceEl.textContent = 'Определён телефон: Android';
    steps = [
      'Нажмите меню ⋮ в правом верхнем углу браузера Chrome.',
      'Выберите «Установить приложение» или «Добавить на главный экран».',
      'Подтвердите установку — значок Gym&Pay появится на экране «Домой».',
    ];
    note = 'В других браузерах пункт может называться «Установить» или «На главный экран».';
  } else {
    if (deviceEl) deviceEl.textContent = 'Определён компьютер';
    steps = [
      'Откройте gym-pay.tech на телефоне (Android или iPhone).',
      'Войдите по коду и нажмите в настройках большую кнопку «УСТАНОВИТЬ НА ТЕЛЕФОН».',
      'Следуйте подсказке для вашего телефона. На компьютере в Chrome можно нажать значок установки в адресной строке или меню ⋮ → «Установить Gym&Pay».',
    ];
    note = 'На телефоне приложение устанавливается на экран «Домой» и работает как обычное приложение.';
  }
  if (title) title.textContent = 'Установка на телефон';
  if (stepsEl) {
    stepsEl.textContent = '';
    for (const text of steps) {
      const li = document.createElement('li');
      li.textContent = text;
      stepsEl.append(li);
    }
  }
  if (noteEl) {
    noteEl.textContent = note;
    noteEl.hidden = !note;
  }
  if (!dialog.open) {
    document.body.classList.add('modal-open');
    dialog.showModal();
  }
}

function refreshSettingsUi() {
  applyTheme(theme, false);
  applyFontSize(fontSize, false);
  updateSoundToggle();
  initScheduleControls();
  syncScheduleControls();
  updateSubscriptionUi();
  updateInstallUi();
}

function openSettings({ revealInstall = false } = {}) {
  if (locked || settingsDialog.open) return;
  if (onboardingOverlay && onboardingOverlay.isActive()) onboardingOverlay.addHold('settings');
  refreshSettingsUi();
  const cta = $('installCta');
  clearInstallReveal();
  if (cta) {
    if (revealInstall && !installIntroRevealed) {
      cta.hidden = true;
      installRevealTimer = setTimeout(() => {
        installRevealTimer = null;
        installIntroRevealed = true;
        if (!cta || !settingsDialog.open) return;
        cta.hidden = false;
        cta.classList.remove('is-reveal');
        void cta.offsetWidth;
        cta.classList.add('is-reveal');
      }, INSTALL_REVEAL_MS);
    } else {
      installIntroRevealed = true;
      cta.hidden = false;
    }
  }
  document.body.classList.add('modal-open');
  settingsDialog.showModal();
  try {
    history.pushState({ settingsOpen: true }, '', location.href);
    settingsHistoryPushed = true;
  } catch {
    settingsHistoryPushed = false;
  }
}

function closeSettings({ fromHistory = false, after = null } = {}) {
  const wasOpen = settingsDialog.open;
  const cleanupHistory = settingsHistoryPushed && !fromHistory;
  settingsHistoryPushed = false;
  cancelInstallReveal();
  if (wasOpen) {
    document.body.classList.remove('modal-open');
    settingsDialog.close();
  }
  if (cleanupHistory) {
    pendingSettingsNav = after || null;
    history.back();
    return;
  }
  if (after) after();
}

settingsDialog.addEventListener('close', () => {
  cancelInstallReveal();
  document.body.classList.remove('modal-open');
  if (onboardingOverlay) onboardingOverlay.removeHold('settings');
  if (settingsHistoryPushed) {
    settingsHistoryPushed = false;
    history.back();
  }
});

$('settingsToggle').addEventListener('click', () => {
  if (locked || settingsDialog.open) return;
  if (!isGearUnlocked(onboardingState)) return;
  if (needsSettingsHint(onboardingState)) {
    onboardingActive = true;
    setOnboardingStateAndUpdate(startSettingsHint(onboardingState));
    return;
  }
  openSettings();
});
$('settingsClose').addEventListener('click', () => closeSettings());

settingsDialog.addEventListener('click', (event) => {
  if (event.target === settingsDialog) closeSettings();
});

window.addEventListener('popstate', () => {
  if (settingsDialog.open) {
    settingsHistoryPushed = false;
    cancelInstallReveal();
    document.body.classList.remove('modal-open');
    settingsDialog.close();
    if (onboardingOverlay) onboardingOverlay.removeHold('settings');
  }
  const after = pendingSettingsNav;
  pendingSettingsNav = null;
  if (after) after();
});

$('fontSizeRange').addEventListener('input', () => {
  const idx = Number($('fontSizeRange').value);
  applyFontSize(FONT_SIZES[idx] || 'medium');
});

$('soundToggle').addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  saveSoundEnabled(soundEnabled);
  setSoundEnabled(soundEnabled);
  updateSoundToggle();
  if (soundEnabled) {
    unlockSounds();
    playTap();
  }
});

$('logoutBtn').addEventListener('click', () => {
  const ok = confirm(
    'Выйти на этом устройстве? Для входа снова понадобится код доступа. Оплаты, отметки тренировок и расписание этого кода сохранятся на устройстве.',
  );
  if (!ok) return;
  resetDeviceAccess();
  closeSettings();
  showLock('Введите код доступа, чтобы снова войти на этом устройстве.');
});

$('resetSettingsBtn').addEventListener('click', () => {
  const ok = confirm(
    'Сбросить настройки? Вернутся тёмная тема, средний размер текста и часы календаря 07:00–23:00. Оплаты, отметки, расписание и доступ не изменятся.',
  );
  if (!ok) return;
  applyTheme('dark');
  applyFontSize('medium');
  scheduleSettings = normalizeScheduleSettings({ view: 'day', from: 7, to: 23 });
  saveScheduleSettings(scheduleSettings);
  syncScheduleControls();
  renderSchedule();
  toast('Настройки сброшены');
});

$('openInstructions').addEventListener('click', () => {
  if (currentPage && currentPage !== 'instructions') instructionsOrigin = currentPage;
  closeSettings({ after: () => { location.hash = '#instructions'; } });
});

$('instructionsBack').addEventListener('click', () => {
  if (instructionsOrigin) {
    instructionsOrigin = null;
    history.back();
  } else {
    location.hash = '#trainings';
  }
});

async function handleInstallBigClick() {
  const kind = detectDeviceKind();
  if (kind === 'installed') {
    toast('Приложение уже установлено на этом устройстве');
    return;
  }
  if (deferredInstallPrompt) {
    const promptEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      updateInstallUi();
      if (choice && choice.outcome === 'accepted') {
        toast('Устанавливаем приложение…');
        return;
      }
    } catch {
      updateInstallUi();
      showInstallHelp(kind);
      return;
    }
    updateInstallUi();
    return;
  }
  showInstallHelp(kind);
}

$('installBigBtn').addEventListener('click', handleInstallBigClick);

const installHelpDialog = $('installHelpDialog');
if (installHelpDialog) {
  installHelpDialog.addEventListener('click', (event) => {
    if (event.target === installHelpDialog) installHelpDialog.close();
  });
  installHelpDialog.addEventListener('close', () => {
    if (!settingsDialog.open) document.body.classList.remove('modal-open');
  });
  const okBtn = $('installHelpOk');
  if (okBtn) okBtn.addEventListener('click', () => installHelpDialog.close());
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallUi();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  updateInstallUi();
  toast('Приложение установлено');
});

/* ------------------------------ РАСПИСАНИЕ ------------------------------ */

const WEEKDAY_MON = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const SLOT_ROW_H = 44;

function hourLabel(h) {
  return minutesToTime(h * 60);
}

function initScheduleControls() {
  const fromSel = $('scheduleFrom');
  const toSel = $('scheduleTo');
  if (fromSel && !fromSel.options.length) {
    for (let h = 0; h <= 23; h += 1) {
      const opt = document.createElement('option');
      opt.value = String(h);
      opt.textContent = hourLabel(h);
      fromSel.append(opt);
    }
  }
  if (toSel && !toSel.options.length) {
    for (let h = 1; h <= 24; h += 1) {
      const opt = document.createElement('option');
      opt.value = String(h);
      opt.textContent = hourLabel(h);
      toSel.append(opt);
    }
  }
  const startSel = $('eventStart');
  if (startSel && !startSel.options.length) {
    for (let m = 0; m < 1440; m += SLOT_MINUTES) {
      const opt = document.createElement('option');
      opt.value = String(m);
      opt.textContent = minutesToTime(m);
      startSel.append(opt);
    }
  }
}

function syncScheduleControls() {
  const fromSel = $('scheduleFrom');
  const toSel = $('scheduleTo');
  if (fromSel) fromSel.value = String(scheduleSettings.from);
  if (toSel) toSel.value = String(scheduleSettings.to);
  for (const btn of document.querySelectorAll('#scheduleViewSeg .seg-btn')) {
    const active = btn.dataset.view === scheduleSettings.view;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function eventTimeLabel(ev) {
  const endTotal = ev.start + ev.duration;
  const end = endTotal % 1440;
  return `${minutesToTime(ev.start)}–${minutesToTime(end)}${endTotal >= 1440 ? ' (+1 дн.)' : ''}`;
}

function shiftSchedulePeriod(dir) {
  if (scheduleSettings.view === 'day') scheduleDate = addDaysStr(scheduleDate, dir);
  else if (scheduleSettings.view === 'week') scheduleDate = addDaysStr(scheduleDate, dir * 7);
  else scheduleDate = addMonthsStr(scheduleDate, dir);
  renderSchedule();
  playSwipe();
}

function buildDayView() {
  const fromMin = scheduleSettings.from * 60;
  const toMin = scheduleSettings.to * 60;
  const segments = eventSegmentsOnDay(events, scheduleDate);
  const visible = [];
  const outside = [];
  for (const seg of segments) {
    const vs = Math.max(seg.startMin, fromMin);
    const ve = Math.min(seg.endMin, toMin);
    if (ve > vs) visible.push({ ...seg, vs, ve });
    else outside.push(seg);
  }

  const wrap = document.createElement('div');
  wrap.className = 'schedule-day';

  if (outside.length) {
    const strip = document.createElement('div');
    strip.className = 'day-outside';
    const label = document.createElement('span');
    label.className = 'day-outside-label';
    label.textContent = 'Вне сетки:';
    strip.append(label);
    for (const seg of outside) {
      const ev = seg.event;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'day-outside-chip';
      chip.dataset.action = 'event';
      chip.dataset.id = ev.id;
      chip.textContent = `${eventTimeLabel(ev)} · ${ev.title}`;
      strip.append(chip);
    }
    wrap.append(strip);
  }

  const grid = document.createElement('div');
  grid.className = 'day-grid';
  const rows = document.createElement('div');
  rows.className = 'day-rows';
  rows.style.height = `${((toMin - fromMin) / SLOT_MINUTES) * SLOT_ROW_H}px`;

  const count = Math.floor((toMin - fromMin) / SLOT_MINUTES);
  for (let i = 0; i < count; i += 1) {
    const slotStart = fromMin + i * SLOT_MINUTES;
    const row = document.createElement('div');
    row.className = 'day-row';

    const time = document.createElement('span');
    time.className = 'day-time';
    time.textContent = minutesToTime(slotStart);

    const occupied = visible.some((s) => slotStart >= s.startMin && slotStart < s.endMin);
    let slot;
    if (occupied) {
      slot = document.createElement('div');
      slot.className = 'day-slot is-occupied';
    } else {
      slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'day-slot is-free';
      slot.dataset.action = 'slot';
      slot.dataset.date = scheduleDate;
      slot.dataset.start = String(slotStart);
      slot.setAttribute(
        'aria-label',
        `${formatDayHeader(scheduleDate)}, ${minutesToTime(slotStart)} — добавить событие`,
      );
    }
    row.append(time, slot);
    rows.append(row);
  }

  const overlay = document.createElement('div');
  overlay.className = 'day-events';
  for (const seg of visible) {
    const ev = seg.event;
    const block = document.createElement('button');
    block.type = 'button';
    block.className = 'schedule-event';
    block.dataset.action = 'event';
    block.dataset.id = ev.id;
    const top = ((seg.vs - fromMin) / SLOT_MINUTES) * SLOT_ROW_H;
    const height = ((seg.ve - seg.vs) / SLOT_MINUTES) * SLOT_ROW_H;
    block.style.top = `${top + 2}px`;
    block.style.height = `${Math.max(26, height - 4)}px`;

    const title = document.createElement('span');
    title.className = 'schedule-event-title';
    title.textContent = ev.title;
    const timeLabel = document.createElement('span');
    timeLabel.className = 'schedule-event-time';
    timeLabel.textContent = eventTimeLabel(ev);
    block.append(title, timeLabel);
    block.setAttribute('aria-label', `${ev.title}, ${eventTimeLabel(ev)}. Изменить событие`);
    overlay.append(block);
  }

  grid.append(rows, overlay);
  wrap.append(grid);
  return wrap;
}

function buildWeekView() {
  const start = startOfWeekStr(scheduleDate);
  const wrap = document.createElement('div');
  wrap.className = 'week-view';
  const today = todayStr();

  for (let i = 0; i < 7; i += 1) {
    const date = addDaysStr(start, i);
    const card = document.createElement('section');
    card.className = `week-day${date === today ? ' is-today' : ''}`;

    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'week-day-head';
    head.dataset.action = 'week-day';
    head.dataset.date = date;
    head.setAttribute('aria-label', `${formatDayHeader(date)} — открыть день`);
    const weekday = document.createElement('span');
    weekday.className = 'week-day-name';
    weekday.textContent = WEEKDAYS_SHORT[weekdayOfDate(date)];
    const dateLabel = document.createElement('span');
    dateLabel.className = 'week-day-date';
    dateLabel.textContent = formatDateShort(date);
    head.append(weekday, dateLabel);

    const list = document.createElement('div');
    list.className = 'week-events';
    const segs = eventSegmentsOnDay(events, date);
    if (!segs.length) {
      const none = document.createElement('span');
      none.className = 'week-empty';
      none.textContent = 'нет событий';
      list.append(none);
    } else {
      for (const seg of segs) {
        const ev = seg.event;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'week-event';
        btn.dataset.action = 'event';
        btn.dataset.id = ev.id;
        const timeLabel = document.createElement('span');
        timeLabel.className = 'week-event-time';
        timeLabel.textContent = eventTimeLabel(ev);
        const title = document.createElement('span');
        title.className = 'week-event-title';
        title.textContent = ev.title;
        btn.append(timeLabel, title);
        list.append(btn);
      }
    }
    card.append(head, list);
    wrap.append(card);
  }
  return wrap;
}

function buildMonthView() {
  const p = parseDateStr(scheduleDate);
  if (!p) return document.createDocumentFragment();
  const monthKey = monthKeyOfDate(scheduleDate);
  const firstDate = `${monthKey}-01`;
  const offset = (weekdayOfDate(firstDate) + 6) % 7;
  const totalDays = daysInMonth(p.y, p.m);
  const cells = Math.ceil((offset + totalDays) / 7) * 7;
  const gridStart = addDaysStr(firstDate, -offset);
  const today = todayStr();

  const wrap = document.createElement('div');
  wrap.className = 'month-view';

  const weekdays = document.createElement('div');
  weekdays.className = 'month-weekdays';
  for (const wd of WEEKDAY_MON) {
    const span = document.createElement('span');
    span.textContent = wd;
    weekdays.append(span);
  }
  wrap.append(weekdays);

  const grid = document.createElement('div');
  grid.className = 'month-grid';
  for (let i = 0; i < cells; i += 1) {
    const date = addDaysStr(gridStart, i);
    const d = parseDateStr(date);
    const inMonth = monthKeyOfDate(date) === monthKey;
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = `month-cell${inMonth ? '' : ' is-other'}${date === today ? ' is-today' : ''}`;
    cell.dataset.action = 'month-day';
    cell.dataset.date = date;
    cell.setAttribute('aria-label', `${formatDayHeader(date)} — открыть день`);

    const num = document.createElement('span');
    num.className = 'month-daynum';
    num.textContent = d ? String(d.d) : '—';
    cell.append(num);

    for (const seg of eventSegmentsOnDay(events, date)) {
      const ev = seg.event;
      const chip = document.createElement('span');
      chip.className = 'month-event';
      const time = document.createElement('span');
      time.className = 'month-event-time';
      time.textContent = seg.continuesFromPrev ? '→' : minutesToTime(seg.startMin);
      const title = document.createElement('span');
      title.className = 'month-event-title';
      title.textContent = ev.title;
      chip.append(time, title);
      cell.append(chip);
    }
    grid.append(cell);
  }
  wrap.append(grid);
  return wrap;
}

function renderSchedule() {
  initScheduleControls();
  syncScheduleControls();
  const titleEl = $('scheduleTitle');
  const body = $('scheduleBody');
  if (!titleEl || !body) return;
  body.replaceChildren();
  if (scheduleSettings.view === 'day') {
    titleEl.textContent = formatDayHeader(scheduleDate);
    body.append(buildDayView());
  } else if (scheduleSettings.view === 'week') {
    titleEl.textContent = formatWeekRange(startOfWeekStr(scheduleDate));
    body.append(buildWeekView());
  } else {
    titleEl.textContent = formatMonthHeader(scheduleDate);
    body.append(buildMonthView());
  }
  scheduleOnboardingRefresh();
}

/* ------------------------- Диалог события ------------------------- */

const eventDialog = $('eventDialog');

function syncEventDuration() {
  for (const btn of eventDialog.querySelectorAll('#eventDurationSeg .seg-btn')) {
    const active = Number(btn.dataset.duration) === eventDuration;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function showEventError(message) {
  const err = $('eventError');
  err.textContent = message;
  err.hidden = !message;
}

function openNewEvent(date, startMin) {
  eventEditId = null;
  eventDuration = 60;
  $('eventDialogTitle').textContent = 'Новое событие';
  $('eventTitleInput').value = '';
  setDateValue('eventDate', date);
  const startSel = $('eventStart');
  startSel.value = String(startMin);
  syncEventDuration();
  showEventError('');
  $('eventDelete').hidden = true;
  document.body.classList.add('modal-open');
  if (!eventDialog.open) eventDialog.showModal();
  setTimeout(() => {
    if (eventDialog.open) $('eventTitleInput').focus();
  }, 40);
}

function openExistingEvent(id) {
  const ev = events.find((e) => e.id === id);
  if (!ev) return;
  eventEditId = ev.id;
  eventDuration = ev.duration;
  $('eventDialogTitle').textContent = 'Событие';
  $('eventTitleInput').value = ev.title;
  setDateValue('eventDate', ev.date);
  $('eventStart').value = String(ev.start);
  syncEventDuration();
  showEventError('');
  $('eventDelete').hidden = false;
  document.body.classList.add('modal-open');
  if (!eventDialog.open) eventDialog.showModal();
}

function closeEventDialog() {
  if (eventDialog.open) eventDialog.close();
  document.body.classList.remove('modal-open');
}

$('eventForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const title = $('eventTitleInput').value.trim().slice(0, 80);
  const date = $('eventDate').value;
  const start = Number($('eventStart').value);

  if (!title) {
    showEventError('Введите короткую фразу события');
    $('eventTitleInput').focus();
    return;
  }
  if (!isValidDateStr(date)) {
    showEventError('Выберите дату');
    return;
  }
  if (!Number.isInteger(start) || start < 0 || start >= 1440 || start % SLOT_MINUTES !== 0) {
    showEventError('Выберите время начала');
    return;
  }
  if (!EVENT_DURATIONS.includes(eventDuration)) {
    showEventError('Выберите длительность');
    return;
  }
  if (!isRangeFree(events, date, start, eventDuration, eventEditId)) {
    showEventError('Это время уже занято другим событием');
    return;
  }

  const now = nextUpdatedAt();
  if (eventEditId) {
    const ev = events.find((e) => e.id === eventEditId);
    if (!ev) {
      closeEventDialog();
      return;
    }
    ev.title = title;
    ev.date = date;
    ev.start = start;
    ev.duration = eventDuration;
    ev.updatedAt = now;
  } else {
    events.push({
      id: makeId(),
      title,
      date,
      start,
      duration: eventDuration,
      createdAt: now,
      updatedAt: now,
    });
  }
  scheduleDate = date;
  persistSchedule();
  closeEventDialog();
  playEventSaved();
  renderSchedule();
});

$('eventDelete').addEventListener('click', () => {
  const ev = events.find((e) => e.id === eventEditId);
  if (!ev) return;
  if (!confirm(`Удалить событие «${ev.title}»?`)) return;
  events = events.filter((e) => e.id !== ev.id);
  addTombstone(deletedEvents, ev.id, nextUpdatedAt());
  persistSchedule();
  closeEventDialog();
  playEventDeleted();
  renderSchedule();
});

$('eventCancel').addEventListener('click', closeEventDialog);

for (const btn of eventDialog.querySelectorAll('#eventDurationSeg .seg-btn')) {
  btn.addEventListener('click', () => {
    eventDuration = Number(btn.dataset.duration);
    syncEventDuration();
  });
}

eventDialog.addEventListener('click', (event) => {
  if (event.target === eventDialog) closeEventDialog();
});

eventDialog.addEventListener('close', () => {
  eventEditId = null;
  document.body.classList.remove('modal-open');
});

/* ------------------------- События РАСПИСАНИЯ ------------------------- */

$('schedulePrev').addEventListener('click', () => shiftSchedulePeriod(-1));
$('scheduleNext').addEventListener('click', () => shiftSchedulePeriod(1));

$('scheduleToday').addEventListener('click', () => {
  scheduleDate = todayStr();
  renderSchedule();
});

$('scheduleViewSeg').addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-view]');
  if (!btn) return;
  const view = btn.dataset.view;
  if (!SCHEDULE_VIEWS.includes(view) || view === scheduleSettings.view) return;
  scheduleSettings = normalizeScheduleSettings({ ...scheduleSettings, view });
  saveScheduleSettings(scheduleSettings);
  renderSchedule();
});

$('scheduleFrom').addEventListener('change', () => {
  scheduleSettings = normalizeScheduleSettings({
    ...scheduleSettings,
    from: Number($('scheduleFrom').value),
  });
  saveScheduleSettings(scheduleSettings);
  syncScheduleControls();
  renderSchedule();
});

$('scheduleTo').addEventListener('change', () => {
  scheduleSettings = normalizeScheduleSettings({
    ...scheduleSettings,
    to: Number($('scheduleTo').value),
  });
  saveScheduleSettings(scheduleSettings);
  syncScheduleControls();
  renderSchedule();
});

let scheduleSwipeJustHandled = false;

$('scheduleBody').addEventListener('click', (event) => {
  if (scheduleSwipeJustHandled) {
    scheduleSwipeJustHandled = false;
    return;
  }
  const slot = event.target.closest('[data-action="slot"]');
  if (slot) {
    playSlot();
    openNewEvent(slot.dataset.date, Number(slot.dataset.start));
    return;
  }
  const evBtn = event.target.closest('[data-action="event"]');
  if (evBtn) {
    openExistingEvent(evBtn.dataset.id);
    return;
  }
  const dayBtn = event.target.closest('[data-action="week-day"], [data-action="month-day"]');
  if (dayBtn) {
    scheduleDate = dayBtn.dataset.date;
    scheduleSettings = normalizeScheduleSettings({ ...scheduleSettings, view: 'day' });
    saveScheduleSettings(scheduleSettings);
    playSwipe();
    renderSchedule();
  }
});

let scheduleSwipeStart = null;

$('scheduleBody').addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  scheduleSwipeStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
});

$('scheduleBody').addEventListener('pointerup', (event) => {
  if (!scheduleSwipeStart || event.pointerId !== scheduleSwipeStart.id) return;
  const dx = event.clientX - scheduleSwipeStart.x;
  const dy = event.clientY - scheduleSwipeStart.y;
  scheduleSwipeStart = null;
  if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
  scheduleSwipeJustHandled = true;
  setTimeout(() => {
    scheduleSwipeJustHandled = false;
  }, 80);
  shiftSchedulePeriod(dx < 0 ? 1 : -1);
});

$('scheduleBody').addEventListener('pointercancel', () => {
  scheduleSwipeStart = null;
});

/* ----------------------- КОНТРАКТЫ (диаграммы + список) ----------------------- */

function ensureContractsRange() {
  if (contractsPeriod.custom && contractsPeriod.from && contractsPeriod.to) return;
  const today = todayStr();
  const range = monthlyRange(payments, today, trainings);
  if (range) {
    contractsPeriod.from = range.from;
    contractsPeriod.to = range.to;
  } else {
    const key = monthKeyOfDate(today);
    contractsPeriod.from = key;
    contractsPeriod.to = key;
  }
}

function renderContracts({ scrollToData = false } = {}) {
  ensureContractsRange();
  $('contractFrom').value = contractsPeriod.from;
  $('contractTo').value = contractsPeriod.to;
  renderContractsSummary();
  renderMoneySection(scrollToData);
  renderTrainingChartSection(scrollToData);
  renderContractsList();
  scheduleOnboardingRefresh();
}

function renderContractsSummary() {
  const data = computeContractSummary(payments, contractsPeriod.from, contractsPeriod.to);
  $('contractPaidTotal').textContent = formatAmount(data.paidTotal);
  $('contractUnpaidTotal').textContent = formatAmount(data.unpaidTotal);

  const formatsEl = $('contractBlocks');
  formatsEl.replaceChildren();
  if (!data.formats.length) {
    const none = document.createElement('div');
    none.className = 'summary-empty';
    none.textContent = 'Оплаченных форматов за период нет';
    formatsEl.append(none);
  } else {
    for (const f of data.formats) {
      const row = document.createElement('div');
      row.className = 'summary-row';
      const label = document.createElement('span');
      label.className = 'summary-row-label';
      label.textContent = f.label;
      const value = document.createElement('span');
      value.className = 'summary-row-value';
      value.textContent = formatAmount(f.amount);
      row.append(label, value);
      formatsEl.append(row);
    }
  }

}

function renderMoneySection(scrollToData) {
  const chartEl = $('moneyChart');
  const detail = $('moneyDetail');
  detail.replaceChildren();
  detail.classList.remove('has-value');

  const data = computeMoneyRange(payments, contractsPeriod.from, contractsPeriod.to);
  if (!data.hasData) {
    clearChart(chartEl);
    let msg = 'За выбранный период записей нет';
    if (!payments.length) msg = 'Пока нет данных для диаграмм';
    chartEl.append(emptyEl(msg));
    return;
  }

  detail.textContent = HINT_MONEY;
  renderMoneyChart(chartEl, {
    months: data.months,
    scrollToData,
    ariaLabel: 'Деньги: оплаченные и неоплаченные записи по месяцам',
    onSelect: (_i, m) => {
      detail.replaceChildren();
      const paid = document.createElement('span');
      paid.textContent = `${monthTitle(m.key)} · оплачено: ${formatAmount(m.paid)}`;
      detail.append(paid);
      if (m.unpaid > 0) {
        const unpaid = document.createElement('span');
        unpaid.className = 'detail-unpaid';
        unpaid.textContent = ` · не оплачено: ${formatAmount(m.unpaid)}`;
        detail.append(unpaid);
      }
      detail.classList.add('has-value');
    },
  });
}

function renderTrainingChartSection(scrollToData) {
  const chartEl = $('trainingChart');
  const detail = $('trainingDetail');
  detail.replaceChildren();
  detail.classList.remove('has-value');

  const data = computeTrainingsByDates(trainings, payments, contractsPeriod.from, contractsPeriod.to);
  if (!data.hasData) {
    clearChart(chartEl);
    let msg = 'За выбранный период отмеченных тренировок нет';
    if (!trainings.length) msg = 'Пока нет отмеченных тренировок';
    chartEl.append(emptyEl(msg));
    return;
  }

  detail.textContent = HINT_TRAININGS;
  renderTrainingsChart(chartEl, {
    dates: data.dates,
    scrollToData,
    ariaLabel: 'Тренировки: количество отмеченных тренировок по датам',
    onSelect: (_i, d) => {
      detail.textContent = `${formatDateShort(d.date)} · ${d.count} ${blockWord(d.count)} · ${d.names.join(', ')}`;
      detail.classList.add('has-value');
    },
  });
}

function contractPaymentRow(info, open) {
  const p = info.payment;

  const item = document.createElement('div');
  item.className = `contract-payment${open ? ' is-open' : ''}`;
  item.dataset.id = p.id;

  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'contract-payment-head';
  head.dataset.action = 'toggle-contract';
  head.dataset.id = p.id;
  head.setAttribute('aria-expanded', String(open));

  const line = document.createElement('span');
  line.className = `contract-payment-line${p.paid ? '' : ' is-unpaid'}`;
  line.textContent = `${p.paid ? 'оплачено' : 'не оплачено'} ${formatDateShort(p.date)} — ${formatLabel(p)}`;

  const chevron = document.createElementNS(SVG_NS, 'svg');
  chevron.setAttribute('class', 'contract-chevron');
  chevron.setAttribute('viewBox', '0 0 24 24');
  chevron.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M6 9l6 6 6-6');
  chevron.append(path);

  head.append(line, chevron);
  item.append(head);

  if (open) {
    const body = document.createElement('div');
    body.className = 'contract-payment-body';
    if (info.marks.length) {
      const ol = document.createElement('ol');
      ol.className = 'contract-dates';
      for (const m of info.marks) {
        const li = document.createElement('li');
        li.textContent = formatDateShort(m.date);
        ol.append(li);
      }
      body.append(ol);
    } else {
      const none = document.createElement('div');
      none.className = 'contract-empty';
      none.textContent = isTrainingFormat(p)
        ? 'тренировок пока нет'
        : 'ведение — без отметок тренировок';
      body.append(none);
    }
    item.append(body);
  }
  return item;
}

function renderContractsList() {
  const list = $('contractsList');
  list.replaceChildren();
  if (!payments.length) {
    list.append(emptyEl('Пока нет контрактов. Добавьте оплату в разделе ОПЛАТЫ.'));
    return;
  }
  // Итоги за выбранный период по именам — показываем их в шапке каждого контракта.
  const periodData = computeContractSummary(payments, contractsPeriod.from, contractsPeriod.to);
  const periodByKey = new Map(periodData.names.map((n) => [nameKey(n.name), n]));
  const frag = document.createDocumentFragment();
  for (const group of contractGroups(payments, trainings)) {
    const section = document.createElement('section');
    section.className = 'contract-group';
    section.dataset.key = group.key;

    const header = document.createElement('div');
    header.className = 'contract-person';

    const name = document.createElement('h3');
    name.className = 'contract-person-name';
    name.textContent = group.name;
    name.title = group.name;

    const stat = periodByKey.get(group.key) || { paid: 0, unpaid: 0, paidCents: 0, unpaidCents: 0 };
    const sums = document.createElement('span');
    sums.className = 'contract-person-sums';

    const paid = document.createElement('span');
    paid.className = 'contract-person-paid';
    paid.textContent = formatAmount(stat.paid);
    sums.append(paid);

    if (stat.unpaidCents > 0) {
      const unpaid = document.createElement('span');
      unpaid.className = 'contract-person-unpaid';
      unpaid.textContent = `не оплачено: ${formatAmount(stat.unpaid)}`;
      sums.append(unpaid);
    }

    header.append(name, sums);
    section.append(header);

    const box = document.createElement('div');
    box.className = 'contract-payments';
    for (const info of group.items) box.append(contractPaymentRow(info, expandedContracts.has(info.payment.id)));
    section.append(box);
    frag.append(section);
  }
  list.append(frag);
}

$('contractsList').addEventListener('click', (event) => {
  const head = event.target.closest('[data-action="toggle-contract"]');
  if (!head) return;
  const id = head.dataset.id;
  if (expandedContracts.has(id)) expandedContracts.delete(id);
  else expandedContracts.add(id);
  renderContractsList();
  const row = $('contractsList').querySelector(`.contract-payment[data-id="${id}"] .contract-payment-head`);
  if (row) row.focus({ preventScroll: true });
});

$('contractFrom').addEventListener('change', () => {
  const v = $('contractFrom').value;
  if (!isValidMonthKey(v)) {
    $('contractFrom').value = contractsPeriod.from;
    return;
  }
  contractsPeriod.from = v;
  contractsPeriod.custom = true;
  if (contractsPeriod.to < contractsPeriod.from) {
    contractsPeriod.to = contractsPeriod.from;
    $('contractTo').value = contractsPeriod.to;
  }
  renderContracts({ scrollToData: true });
});

$('contractTo').addEventListener('change', () => {
  const v = $('contractTo').value;
  if (!isValidMonthKey(v)) {
    $('contractTo').value = contractsPeriod.to;
    return;
  }
  contractsPeriod.to = v;
  contractsPeriod.custom = true;
  if (contractsPeriod.from > contractsPeriod.to) {
    contractsPeriod.from = contractsPeriod.to;
    $('contractFrom').value = contractsPeriod.from;
  }
  renderContracts({ scrollToData: true });
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  if (currentPage !== 'contracts') return;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => renderContracts({ scrollToData: false }), 150);
});

/* --------------------------- Первое обучение --------------------------- */

const OB_TEXT = {
  payName: 'Запишите имя клиента.',
  payAmount: 'Запишите сумму.',
  payFormat: 'Выберите формат.',
  payDate: 'Проверьте дату.',
  payConfirm: 'Подтвердите оплату.',
  payStatus: 'Статус платежа: Платёж проведён. Ожидается платёж.',
  payEdit: 'Здесь можно редактировать платёж. В дальнейшем нажимайте на имя, чтобы изменить или удалить его.',
  payMore: 'Запишите всех клиентов и перейдите на страницу ТРЕНИРОВКИ.',
  trainVedenie: 'Для формата персональных тренировок здесь можно будет отмечать проведённые тренировки.',
  trainMark: 'Отметьте тренировку.',
  trainDate: 'Проверьте дату.',
  trainFinish: 'Отметьте все проведённые тренировки и перейдите в КОНТРАКТЫ.',
  contractsPeriod: 'Выберите диапазон дат.',
  contractsView: 'Просмотрите данные за выбранный период.',
  scheduleIntro:
    'Здесь ваше личное расписание: нажмите на свободный слот, чтобы добавить событие. Листайте свайпом, переключайте день, неделю и месяц, а часы сетки настройте в шестерёнке.',
  settingsTab: 'Откройте НАСТРОЙКИ.',
  settingsHint:
    'Здесь оформление и размер текста, часы календаря, звуки, резервная копия, инструкция, установка на телефон и выход на этом устройстве.',
};

const PAY_FIELD_STEPS = ['pay_name', 'pay_amount', 'pay_format', 'pay_date', 'pay_confirm'];

function saveOnboardingProgress() {
  saveOnboarding(onboardingState);
}

/** Сервер сообщил, что обучение по этому коду уже пройдено на другом устройстве. */
function applyServerOnboardingDone() {
  if (onboardingState.done && !onboardingState.step) return false;
  onboardingState = createCompletedOnboardingState();
  saveOnboarding(onboardingState);
  if (license && !license.onboardingDone) {
    license = { ...license, onboardingDone: true };
    saveLicense(license);
  }
  syncOnboardingChrome();
  if (onboardingActive && !locked) {
    releaseOnboardingDate();
    cleanupOnboardingEdit();
    if (onboardingOverlay) {
      onboardingOverlay.clearHolds();
      onboardingOverlay.hide();
    }
    updateOnboardingOverlay();
  }
  return true;
}

function releaseOnboardingDate() {
  if (!onboardingDateHold) return;
  if (onboardingOverlay) {
    onboardingOverlay.removeHold(onboardingDateHold);
    onboardingOverlay.removeHold('date:any');
  }
  onboardingDateHold = null;
}

function holdOnboardingDate(stepName) {
  if (!onboardingOverlay || !onboardingOverlay.isActive()) return;
  if (onboardingState.step !== stepName) return;
  if (onboardingDateHold) return;
  onboardingDateHold = `date:${stepName}`;
  onboardingOverlay.addHold(onboardingDateHold);
}

function applyOnboardingState(next, { save = true } = {}) {
  const prevStep = onboardingState.step;
  const wasDone = onboardingState.done;
  onboardingState = normalizeOnboardingState(next);
  if (onboardingState.step !== prevStep) releaseOnboardingDate();
  if (save) saveOnboardingProgress();
  syncOnboardingChrome();
  // Обучение завершено — отправляем флаг на сервер, чтобы другие устройства с этим кодом его не повторяли.
  if (!wasDone && onboardingState.done) markLocalChanged();
}

function setOnboardingStateAndUpdate(next) {
  applyOnboardingState(next);
  updateOnboardingOverlay();
}

function syncOnboardingChrome() {
  if (!onboardingOverlay) return;
  for (const a of document.querySelectorAll('.nav-item')) {
    const page = a.dataset.nav;
    const unlocked = isPageAllowed(onboardingState, page);
    a.classList.toggle('is-locked', !unlocked);
    if (unlocked) {
      a.removeAttribute('aria-disabled');
      a.removeAttribute('tabindex');
    } else {
      a.setAttribute('aria-disabled', 'true');
      a.setAttribute('tabindex', '-1');
    }
  }
  const gear = $('settingsToggle');
  if (gear) {
    const unlocked = isGearUnlocked(onboardingState);
    gear.disabled = !unlocked;
    gear.classList.toggle('is-locked', !unlocked);
    gear.setAttribute('aria-disabled', String(!unlocked));
  }
  syncAdminChrome();
}

function scheduleOnboardingRefresh() {
  if (!onboardingOverlay || !onboardingActive) return;
  if (onboardingRefreshRaf) return;
  onboardingRefreshRaf = requestAnimationFrame(() => {
    onboardingRefreshRaf = 0;
    if (onboardingOverlay && onboardingActive && !locked) onboardingOverlay.refresh();
  });
}

function topTrainingScaleTarget() {
  const cards = document.querySelectorAll('#trainingsList .train-card');
  for (const card of cards) {
    if (!card.classList.contains('is-completed')) {
      const scale = card.querySelector('.scale');
      if (scale) return scale;
    }
  }
  const first = cards[0];
  return first ? first.querySelector('.scale') : null;
}

function topTrainingCardTarget() {
  const cards = document.querySelectorAll('#trainingsList .train-card');
  for (const card of cards) {
    if (!card.classList.contains('is-completed')) return card;
  }
  return cards[0] || null;
}

/** Последняя карточка клиента с отмеченными тренировками (или последняя карточка). */
function lastFilledTrainingCardTarget() {
  const cards = [...document.querySelectorAll('#trainingsList .train-card')];
  for (let i = cards.length - 1; i >= 0; i -= 1) {
    if (cards[i].querySelector('.cell.is-filled')) return cards[i];
  }
  return cards[cards.length - 1] || null;
}

function markDateTarget() {
  if (onboardingPaymentId) {
    const card = document.querySelector(
      `#trainingsList .train-card[data-id="${onboardingPaymentId}"]`,
    );
    if (card) {
      const field = card.querySelector('.train-markbox .date-field-mark');
      if (field) return field;
    }
  }
  return document.querySelector('#trainingsList .train-markbox .date-field-mark');
}

function paymentCoinTarget() {
  if (onboardingPaymentId) {
    const coin = document.querySelector(
      `#paymentsList .pay-row[data-id="${onboardingPaymentId}"] [data-action="toggle-paid"]`,
    );
    if (coin) return coin;
  }
  return document.querySelector('#paymentsList .pay-row [data-action="toggle-paid"]');
}

function navTarget(page) {
  return () => document.querySelector(`.nav-item[data-nav="${page}"]`);
}

function buildOnboardingConfig(step) {
  const addHole = () => document.querySelector('.payments-top .add-grid');
  const addAnchor = () => document.querySelector('.payments-top');
  switch (step) {
    case 'pay_name':
      return {
        key: step,
        resolveTarget: () => $('addName'),
        resolveHole: addHole,
        passThrough: true,
        placement: 'below',
        resolveCardAnchor: addAnchor,
        card: { text: OB_TEXT.payName },
      };
    case 'pay_amount':
      return {
        key: step,
        resolveTarget: () => $('addAmount'),
        resolveHole: addHole,
        passThrough: true,
        placement: 'below',
        resolveCardAnchor: addAnchor,
        card: { text: OB_TEXT.payAmount },
      };
    case 'pay_format':
      return {
        key: step,
        resolveTarget: () => document.querySelector('.add-format'),
        resolveHole: addHole,
        passThrough: true,
        placement: 'below',
        resolveCardAnchor: addAnchor,
        card: { text: OB_TEXT.payFormat },
      };
    case 'pay_date':
      return {
        key: step,
        resolveTarget: () => document.querySelector('.add-date'),
        resolveHole: addHole,
        passThrough: true,
        placement: 'below',
        resolveCardAnchor: addAnchor,
        card: { text: OB_TEXT.payDate },
        timerMs: infoDurationMs(OB_TEXT.payDate),
        onTimeout: () => {
          if (onboardingState.step !== 'pay_date') return;
          setOnboardingStateAndUpdate(withOnboardingStep(onboardingState, 'pay_confirm'));
        },
      };
    case 'pay_confirm':
      return {
        key: step,
        resolveTarget: () => document.querySelector('.add-btn'),
        resolveHole: addHole,
        passThrough: true,
        placement: 'below',
        resolveCardAnchor: addAnchor,
        card: { text: OB_TEXT.payConfirm },
      };
    case 'pay_status':
      return {
        key: step,
        resolveTarget: paymentCoinTarget,
        passThrough: false,
        placement: 'auto',
        card: { legend: 'payment-status', title: 'Статус платежа:' },
        timerMs: infoDurationMs(OB_TEXT.payStatus),
        onTimeout: () => {
          if (onboardingState.step !== 'pay_status') return;
          applyOnboardingState(completePayStatus(onboardingState));
          updateOnboardingOverlay();
        },
      };
    case 'pay_more':
      return {
        key: step,
        mode: 'free',
        pulse: true,
        resolveTarget: navTarget('trainings'),
        placement: 'nav',
        card: { text: OB_TEXT.payMore },
      };
    case 'train_mark':
      return {
        key: step,
        resolveTarget: topTrainingScaleTarget,
        resolveCardAnchor: topTrainingCardTarget,
        passThrough: true,
        placement: 'below',
        card: { text: OB_TEXT.trainMark },
      };
    case 'train_date':
      return {
        key: step,
        resolveTarget: markDateTarget,
        passThrough: true,
        placement: 'below',
        card: { text: OB_TEXT.trainDate },
        timerMs: infoDurationMs(OB_TEXT.trainDate),
        onTimeout: () => {
          if (onboardingState.step !== 'train_date') return;
          setOnboardingStateAndUpdate(completeTrainDate(onboardingState));
        },
      };
    case 'train_finish':
      return {
        key: step,
        mode: 'free',
        pulse: true,
        resolveTarget: navTarget('contracts'),
        placement: 'below-anchor',
        resolveCardAnchor: lastFilledTrainingCardTarget,
        card: { text: OB_TEXT.trainFinish },
        timerMs: TRAIN_FINISH_MS,
        onTimeout: () => {
          if (onboardingState.step !== 'train_finish') return;
          applyOnboardingState(completeTrainFinish(onboardingState));
          updateOnboardingOverlay();
        },
      };
    case 'train_vedenie':
      return {
        key: step,
        mode: 'free',
        pulse: true,
        resolveTarget: navTarget('contracts'),
        placement: 'center',
        card: { text: OB_TEXT.trainVedenie },
      };
    case 'contracts_period':
      return {
        key: step,
        resolveTarget: () => document.querySelector('.period-months'),
        passThrough: false,
        placement: 'below',
        card: { text: OB_TEXT.contractsPeriod },
        timerMs: infoDurationMs(OB_TEXT.contractsPeriod),
        onTimeout: () => {
          if (onboardingState.step !== 'contracts_period') return;
          setOnboardingStateAndUpdate(withOnboardingStep(onboardingState, 'contracts_view'));
        },
      };
    case 'contracts_view':
      return {
        key: step,
        resolveTarget: () => $('contractSummary'),
        passThrough: false,
        placement: 'auto',
        card: { text: OB_TEXT.contractsView },
        timerMs: infoDurationMs(OB_TEXT.contractsView),
        onTimeout: () => {
          if (onboardingState.step !== 'contracts_view') return;
          applyOnboardingState(completeContractsView(onboardingState));
          updateOnboardingOverlay();
          scheduleOnboardingRefresh();
        },
      };
    case 'schedule_intro':
      return {
        key: step,
        resolveTarget: () => document.querySelector('.schedule-top'),
        passThrough: false,
        placement: 'below',
        card: { text: OB_TEXT.scheduleIntro },
        timerMs: infoDurationMs(OB_TEXT.scheduleIntro),
        onTimeout: () => {
          if (onboardingState.step !== 'schedule_intro') return;
          applyOnboardingState(completeScheduleIntro(onboardingState));
          updateOnboardingOverlay();
        },
      };
    case 'settings_tab':
      return {
        key: step,
        mode: 'free',
        pulse: true,
        resolveTarget: () => $('settingsToggle'),
        placement: 'top',
        card: { text: OB_TEXT.settingsTab },
      };
    case 'settings_hint':
      return {
        key: step,
        resolveTarget: () => $('settingsToggle'),
        passThrough: false,
        placement: 'below',
        card: { text: OB_TEXT.settingsHint },
        timerMs: SETTINGS_HINT_MS,
        onTimeout: () => {
          if (onboardingState.step !== 'settings_hint') return;
          applyOnboardingState(completeSettingsHint(onboardingState));
          onboardingOverlay.hide();
          if (!settingsDialog.open) openSettings({ revealInstall: true });
        },
      };
    default:
      return null;
  }
}

function cleanupOnboardingEdit() {
  if (!onboardingEdit) return;
  if (onboardingEdit.timer) clearTimeout(onboardingEdit.timer);
  if (onboardingEdit.hint && onboardingEdit.hint.parentNode) onboardingEdit.hint.remove();
  const dlg = $('editDialog');
  if (dlg) dlg.classList.remove('ob-dialog-highlight');
  onboardingEdit = null;
}

function cancelOnboardingEditAutoclose() {
  if (!onboardingEdit || onboardingEdit.changed) return;
  onboardingEdit.changed = true;
  if (onboardingEdit.timer) {
    clearTimeout(onboardingEdit.timer);
    onboardingEdit.timer = null;
  }
}

function startOnboardingEdit(p) {
  onboardingPaymentId = p.id;
  openEdit(p);
  const form = $('editForm');
  const old = form.querySelector('.ob-dialog-hint');
  if (old) old.remove();
  const hint = document.createElement('div');
  hint.className = 'ob-dialog-hint';
  hint.setAttribute('role', 'status');
  const text = document.createElement('p');
  text.className = 'ob-card-text';
  text.textContent = OB_TEXT.payEdit;
  hint.append(text);
  form.insertBefore(hint, form.firstChild);
  const dlg = $('editDialog');
  dlg.classList.add('ob-dialog-highlight');
  onboardingEdit = { paymentId: p.id, changed: false, timer: null, hint };
  onboardingEdit.timer = setTimeout(() => {
    if (!onboardingEdit || onboardingEdit.changed) return;
    closeEdit();
  }, EDIT_AUTOCLOSE_MS);
}

function ensureOnboardingEdit() {
  if (onboardingEdit) return;
  const dlg = $('editDialog');
  if (dlg && dlg.open) return;
  let p = onboardingPaymentId ? findPayment(onboardingPaymentId) : null;
  if (!p) p = sortPaymentsNewest(payments)[0] || null;
  if (!p) {
    if (onboardingState.step === 'pay_edit') {
      applyOnboardingState(completePayEdit(onboardingState));
      updateOnboardingOverlay();
    }
    return;
  }
  startOnboardingEdit(p);
}

function normalizeOnboardingOnRestore() {
  let step = onboardingState.step;
  if (!step) return;
  const hasTrainingPayments = payments.some((p) => isTrainingFormat(p));
  if (PAY_FIELD_STEPS.includes(step) || step === 'pay_status' || step === 'pay_edit') {
    const nameOk = Boolean($('addName') && $('addName').value.trim());
    const amountOk = parseAmount($('addAmount') ? $('addAmount').value : '') !== null;
    const formatOk = Boolean(normalizeFormat($('addFormat') ? $('addFormat').value : ''));
    if (['pay_amount', 'pay_format', 'pay_date', 'pay_confirm'].includes(step) && !nameOk) step = 'pay_name';
    else if (['pay_format', 'pay_date', 'pay_confirm'].includes(step) && !amountOk) step = 'pay_amount';
    else if (['pay_date', 'pay_confirm'].includes(step) && !formatOk) step = 'pay_format';
    if ((step === 'pay_status' || step === 'pay_edit') && !payments.length) step = 'pay_more';
    if ((step === 'pay_status' || step === 'pay_edit') && payments.length && !onboardingPaymentId) {
      onboardingPaymentId = sortPaymentsNewest(payments)[0].id;
    }
  } else if (step === 'train_mark' || step === 'train_date') {
    if (!hasTrainingPayments) {
      step = onboardingState.lessons.trainVedenieSeen ? null : 'train_vedenie';
    } else if (!onboardingPaymentId) {
      const top = sortPaymentsNewest(payments.filter((p) => isTrainingFormat(p)))[0];
      if (top) onboardingPaymentId = top.id;
    }
  }
  if (step !== onboardingState.step) applyOnboardingState(withOnboardingStep(onboardingState, step));
}

function updateOnboardingOverlay() {
  if (!onboardingOverlay) return;
  if (!onboardingActive || locked) {
    onboardingOverlay.hide();
    return;
  }
  const step = onboardingState.step;
  if (!step) {
    releaseOnboardingDate();
    onboardingOverlay.hide();
    return;
  }
  if (currentPage === 'instructions') {
    if (onboardingOverlay.isActive()) onboardingOverlay.addHold('instructions');
    return;
  }
  onboardingOverlay.removeHold('instructions');
  if (step === 'pay_edit') {
    onboardingOverlay.hide();
    ensureOnboardingEdit();
    return;
  }
  const needPage = stepPage(step);
  if (needPage && needPage !== currentPage && !isFreeStep(step)) {
    if (onboardingOverlay.isActive()) onboardingOverlay.addHold('route');
    return;
  }
  onboardingOverlay.removeHold('route');
  const cfg = buildOnboardingConfig(step);
  if (!cfg) {
    onboardingOverlay.hide();
    return;
  }
  onboardingOverlay.show(cfg);
}

function onboardingOnRoute(page) {
  if (!onboardingOverlay) return;
  if (page === 'instructions') {
    if (onboardingOverlay.isActive()) onboardingOverlay.addHold('instructions');
    return;
  }
  onboardingOverlay.removeHold('instructions');
  const hasTrainingPayments = payments.some((p) => isTrainingFormat(p));
  const next = enterOnboardingPage(onboardingState, page, { hasTrainingPayments });
  const changed =
    next.step !== onboardingState.step ||
    next.done !== onboardingState.done ||
    next.lessons.payDone !== onboardingState.lessons.payDone ||
    next.lessons.trainDone !== onboardingState.lessons.trainDone ||
    next.lessons.trainVedenieSeen !== onboardingState.lessons.trainVedenieSeen ||
    next.lessons.contractsDone !== onboardingState.lessons.contractsDone ||
    next.lessons.scheduleIntroSeen !== onboardingState.lessons.scheduleIntroSeen ||
    next.lessons.settingsHintSeen !== onboardingState.lessons.settingsHintSeen;
  if (changed) {
    applyOnboardingState(next);
  }
  if (onboardingActive) updateOnboardingOverlay();
}

function activateOnboardingAfterSplash() {
  const splash = $('splash');
  if (locked || (splash && !splash.hidden)) return;
  onboardingActive = true;
  normalizeOnboardingOnRestore();
  syncOnboardingChrome();
  updateOnboardingOverlay();
}

function deactivateOnboardingForLock() {
  onboardingActive = false;
  releaseOnboardingDate();
  cleanupOnboardingEdit();
  if (onboardingOverlay) {
    onboardingOverlay.clearHolds();
    onboardingOverlay.hide({ immediate: true });
  }
}

function advancePayFieldStep(expected, nextStep) {
  if (onboardingState.step !== expected) return;
  setOnboardingStateAndUpdate(withOnboardingStep(onboardingState, nextStep));
}

/* ------------------------------ Доступ ------------------------------ */

const ACCESS_URL = './access.json';

async function fetchAccessList() {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
  try {
    const res = await fetch(`${ACCESS_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    if (!res || !res.ok) return null;
    return parseAccessList(await res.text());
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function loadAccessList() {
  const remote = await fetchAccessList();
  if (remote) {
    accessCodes = remote.codes;
    saveAccessCache(remote);
    accessLoaded = true;
    return true;
  }
  const cached = parseAccessList(loadAccessCache());
  if (cached) {
    accessCodes = cached.codes;
    accessLoaded = true;
    return true;
  }
  accessCodes = [];
  accessLoaded = false;
  return false;
}

function ensureAccessList() {
  if (accessLoaded) return Promise.resolve(true);
  if (!accessLoadPromise) {
    accessLoadPromise = loadAccessList().then(
      (ok) => {
        accessLoadPromise = null;
        return ok;
      },
      () => {
        accessLoadPromise = null;
        return false;
      },
    );
  }
  return accessLoadPromise;
}

function showLockError(message) {
  const err = $('lockError');
  err.textContent = message;
  err.hidden = !message;
}

function currentGreetingName() {
  // Только имя (первое слово) — без фамилии, как в приветствии на сплэше и в карточке профиля настроек.
  if (license && license.name) return firstNameFromNote(license.name);
  return firstNameFromNote(findAccessName(deviceHash, accessCodes));
}

function setAppInert() {
  const value = locked || paywallActive;
  for (const el of document.querySelectorAll('.appbar, #main, .bottom-nav')) {
    if (value) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  }
}

function syncAdminChrome() {
  const admin = isAdminLicense(license) && onboardingState.done;
  document.body.classList.toggle('is-admin', admin);
  const nav = document.querySelector('.nav-item[data-nav="access"]');
  if (nav) nav.hidden = !admin;
  if (!admin && adminPage) adminPage.closeDialogs();
}

function updateAccountUi() {
  const card = $('settingsAccount');
  if (!card) return;
  const info = licenseAccountInfo(license);
  const name = currentGreetingName() || info.name || APP_NAME;
  const nameEl = $('settingsAccountName');
  const statusEl = $('settingsAccountStatus');
  const detailEl = $('settingsAccountDetail');
  const avatarEl = $('settingsAccountAvatar');
  if (nameEl) nameEl.textContent = name;
  if (avatarEl) avatarEl.textContent = Array.from(name)[0].toUpperCase();
  if (statusEl) statusEl.textContent = info.status;
  if (detailEl) {
    detailEl.textContent = info.detail;
    detailEl.hidden = !info.detail;
  }
  card.dataset.tone = info.tone;
  card.setAttribute(
    'aria-label',
    `Профиль: ${name}, ${info.status}${info.detail ? `, ${info.detail}` : ''}`,
  );
}

function updateSubscriptionUi() {
  updateAccountUi();
  const statusEl = $('subscriptionStatus');
  const hintEl = $('subscriptionHint');
  if (!statusEl) return;
  if (!license) {
    statusEl.textContent = legacyMode ? 'Доступ по коду' : 'Нет данных о подписке';
    if (hintEl) hintEl.textContent = '';
    return;
  }
  const nowMs = effectiveNow(license);
  statusEl.textContent = licenseStatusText(license, nowMs);
  if (hintEl) hintEl.textContent = licenseHintText(license, nowMs);
}

/* --------------------------- Подписка и банер --------------------------- */

function setPaywallNote(text) {
  const el = $('paywallNote');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
}

const PAYWALL_SANTA_HAT_SVG =
  '<svg class="paywall-santa-hat" viewBox="0 0 32 24" aria-hidden="true">' +
  '<path d="M5 18 C6.5 8 15 2.5 22.5 6 C26 7.6 27.5 10.5 25 12.5 C18 11.5 10.5 14.5 8.5 19.5 Z" fill="#e23a3a"/>' +
  '<path d="M3.5 18.2 C9.5 14.2 19 13 27 15.2 C29 15.8 29.5 18.6 27.4 20.2 C20 18.6 12 19.5 6.2 21.4 C4.2 21.2 3 19.8 3.5 18.2 Z" fill="#fff8f2"/>' +
  '<circle cx="25.2" cy="7.2" r="3.1" fill="#fff8f2"/>' +
  '</svg>';

/** Фоновые иллюстрации тарифов: вертикальный зимний триптих (небо → сугробы и верхушка ёлки → низ ёлки). */
function paywallArtSvg(planId) {
  if (planId === '3m') {
    return (
      '<svg class="paywall-art-svg" viewBox="0 0 340 230" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<g fill="#ffffff"><circle cx="24" cy="30" r="1.5" opacity=".85"/><circle cx="58" cy="66" r="1" opacity=".55"/><circle cx="106" cy="28" r="1.4" opacity=".8"/><circle cx="148" cy="58" r="1" opacity=".55"/><circle cx="190" cy="24" r="1.2" opacity=".65"/><circle cx="230" cy="52" r="1.5" opacity=".8"/><circle cx="36" cy="104" r="1" opacity=".5"/><circle cx="86" cy="118" r="1.3" opacity=".6"/><circle cx="160" cy="102" r="1" opacity=".5"/><circle cx="212" cy="112" r="1.3" opacity=".55"/><circle cx="316" cy="92" r="1.2" opacity=".65"/></g>' +
      '<g fill="none" stroke="#ffffff" stroke-linecap="round" opacity=".5">' +
      '<g transform="translate(304 38) scale(1.15)" stroke-width="1.2"><path d="M0 -8V8M-7 -4L7 4M-7 4L7 -4"/></g>' +
      '<g transform="translate(44 150) scale(.9)" stroke-width="1.2"><path d="M0 -8V8M-7 -4L7 4M-7 4L7 -4"/></g>' +
      '<g transform="translate(126 156) scale(.65)" stroke-width="1.3"><path d="M0 -8V8M-7 -4L7 4M-7 4L7 -4"/></g>' +
      '</g>' +
      '<circle cx="288" cy="46" r="17" fill="#ffe8a6"/><circle cx="297" cy="39" r="15" fill="#0c1a37"/>' +
      '<path d="M0 204 Q80 186 170 200 T340 194 L340 230 L0 230 Z" fill="#dbe8fb" opacity=".2"/>' +
      '</svg>'
    );
  }
  if (planId === '6m') {
    return (
      '<svg class="paywall-art-svg" viewBox="0 0 340 230" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<g fill="#ffffff"><circle cx="26" cy="28" r="1.5" opacity=".85"/><circle cx="70" cy="52" r="1" opacity=".55"/><circle cx="118" cy="24" r="1.3" opacity=".75"/><circle cx="166" cy="46" r="1" opacity=".5"/><circle cx="214" cy="26" r="1.2" opacity=".65"/><circle cx="52" cy="96" r="1" opacity=".5"/><circle cx="110" cy="112" r="1.2" opacity=".55"/><circle cx="180" cy="98" r="1" opacity=".45"/></g>' +
      '<g fill="none" stroke="#ffffff" stroke-linecap="round" opacity=".48">' +
      '<g transform="translate(318 48) scale(1.05)" stroke-width="1.2"><path d="M0 -8V8M-7 -4L7 4M-7 4L7 -4"/></g>' +
      '<g transform="translate(36 140) scale(.8)" stroke-width="1.2"><path d="M0 -8V8M-7 -4L7 4M-7 4L7 -4"/></g>' +
      '</g>' +
      '<g transform="translate(270 20)">' +
      '<polygon points="0,-4 4,8 17,9 7,17 10,30 0,22 -10,30 -7,17 -17,9 -4,8" fill="#ffd66b"/>' +
      '<path d="M0 24 L-34 88 L34 88 Z" fill="#175a3b"/>' +
      '<path d="M0 70 L-56 156 L56 156 Z" fill="#114830"/>' +
      '<path d="M0 132 L-72 226 L72 226 Z" fill="#0d3a27"/>' +
      '<path d="M0 24 L-19 58 Q-8 52 0 58 Q10 52 19 58 Z" fill="#ffffff" opacity=".85"/>' +
      '<path d="M0 70 L-31 116 Q-14 106 0 116 Q16 106 31 116 Z" fill="#ffffff" opacity=".68"/>' +
      '<path d="M0 132 L-40 186 Q-18 174 0 186 Q18 174 40 186 Z" fill="#ffffff" opacity=".52"/>' +
      '<path d="M-29 80 Q0 96 29 80" fill="none" stroke="#ffb347" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path d="M-48 148 Q0 172 48 148" fill="none" stroke="#ffb347" stroke-width="2.4" stroke-linecap="round"/>' +
      '<circle cx="-14" cy="68" r="5" fill="#ff8a2a"/><circle cx="13" cy="82" r="4.5" fill="#e23a3a"/><circle cx="-23" cy="120" r="5" fill="#e23a3a"/><circle cx="21" cy="130" r="5.5" fill="#ffd66b"/><circle cx="-36" cy="152" r="5" fill="#ff8a2a"/><circle cx="34" cy="166" r="5" fill="#dfe9f7"/><circle cx="5" cy="156" r="4" fill="#ffd66b"/>' +
      '</g>' +
      '<path d="M0 188 Q55 166 116 186 T232 178 T340 190 L340 230 L0 230 Z" fill="#dbe8fb" opacity=".94"/>' +
      '<path d="M0 206 Q80 188 164 204 T340 200 L340 230 L0 230 Z" fill="#f7fbff"/>' +
      '<path d="M0 220 Q100 208 200 220 T340 216 L340 230 L0 230 Z" fill="#ffffff"/>' +
      '</svg>'
    );
  }
  return (
    '<svg class="paywall-art-svg" viewBox="0 0 340 230" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<g fill="#ffffff"><circle cx="24" cy="26" r="1.5" opacity=".85"/><circle cx="68" cy="54" r="1" opacity=".55"/><circle cx="118" cy="26" r="1.3" opacity=".75"/><circle cx="166" cy="48" r="1" opacity=".5"/><circle cx="46" cy="98" r="1" opacity=".5"/><circle cx="104" cy="112" r="1.2" opacity=".55"/><circle cx="176" cy="96" r="1" opacity=".45"/><circle cx="226" cy="112" r="1.1" opacity=".5"/></g>' +
    '<g fill="none" stroke="#ffffff" stroke-linecap="round" opacity=".45">' +
    '<g transform="translate(36 154) scale(.8)" stroke-width="1.2"><path d="M0 -8V8M-7 -4L7 4M-7 4L7 -4"/></g>' +
    '</g>' +
    '<g transform="translate(270 -6)">' +
    '<path d="M0 -22 L-86 100 L86 100 Z" fill="#114830"/>' +
    '<path d="M0 74 L-116 182 L116 182 Z" fill="#0d3a27"/>' +
    '<rect x="-13" y="172" width="26" height="40" rx="4" fill="#6b3d1d"/>' +
    '<path d="M0 -22 L-48 40 Q-22 30 0 40 Q22 30 48 40 Z" fill="#ffffff" opacity=".42"/>' +
    '<path d="M0 74 L-58 130 Q-26 118 0 130 Q26 118 58 130 Z" fill="#ffffff" opacity=".46"/>' +
    '<path d="M-70 94 Q0 126 70 94" fill="none" stroke="#ffb347" stroke-width="2.6" stroke-linecap="round"/>' +
    '<path d="M-96 172 Q0 210 96 172" fill="none" stroke="#ffb347" stroke-width="2.6" stroke-linecap="round" opacity=".9"/>' +
    '<circle cx="-48" cy="78" r="5.5" fill="#ff8a2a"/><circle cx="-14" cy="104" r="5" fill="#e23a3a"/><circle cx="42" cy="92" r="5.5" fill="#ffd66b"/><circle cx="-72" cy="144" r="5.5" fill="#e23a3a"/><circle cx="62" cy="152" r="5" fill="#dfe9f7"/><circle cx="0" cy="158" r="5.5" fill="#ff8a2a"/>' +
    '</g>' +
    '<path d="M0 198 Q70 182 150 198 T340 190 L340 230 L0 230 Z" fill="#e9f2ff" opacity=".9"/>' +
    '<path d="M0 214 Q90 202 180 214 T340 208 L340 230 L0 230 Z" fill="#ffffff"/>' +
    '<g><rect x="166" y="186" width="30" height="24" rx="3" fill="#ff7a24"/><rect x="178" y="186" width="6" height="24" fill="#ffe3c2"/><rect x="166" y="194" width="30" height="6" fill="#ffe3c2"/></g>' +
    '<g><rect x="302" y="192" width="26" height="20" rx="3" fill="#d92b2b"/><rect x="312.5" y="192" width="5" height="20" fill="#fff"/><rect x="302" y="199" width="26" height="5" fill="#fff"/></g>' +
    '</svg>'
  );
}

function createPaywallPlanCard(plan) {
  const selected = plan.id === paywallPlan;
  const card = document.createElement('article');
  card.className = `paywall-plan is-${plan.id}${selected ? ' is-selected' : ''}`;
  card.dataset.plan = plan.id;

  const art = document.createElement('div');
  art.className = 'paywall-plan-art';
  art.setAttribute('aria-hidden', 'true');
  art.innerHTML = paywallArtSvg(plan.id);

  const content = document.createElement('div');
  content.className = 'paywall-plan-content';

  const head = document.createElement('div');
  head.className = 'paywall-plan-head';
  const title = document.createElement('span');
  title.className = 'paywall-plan-name';
  title.textContent = plan.label;
  head.append(title);
  if (plan.badge) {
    const badge = document.createElement('span');
    badge.className = `paywall-badge${plan.holiday ? ' is-holiday' : ''}`;
    const pct = document.createElement('span');
    pct.className = 'paywall-badge-pct';
    pct.textContent = plan.badge;
    badge.append(pct);
    if (plan.holiday) {
      const hat = document.createElement('span');
      hat.className = 'paywall-hat';
      hat.setAttribute('aria-hidden', 'true');
      hat.innerHTML = PAYWALL_SANTA_HAT_SVG;
      badge.append(hat);
    }
    head.append(badge);
  }
  content.append(head);
  if (plan.holidayNote) {
    const note = document.createElement('div');
    note.className = 'paywall-holiday-note';
    note.textContent = plan.holidayNote;
    content.append(note);
  }

  const priceRow = document.createElement('div');
  priceRow.className = 'paywall-price-row';
  const priceMain = document.createElement('div');
  priceMain.className = 'paywall-price-main';
  const perLabel = document.createElement('span');
  perLabel.className = 'paywall-per-label';
  perLabel.textContent = 'в месяц';
  const price = document.createElement('span');
  price.className = 'paywall-plan-price';
  price.textContent = formatRub(plan.perMonth);
  priceMain.append(perLabel, price);
  priceRow.append(priceMain);
  if (plan.saving > 0) {
    const savingPill = document.createElement('span');
    savingPill.className = 'paywall-saving-pill';
    savingPill.textContent = `Выгода ${formatRub(plan.saving)}`;
    priceRow.append(savingPill);
  }
  content.append(priceRow);

  const meter = document.createElement('div');
  meter.className = 'paywall-meter';
  meter.setAttribute('aria-hidden', 'true');
  const meterFill = document.createElement('span');
  meterFill.style.width = plan.id === '3m' ? '46%' : plan.id === '6m' ? '72%' : '100%';
  meter.append(meterFill);
  content.append(meter);

  const breakdown = document.createElement('div');
  breakdown.className = 'paywall-breakdown';
  const totalRow = document.createElement('div');
  totalRow.className = 'paywall-breakdown-row';
  const totalLabel = document.createElement('span');
  totalLabel.className = 'paywall-breakdown-label';
  totalLabel.textContent = 'Итого за период';
  const totalValue = document.createElement('span');
  totalValue.className = 'paywall-breakdown-value';
  if (plan.saving > 0) {
    const old = document.createElement('s');
    old.className = 'paywall-old-price';
    old.textContent = formatRub(plan.basePrice);
    totalValue.append(old);
  }
  const final = document.createElement('b');
  final.textContent = formatRub(plan.price);
  totalValue.append(final);
  totalRow.append(totalLabel, totalValue);

  const saveRow = document.createElement('div');
  saveRow.className = 'paywall-breakdown-row';
  const saveLabel = document.createElement('span');
  saveLabel.className = 'paywall-breakdown-label';
  saveLabel.textContent = 'Экономия';
  const saveValue = document.createElement('span');
  saveValue.className = plan.saving > 0 ? 'paywall-breakdown-value is-saving' : 'paywall-breakdown-value is-muted';
  saveValue.textContent = plan.saving > 0 ? formatRub(plan.saving) : 'Без скидки';
  saveRow.append(saveLabel, saveValue);
  breakdown.append(totalRow, saveRow);
  content.append(breakdown);

  const pickBtn = document.createElement('button');
  pickBtn.type = 'button';
  pickBtn.className = 'paywall-pick-btn';
  pickBtn.dataset.plan = plan.id;
  pickBtn.setAttribute('aria-pressed', String(selected));
  pickBtn.textContent = selected ? '✓ ВЫБРАННЫЙ ТАРИФ' : 'ВЫБРАТЬ ТАРИФ';
  pickBtn.addEventListener('click', () => {
    selectPaywallPlan(plan.id);
    openTelegramPlan(plan.id);
  });
  content.append(pickBtn);

  card.append(art, content);
  return card;
}

function renderPaywallPlans() {
  const wrap = $('paywallPlans');
  if (!wrap) return;
  wrap.textContent = '';
  for (const plan of PLANS) wrap.append(createPaywallPlanCard(plan));
}

function selectPaywallPlan(planId) {
  paywallPlan = planId;
  const wrap = $('paywallPlans');
  if (!wrap) return;
  for (const card of wrap.querySelectorAll('.paywall-plan')) {
    const selected = card.dataset.plan === planId;
    card.classList.toggle('is-selected', selected);
    const btn = card.querySelector('.paywall-pick-btn');
    if (btn) {
      btn.setAttribute('aria-pressed', String(selected));
      btn.textContent = selected ? '✓ ВЫБРАННЫЙ ТАРИФ' : 'ВЫБРАТЬ ТАРИФ';
    }
  }
}

function stopPaywallTimer() {
  if (paywallTimer) {
    clearInterval(paywallTimer);
    paywallTimer = null;
  }
}

function startPaywallTimer() {
  stopPaywallTimer();
  paywallTimer = setInterval(() => {
    if (!paywallActive || document.hidden || paywallBusy) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    checkPaywallNow({ auto: true });
  }, 30000);
}

function showPaywall() {
  if (paywallActive) return;
  paywallActive = true;
  closeEdit();
  if (settingsDialog.open) closeSettings();
  if (eventDialog && eventDialog.open) closeEventDialog();
  if (adminPage) adminPage.closeDialogs();
  if (onboardingOverlay && onboardingActive) onboardingOverlay.addHold('paywall');

  const eyebrow = $('paywallEyebrow');
  if (eyebrow) {
    const endedPaid = Boolean(license && license.plan && license.plan !== 'free' && license.subEnd);
    eyebrow.textContent = endedPaid ? 'Срок подписки истёк.' : 'Пробный период завершён.';
  }
  renderPaywallPlans();
  setPaywallNote('');
  const el = $('paywall');
  if (el) el.hidden = false;
  document.body.classList.add('paywall-open');
  setAppInert();
  startPaywallTimer();
}

function hidePaywall() {
  if (!paywallActive) return;
  paywallActive = false;
  stopPaywallTimer();
  paywallPlan = null;
  const el = $('paywall');
  if (el) el.hidden = true;
  document.body.classList.remove('paywall-open');
  if (onboardingOverlay && onboardingActive) onboardingOverlay.removeHold('paywall');
  setAppInert();
  if (!locked) {
    maybeActivateOnboarding();
    if (appReady) startSync();
  }
}

function openTelegramUrl(url) {
  try {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
  } catch {
    window.location.href = url;
  }
}

function openTelegramPlan(planId) {
  openTelegramUrl(telegramUrl(planId, { code: deviceCode || '' }));
  const plan = PLANS.find((p) => p.id === planId);
  setPaywallNote(`Открыли Telegram${plan ? ` — тариф «${plan.label}»` : ''}. После оплаты нажмите «Проверить доступ».`);
}

function openTelegramCheck() {
  openTelegramUrl(telegramCheckUrl({ planId: paywallPlan || '', code: deviceCode || '' }));
  setPaywallNote('Открыли Telegram. Напишите владельцу — после оплаты доступ откроется.');
}

async function fetchFreshLicense() {
  if (!syncEnabled() || !deviceCode) return { ok: false, error: 'disabled' };
  const code = deviceCode;
  if (licenseCheckPromise && licenseCheckPromise.code === code) return licenseCheckPromise.promise;
  const entry = { code, promise: null };
  entry.promise = (async () => {
    const res = await fetchLicense(code);
    if (res && res.ok) {
      const parsed = parseLicenseResponse(res);
      if (parsed) {
        const cached = normalizeLicense({ ...parsed, cachedAt: Date.now() });
        if (cached) return { ok: true, license: cached };
      }
      return { ok: false, error: 'bad_response' };
    }
    if (res && res.action === 'access' && res.ok === false) {
      return { ok: false, error: res.error || 'forbidden', authoritative: true };
    }
    if (res && (res.error === 'unsupported' || res.error === 'disabled')) {
      return { ok: false, error: res.error };
    }
    return { ok: false, error: 'request_failed' };
  })().finally(() => {
    if (licenseCheckPromise === entry) licenseCheckPromise = null;
  });
  licenseCheckPromise = entry;
  return entry.promise;
}

function storeLicense(next) {
  const normalized = normalizeLicense(next);
  if (!normalized) return null;
  license = normalized;
  saveLicense(license);
  if (normalized.onboardingDone) applyServerOnboardingDone();
  if (license.name) updateSplashGreeting(license.name);
  syncAdminChrome();
  updateSubscriptionUi();
  return license;
}

function clearLicense() {
  license = null;
  saveLicense(null);
  syncAdminChrome();
  updateSubscriptionUi();
}

/** Применяет состояние лицензии: активен — работает, истёк — банер, закрыт — замок. */
function applyLicenseState() {
  if (!license) {
    syncAdminChrome();
    updateSubscriptionUi();
    return 'unknown';
  }
  const nowMs = effectiveNow(license);
  const state = licenseState(license, nowMs);
  syncAdminChrome();
  updateSubscriptionUi();
  if (state === 'blocked') {
    hidePaywall();
    showLock('Доступ по этому коду закрыт. Введите новый код.');
    return state;
  }
  if (state === 'expired') {
    showPaywall();
    return state;
  }
  hidePaywall();
  return state;
}

async function refreshLicenseAndApply() {
  const codeAtStart = deviceCode;
  const epochAtStart = identityEpoch;
  if (!codeAtStart) return { ok: false, error: 'stale', state: 'stale' };
  const res = await fetchFreshLicense();
  // Пока шёл запрос, устройство могло выйти из кода или войти под другим —
  // ответ по прежнему коду не должен менять лицензию и данные нового кода.
  if (deviceCode !== codeAtStart || identityEpoch !== epochAtStart) {
    return { ok: false, error: 'stale', state: 'stale' };
  }
  if (res.ok && res.license) {
    legacyMode = false;
    storeLicense(res.license);
    const state = applyLicenseState();
    return { ...res, state };
  }
  if (res.error === 'forbidden') {
    clearLicense();
    hidePaywall();
    showLock('Код больше не действует. Введите новый код.');
    return { ok: false, error: 'forbidden', state: 'blocked' };
  }
  if (res.error === 'unsupported' || res.error === 'disabled') {
    legacyMode = true;
    if (license) {
      const state = applyLicenseState();
      return { ok: false, error: res.error, state, cached: true };
    }
    syncAdminChrome();
    updateSubscriptionUi();
    return { ok: false, error: res.error, state: 'legacy' };
  }
  if (license) {
    const state = applyLicenseState();
    return { ok: false, error: res.error || 'request_failed', state, cached: true };
  }
  syncAdminChrome();
  updateSubscriptionUi();
  return { ok: false, error: 'network', state: 'no-license' };
}

async function checkPaywallNow({ auto = false } = {}) {
  if (!paywallActive || paywallBusy) return;
  if (!syncEnabled()) {
    if (!auto) setPaywallNote('Сервер недоступен. Проверьте интернет и попробуйте ещё раз.');
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (!auto) setPaywallNote('Нет соединения. Проверим доступ, когда появится интернет.');
    return;
  }
  paywallBusy = true;
  const btn = $('paywallCheck');
  if (btn) {
    btn.disabled = true;
    if (!auto) btn.textContent = 'Проверяем…';
  }
  try {
    const res = await refreshLicenseAndApply();
    if (!paywallActive) return;
    if (res && res.ok) {
      if (res.state === 'expired') {
        // Доступ ещё не открыт: по нажатию кнопки снова перебрасываем в Telegram.
        if (!auto) openTelegramCheck();
      }
      return;
    }
    if (res && res.error === 'forbidden') return;
    if (!auto) setPaywallNote('Не удалось проверить доступ. Проверьте интернет и попробуйте ещё раз.');
  } finally {
    paywallBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Проверить доступ';
    }
  }
}

async function refreshLicenseInBackground() {
  if (!syncEnabled() || !deviceCode || locked) return;
  lastLicenseRefreshAt = Date.now();
  await refreshLicenseAndApply();
}

/** Обновление лицензии при возврате в приложение — не чаще раза в 5 минут. */
async function refreshLicenseOnFocus() {
  if (!syncEnabled() || !deviceCode || locked) return;
  if (Date.now() - lastLicenseRefreshAt < LICENSE_FOCUS_REFRESH_MS) return;
  await refreshLicenseInBackground();
}

function resetDeviceAccess() {
  archiveActiveLocalData();
  saveDeviceCodeHash(null);
  saveDeviceCode(null);
  deviceHash = null;
  deviceCode = null;
  identityEpoch += 1;
  licenseCheckPromise = null;
  lastLicenseRefreshAt = 0;
  stopSyncTimers();
  syncMeta = { id: null, pending: false, serverUpdatedAt: null };
  saveSyncMeta(syncMeta);
  clearLicense();
  legacyMode = false;
  onboardingPendingActivate = false;
  if (adminPage) adminPage.reset();
}

function showLock(message = '') {
  locked = true;
  deactivateOnboardingForLock();
  stopSyncTimers();
  closeEdit();
  if (eventDialog && eventDialog.open) closeEventDialog();
  if (settingsDialog.open) closeSettings();
  if (adminPage) adminPage.closeDialogs();
  hidePaywall();
  stopSplash();
  onboardingPendingActivate = false;
  showLockError(message);
  const input = $('lockCode');
  input.value = '';
  $('lock').hidden = false;
  document.body.classList.add('is-locked');
  setAppInert();
  setTimeout(() => {
    if (locked) input.focus();
  }, 60);
}

function hideLock() {
  locked = false;
  $('lock').hidden = true;
  document.body.classList.remove('is-locked');
  setAppInert();
}

function enterApp({ firstLogin = false } = {}) {
  hideLock();
  // Обучение продолжается с сохранённого шага: после завершения — последняя основная страница.
  const target = launchPage(onboardingState, { lastPage: loadLastPage() });
  if (pageFromHash() !== target || location.hash !== `#${target}`) {
    history.replaceState(null, '', `#${target}`);
    route();
  }
  runSplash({ name: currentGreetingName() });
  startSync();
}

function shakeLock() {
  const form = $('lockForm');
  form.classList.remove('shake');
  void form.offsetWidth;
  form.classList.add('shake');
  const input = $('lockCode');
  input.focus();
  input.select();
}

$('lockCode').addEventListener('input', () => {
  const input = $('lockCode');
  const formatted = formatCode(input.value);
  if (input.value !== formatted) input.value = formatted;
  showLockError('');
});

$('lockForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  // Отправка формы — пользовательский жест: разблокируем звуки для сплэша и приложения.
  unlockSoundsOnce();
  if (!locked || checkingCode) return;
  const input = $('lockCode');
  const value = input.value;
  const normalized = normalizeCode(value);
  if (!normalized) {
    showLockError('Введите код');
    shakeLock();
    return;
  }
  checkingCode = true;
  try {
    if (syncEnabled()) {
      const res = await fetchLicense(normalized);
      if (res && res.action === 'access') {
        if (res.ok) {
          const parsed = parseLicenseResponse(res);
          if (parsed && parsed.status === 'open' && licenseState(parsed, effectiveNow(parsed)) !== 'blocked') {
            const nextHash = hashCode(normalized);
            const sameSavedCode = Boolean(deviceHash && deviceHash === nextHash);
            deviceHash = nextHash;
            deviceCode = normalized;
            saveDeviceCodeHash(deviceHash);
            saveDeviceCode(deviceCode);
            legacyMode = false;
            storeLicense({ ...parsed, cachedAt: Date.now() });
            lastLicenseRefreshAt = Date.now();
            identityEpoch += 1;
            licenseCheckPromise = null;
            switchLocalDataForIdentity(parsed.id, { adoptActive: sameSavedCode });
            syncMeta = {
              id: parsed.id,
              pending: hasLocalSyncData(),
              serverUpdatedAt: syncMeta.id === parsed.id ? syncMeta.serverUpdatedAt : null,
            };
            saveSyncMeta(syncMeta);
            input.value = '';
            showLockError('');
            applyLicenseState();
            enterApp({ firstLogin: true });
            return;
          }
          showLockError('Доступ по этому коду закрыт');
          shakeLock();
          return;
        }
        if (res.error === 'forbidden') {
          showLockError('Неверный код');
          shakeLock();
          return;
        }
        showLockError('Не удалось проверить код. Попробуйте ещё раз.');
        shakeLock();
        return;
      }
      // Сервер старой версии или сеть — проверяем по локальному списку кодов, как раньше.
    }
    const ok = await ensureAccessList();
    if (!locked) return;
    if (!ok) {
      showLockError('Нет связи для проверки кода. Проверьте интернет и попробуйте снова.');
      shakeLock();
      return;
    }
    const res = verifyAccessCode(value, accessCodes);
    if (res.status === 'ok') {
      const nextHash = res.hash;
      const sameSavedCode = Boolean(deviceHash && deviceHash === nextHash);
      deviceHash = nextHash;
      deviceCode = normalizeCode(value);
      saveDeviceCodeHash(deviceHash);
      saveDeviceCode(deviceCode);
      legacyMode = true;
      identityEpoch += 1;
      licenseCheckPromise = null;
      if (license && license.id !== res.id) clearLicense();
      switchLocalDataForIdentity(res.id, { adoptActive: sameSavedCode });
      syncMeta = {
        id: res.id,
        pending: hasLocalSyncData(),
        serverUpdatedAt: syncMeta.id === res.id ? syncMeta.serverUpdatedAt : null,
      };
      saveSyncMeta(syncMeta);
      input.value = '';
      showLockError('');
      enterApp({ firstLogin: true });
      return;
    }
    if (res.status === 'empty') showLockError('Введите код');
    else if (res.status === 'blocked') showLockError('Доступ по этому коду закрыт');
    else showLockError('Неверный код');
    shakeLock();
  } finally {
    checkingCode = false;
  }
});

/**
 * Входит в приложение по уже сохранённой лицензии: переключает локальные данные кода,
 * скрывает замок, открывает целевую страницу и запускает синхронизацию.
 */
function enterWithStoredLicense() {
  if (license && license.id) {
    const switched = switchLocalDataForIdentity(license.id, { adoptActive: true });
    if (switched) {
      syncMeta = {
        id: license.id,
        pending: hasLocalSyncData(),
        serverUpdatedAt: syncMeta.id === license.id ? syncMeta.serverUpdatedAt : null,
      };
      saveSyncMeta(syncMeta);
    } else {
      prepareSyncIdentity(license.id);
    }
  }
  if (license && license.name) updateSplashGreeting(license.name);
  hideLock();
  const target = launchPage(onboardingState, { lastPage: loadLastPage() });
  if (pageFromHash() !== target || location.hash !== `#${target}`) {
    history.replaceState(null, '', `#${target}`);
  }
  route();
  startSync();
}

/**
 * Проверяет доступ устройства: сначала сервер (лицензия, тест, подписка),
 * затем при недоступности/старой версии сервера — локальный список access.json.
 */
async function checkStoredAccess() {
  if (!deviceHash) {
    showLock();
    ensureAccessList();
    return;
  }
  if (!deviceCode) {
    // В прежней версии хранился только хэш кода. Один раз просим ввести код,
    // чтобы сохранить его для синхронизации.
    showLock('Введите код доступа ещё раз — это нужно для сохранения данных.');
    ensureAccessList();
    return;
  }
  // Имя для приветствия: сразу из кэша лицензии/access.json, затем обновится.
  if (!accessCodes.length) {
    const cached = parseAccessList(loadAccessCache());
    if (cached) accessCodes = cached.codes;
  }
  runSplash({ name: currentGreetingName() });

  if (syncEnabled()) {
    // Сохранённая лицензия уже есть — не ждём ответ сервера (он может отвечать
    // несколько секунд или быть временно занят): сразу открываем приложение,
    // а доступ обновляем в фоне. Если доступ закрыт/истёк — банер или замок
    // показывает applyLicenseState().
    if (license && license.id && licenseState(license, effectiveNow(license)) !== 'blocked') {
      applyLicenseState();
      enterWithStoredLicense();
      refreshLicenseInBackground();
      return;
    }
    const res = await refreshLicenseAndApply();
    if (res && res.state === 'blocked') return;
    if (res && (res.ok || res.cached)) {
      if (license && license.id) {
        const switched = switchLocalDataForIdentity(license.id, { adoptActive: true });
        if (switched) {
          syncMeta = {
            id: license.id,
            pending: hasLocalSyncData(),
            serverUpdatedAt: syncMeta.id === license.id ? syncMeta.serverUpdatedAt : null,
          };
          saveSyncMeta(syncMeta);
        } else {
          prepareSyncIdentity(license.id);
        }
      }
      if (license && license.name) updateSplashGreeting(license.name);
      hideLock();
      const target = launchPage(onboardingState, { lastPage: loadLastPage() });
      if (pageFromHash() !== target || location.hash !== `#${target}`) {
        history.replaceState(null, '', `#${target}`);
      }
      route();
      startSync();
      return;
    }
    if (res && res.error === 'forbidden') return;
    legacyMode = true;
    syncAdminChrome();
    updateSubscriptionUi();
  }

  const ok = await ensureAccessList();
  if (!ok) {
    showLock('Не удалось проверить доступ. Подключитесь к интернету и откройте приложение снова.');
    return;
  }
  const status = findAccessStatus(deviceHash, accessCodes);
  if (status === ACCESS_OPEN) {
    const entry = accessCodes.find((c) => c.hash === deviceHash);
    if (entry) {
      if (license && license.id !== entry.id) clearLicense();
      const switched = switchLocalDataForIdentity(entry.id, { adoptActive: true });
      if (switched) {
        syncMeta = {
          id: entry.id,
          pending: hasLocalSyncData(),
          serverUpdatedAt: syncMeta.id === entry.id ? syncMeta.serverUpdatedAt : null,
        };
        saveSyncMeta(syncMeta);
      } else {
        prepareSyncIdentity(entry.id);
      }
    }
    updateSplashGreeting(findAccessName(deviceHash, accessCodes));
    hideLock();
    const target = launchPage(onboardingState, { lastPage: loadLastPage() });
    if (pageFromHash() !== target || location.hash !== `#${target}`) {
      history.replaceState(null, '', `#${target}`);
      route();
    }
    startSync();
    return;
  }
  showLock(
    status === 'block'
      ? 'Доступ по этому коду закрыт. Введите новый код.'
      : 'Код больше не действует. Введите новый код.',
  );
}

/* --------------------- Синхронизация --------------------- */

function currentSyncIdentity() {
  if (!deviceHash || !deviceCode) return null;
  if (license && Number.isInteger(license.id) && license.id > 0) {
    return { id: license.id, code: deviceCode };
  }
  const entry = accessCodes.find((c) => c.hash === deviceHash);
  if (!entry) return null;
  return { id: entry.id, code: deviceCode };
}

function prepareSyncIdentity(id) {
  if (!Number.isInteger(id) || syncMeta.id === id) return;
  syncMeta = { id, pending: hasLocalSyncData(), serverUpdatedAt: null };
  saveSyncMeta(syncMeta);
}

function markLocalChanged() {
  localSeq += 1;
  if (!syncEnabled() || locked) return;
  const ident = currentSyncIdentity();
  if (!ident) return;
  if (syncMeta.id !== ident.id) {
    syncMeta.id = ident.id;
    syncMeta.serverUpdatedAt = null;
  }
  syncMeta.pending = true;
  saveSyncMeta(syncMeta);
  scheduleSync(1000, false);
}

function stopSyncTimers() {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (syncRetryTimer) {
    clearTimeout(syncRetryTimer);
    syncRetryTimer = null;
  }
  if (syncPeriodTimer) {
    clearTimeout(syncPeriodTimer);
    syncPeriodTimer = null;
  }
  syncTimerPull = false;
  syncAgain = false;
  syncAgainPull = false;
  syncRetryDelayMs = 0;
}

function scheduleSync(delay = 600, pullFirst = false) {
  if (!syncEnabled() || locked || paywallActive || !currentSyncIdentity()) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimerPull = pullFirst;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    const pull = syncTimerPull;
    syncTimerPull = false;
    runSync(pull);
  }, delay);
}

function resetSyncRetry() {
  if (syncRetryTimer) {
    clearTimeout(syncRetryTimer);
    syncRetryTimer = null;
  }
  syncRetryDelayMs = 0;
}

function scheduleSyncRetry() {
  if (syncRetryTimer) clearTimeout(syncRetryTimer);
  if (!syncEnabled() || locked || paywallActive) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (!syncRetryDelayMs) syncRetryDelayMs = SYNC_RETRY_BASE_MS;
  else syncRetryDelayMs = Math.min(SYNC_RETRY_MAX_MS, syncRetryDelayMs * 2);
  const delay = syncRetryDelayMs + Math.floor(Math.random() * SYNC_RETRY_JITTER_MS);
  syncRetryTimer = setTimeout(() => {
    syncRetryTimer = null;
    if (!syncEnabled() || locked || paywallActive || !currentSyncIdentity()) return;
    if (syncMeta.pending) scheduleSync(0, false);
  }, delay);
}

function nextSyncPeriodDelay() {
  return SYNC_PERIOD_MS + Math.floor(Math.random() * SYNC_PERIOD_JITTER_MS);
}

function startSyncPeriod() {
  if (syncPeriodTimer || !syncEnabled()) return;
  const scheduleNext = () => {
    syncPeriodTimer = setTimeout(() => {
      syncPeriodTimer = null;
      if (
        !document.hidden &&
        appReady &&
        !locked &&
        !paywallActive &&
        syncEnabled() &&
        currentSyncIdentity() &&
        !(typeof navigator !== 'undefined' && navigator.onLine === false) &&
        !syncInFlight
      ) {
        if (syncMeta.pending) scheduleSync(0, false);
        else runSync(true);
      }
      scheduleNext();
    }, nextSyncPeriodDelay());
  };
  scheduleNext();
}

function startSync() {
  if (!syncEnabled() || locked || paywallActive || !currentSyncIdentity()) return;
  if (syncMeta.pending) scheduleSync(0, false);
  else runSync(true);
  startSyncPeriod();
}

/** Собирает локальное состояние из объединённого снимка; mergedEvents === null — старый сервер без событий. */
function buildSyncSplit(mergedPay, mergedTrain, mergedEvents) {
  const split = splitSyncSnapshot(mergedPay, mergedTrain, mergedEvents || []);
  if (mergedEvents === null) {
    // Сервер не поддерживает события — оставляем локальные как есть.
    split.events = events;
    split.deletedEvents = deletedEvents;
  }
  return split;
}

function applySyncState(split) {
  payments = split.payments;
  trainings = split.trainings;
  deletedPayments = split.deletedPayments;
  deletedTrainings = split.deletedTrainings;
  if (Array.isArray(split.events)) events = split.events;
  if (Array.isArray(split.deletedEvents)) deletedEvents = split.deletedEvents;
  pruneTombstones();
  if (selectedTrainingId && !trainings.some((t) => t.id === selectedTrainingId)) selectedTrainingId = null;
  if (eventEditId && !events.some((e) => e.id === eventEditId)) eventEditId = null;
  saveData(currentData());
  if (!appReady || locked) return;
  renderCurrentPage({ scrollToData: false });
}

async function doSync(ident, pullFirst) {
  const sameIdentity = () => {
    if (locked) return false;
    const cur = currentSyncIdentity();
    return !!cur && cur.id === ident.id && cur.code === ident.code;
  };

  if (pullFirst && !syncMeta.pending) {
    const seqAtStart = localSeq;
    const remote = await pullSnapshot(ident.id, ident.code);
    if (!sameIdentity()) return false;
    if (localSeq === seqAtStart && !syncMeta.pending) {
      if (remote.ok) {
        resetSyncRetry();
        if (remote.updatedAt) {
          const local = syncPayload();
          const mergedPay = mergeSyncRecords(local.payments, remote.payments);
          const mergedTrain = mergeSyncRecords(local.trainings, remote.trainings || []);
          // remote.events === null — старый сервер не знает о событиях: их не трогаем.
          const eventsSupported = Array.isArray(remote.events);
          const mergedEvents = eventsSupported ? mergeSyncRecords(local.events, remote.events) : null;
          if (remote.onboardingDone === true) applyServerOnboardingDone();
          const onboardingSupported = typeof remote.onboardingDone === 'boolean';
          const localHasExtra =
            !syncListCoveredBy(mergedPay, remote.payments) ||
            !syncListCoveredBy(mergedTrain, remote.trainings || []) ||
            (eventsSupported && !syncListCoveredBy(mergedEvents, remote.events)) ||
            (onboardingSupported && remote.onboardingDone !== true && onboardingState.done === true);
          applySyncState(buildSyncSplit(mergedPay, mergedTrain, mergedEvents));
          if (!localHasExtra) {
            syncMeta = { id: ident.id, pending: false, serverUpdatedAt: remote.updatedAt };
            saveSyncMeta(syncMeta);
            return true;
          }
          // На сервере нет части локальных записей или локальные новее — отправим объединённый снимок.
          syncMeta.id = ident.id;
          syncMeta.serverUpdatedAt = remote.updatedAt || syncMeta.serverUpdatedAt;
          syncMeta.pending = true;
          saveSyncMeta(syncMeta);
        } else if (hasLocalSyncData()) {
          // На сервере снимка ещё нет: отправляем локальные данные.
          syncMeta.id = ident.id;
          syncMeta.pending = true;
          saveSyncMeta(syncMeta);
        } else {
          syncMeta = { id: ident.id, pending: false, serverUpdatedAt: null };
          saveSyncMeta(syncMeta);
          return true;
        }
      } else {
        return false;
      }
    }
    // Локальные данные изменились, пока шёл GET: отправляем актуальный снимок.
  }

  if (!sameIdentity()) return false;
  const seq = localSeq;
  const payload = syncPayload();
  const res = await pushSnapshot(
    ident.id,
    ident.code,
    payload.payments,
    payload.trainings,
    payload.events,
    payload.onboardingDone,
  );
  if (!sameIdentity()) return false;
  if (res.ok) {
    resetSyncRetry();
    let pending = seq !== localSeq;
    if (!pending) {
      const localNow = syncPayload();
      const mergedPay = mergeSyncRecords(localNow.payments, res.payments);
      const mergedTrain = mergeSyncRecords(localNow.trainings, res.trainings);
      const eventsSupported = Array.isArray(res.events);
      const mergedEvents = eventsSupported ? mergeSyncRecords(localNow.events, res.events) : null;
      if (res.onboardingDone === true) applyServerOnboardingDone();
      const onboardingSupported = typeof res.onboardingDone === 'boolean';
      const extra =
        !syncListCoveredBy(mergedPay, res.payments) ||
        !syncListCoveredBy(mergedTrain, res.trainings) ||
        (eventsSupported && !syncListCoveredBy(mergedEvents, res.events)) ||
        (onboardingSupported && res.onboardingDone !== true && onboardingState.done === true);
      applySyncState(buildSyncSplit(mergedPay, mergedTrain, mergedEvents));
      pending = extra;
    }
    syncMeta.id = ident.id;
    syncMeta.serverUpdatedAt = res.updatedAt || syncMeta.serverUpdatedAt;
    syncMeta.pending = pending;
    saveSyncMeta(syncMeta);
    if (pending) scheduleSync(300, false);
    return true;
  }
  if (!syncMeta.pending) {
    syncMeta.id = ident.id;
    syncMeta.pending = true;
    saveSyncMeta(syncMeta);
  }
  scheduleSyncRetry();
  return false;
}

function runSync(pullFirst = false) {
  if (!syncEnabled() || locked || paywallActive || !currentSyncIdentity()) return Promise.resolve(false);
  if (syncInFlight) {
    syncAgain = true;
    if (pullFirst) syncAgainPull = true;
    return syncInFlight;
  }
  const ident = currentSyncIdentity();
  syncInFlight = doSync(ident, pullFirst)
    .then((ok) => ok)
    .catch(() => false)
    .finally(() => {
      syncInFlight = null;
      if (syncAgain) {
        const pull = syncAgainPull;
        syncAgain = false;
        syncAgainPull = false;
        scheduleSync(80, pull);
      }
    });
  return syncInFlight;
}

/* ------------------------------ Сплэш ------------------------------ */

const SPLASH_PHRASE_AT = 700;       // фраза появляется после приветствия
const SPLASH_BUTTON_AT = 1700;      // кнопка «ВОЙТИ» — через 1 секунду после фразы
const SPLASH_TEXT_OUT_MS = 260;     // надписи исчезают перед появлением логотипа
const SPLASH_FADE_MS = 450;         // плавное затухание после анимации
const SPLASH_AFTER_SPIN_MS = 120;   // короткая пауза после остановки монеты
const SPLASH_STATIC_LOGO_MS = 900;  // статичный логотип, если анимация недоступна

let splashTimers = [];
let splashRaf = 0;
let splashLayers = null;
let splashRunId = 0;

function clearSplashTimers() {
  for (const id of splashTimers) clearTimeout(id);
  splashTimers = [];
}

function resetSplashClasses(splash) {
  splash.classList.remove('is-hello', 'is-phrase', 'is-enter', 'is-leaving', 'is-logo', 'is-spin', 'is-hiding');
}

function preloadSplashLayers() {
  if (splashLayers) return;
  const bg = new Image();
  const coin = new Image();
  const layers = { bg, coin, ready: false };
  splashLayers = layers;
  let pending = 2;
  const done = () => {
    pending -= 1;
    if (pending === 0) layers.ready = true;
  };
  bg.onload = done;
  bg.onerror = done;
  coin.onload = done;
  coin.onerror = done;
  bg.src = 'icons/splash/bg.jpg';
  coin.src = 'icons/splash/coin.png';
}

function splashLayersReady() {
  return Boolean(
    splashLayers
      && splashLayers.ready
      && splashLayers.bg.naturalWidth > 0
      && splashLayers.coin.naturalWidth > 0,
  );
}

function stopSplashSpin(splash) {
  if (splashRaf) {
    cancelAnimationFrame(splashRaf);
    splashRaf = 0;
  }
  if (splash) splash.classList.remove('is-spin');
}

function splashGreetingText(name) {
  const value = typeof name === 'string' ? firstNameFromNote(name) : '';
  return value ? `Привет, ${value}!` : 'Привет!';
}

function splashReduceMotion() {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Плавно скрыть сплэш после логотипа — под ним уже готова страница приложения. */
function finishSplash(splash, runId) {
  if (splash.hidden || runId !== splashRunId || splash.classList.contains('is-hiding')) return;
  stopSplashSpin(splash);
  splash.classList.add('is-hiding');
  splashTimers.push(setTimeout(() => {
    if (runId !== splashRunId) return;
    resetSplashClasses(splash);
    splash.hidden = true;
    const button = $('splashEnter');
    if (button) button.disabled = true;
    splashTimers = [];
    onboardingPendingActivate = true;
    maybeActivateOnboarding();
  }, SPLASH_FADE_MS));
}

/** Запуск обучения после сплэша — только когда не показан банер оплаты. */
function maybeActivateOnboarding() {
  if (!onboardingPendingActivate || paywallActive || locked) return;
  onboardingPendingActivate = false;
  activateOnboardingAfterSplash();
}

/**
 * Запускает вращение монеты на канвасе сплэша: 4 оборота с замедлением.
 * Возвращает true, если анимация запущена; по окончании вызывает onDone.
 */
function startSplashSpin(splash, onDone, runId) {
  if (!splashLayersReady()) return false;
  const canvas = $('splashCanvas');
  if (!canvas || typeof canvas.getContext !== 'function') return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  stopSplashSpin(splash);
  const { bg, coin } = splashLayers;
  const draw = (elapsed) => drawCoinFrame(ctx, bg, coin, splashSpinAngle(elapsed));
  draw(0);
  splash.classList.add('is-spin');
  const started = performance.now();
  const step = (now) => {
    if (runId !== splashRunId || splash.hidden) return;
    const elapsed = now - started;
    if (elapsed >= SPLASH_SPIN_MS) {
      splashRaf = 0;
      splash.classList.remove('is-spin');
      if (typeof onDone === 'function') onDone();
      return;
    }
    draw(elapsed);
    splashRaf = requestAnimationFrame(step);
  };
  splashRaf = requestAnimationFrame(step);
  return true;
}

/** Нажатие «ВОЙТИ»: надписи исчезают, затем монета вращается со звуком и сплэш затухает. */
function startSplashLogo() {
  const splash = $('splash');
  if (!splash || splash.hidden) return;
  if (!splash.classList.contains('is-enter') || splash.classList.contains('is-leaving') || splash.classList.contains('is-logo')) return;
  // Клик — пользовательский жест: звук монеты запускаем сразу, чтобы браузер его не заблокировал.
  unlockSoundsOnce();
  playAdd();
  const runId = splashRunId;
  const button = $('splashEnter');
  if (button) button.disabled = true;
  splash.classList.add('is-leaving');
  splashTimers.push(setTimeout(() => {
    if (runId !== splashRunId || splash.hidden) return;
    splash.classList.add('is-logo');
    const afterLogo = () => {
      if (runId !== splashRunId || splash.hidden) return;
      splashTimers.push(setTimeout(() => finishSplash(splash, runId), SPLASH_AFTER_SPIN_MS));
    };
    let animated = false;
    if (!splashReduceMotion()) {
      try {
        animated = startSplashSpin(splash, afterLogo, runId);
      } catch {
        stopSplashSpin(splash);
        animated = false;
      }
    }
    if (!animated) {
      // Статичный логотип, если включён reduced motion или слои не успели загрузиться.
      splashTimers.push(setTimeout(afterLogo, SPLASH_STATIC_LOGO_MS));
    }
  }, SPLASH_TEXT_OUT_MS));
}

function stopSplash() {
  splashRunId += 1;
  clearSplashTimers();
  const splash = $('splash');
  if (!splash) return;
  stopSplashSpin(splash);
  resetSplashClasses(splash);
  splash.hidden = true;
  const button = $('splashEnter');
  if (button) button.disabled = true;
}

/** Обновить имя в приветствии, если access.json загрузился уже после старта сплэша. */
function updateSplashGreeting(name) {
  const splash = $('splash');
  if (!splash || splash.hidden) return;
  if (splash.classList.contains('is-logo') || splash.classList.contains('is-hiding')) return;
  const hello = $('splashHello');
  if (hello) hello.textContent = splashGreetingText(name);
}

/**
 * Сплэш: «Привет, Имя!» (центр на 1/4 высоты экрана) → фраза → через 1 с кнопка «ВОЙТИ» →
 * по нажатию надписи исчезают, монета делает 4 оборота с замедлением и звуком →
 * плавное затухание → страница приложения.
 */
function runSplash({ name = '' } = {}) {
  const splash = $('splash');
  if (!splash) return;
  splashRunId += 1;
  const runId = splashRunId;
  clearSplashTimers();
  stopSplashSpin(splash);
  resetSplashClasses(splash);
  preloadSplashLayers();
  const hello = $('splashHello');
  if (hello) hello.textContent = splashGreetingText(name);
  const button = $('splashEnter');
  if (button) button.disabled = true;
  splash.hidden = false;
  void splash.offsetWidth; // сброс стилей перед запуском переходов
  splash.classList.add('is-hello');
  splashTimers.push(setTimeout(() => {
    if (runId !== splashRunId) return;
    splash.classList.add('is-phrase');
  }, SPLASH_PHRASE_AT));
  splashTimers.push(setTimeout(() => {
    if (runId !== splashRunId) return;
    splash.classList.add('is-enter');
    if (button) button.disabled = false;
  }, SPLASH_BUTTON_AT));
}

/* ------------------------------ События ------------------------------ */

// Best-effort разблокировка звука по первому касанию/нажатию в сессии:
// после неё браузер разрешает звук монеты на сплэше и остальные звуки без задержки.
let soundsUnlocked = false;
function unlockSoundsOnce() {
  if (soundsUnlocked) return;
  soundsUnlocked = true;
  unlockSounds();
  window.removeEventListener('pointerdown', unlockSoundsOnce, true);
  window.removeEventListener('keydown', unlockSoundsOnce, true);
  window.removeEventListener('touchstart', unlockSoundsOnce, true);
}
window.addEventListener('pointerdown', unlockSoundsOnce, { capture: true, passive: true });
window.addEventListener('keydown', unlockSoundsOnce, true);
window.addEventListener('touchstart', unlockSoundsOnce, { capture: true, passive: true });

const splashEnterBtn = $('splashEnter');
if (splashEnterBtn) splashEnterBtn.addEventListener('click', startSplashLogo);

// Имя: первая буква каждого слова заглавная автоматически (в т.ч. после пробела).
function bindNameCapitalization(input) {
  if (!input) return;
  input.addEventListener('input', () => {
    const value = input.value;
    const next = capitalizeNameWords(value);
    if (next === value) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    input.value = next;
    if (document.activeElement === input && typeof start === 'number' && typeof end === 'number') {
      try {
        input.setSelectionRange(start, end);
      } catch {
        /* игнорируем */
      }
    }
  });
}
bindNameCapitalization($('addName'));
bindNameCapitalization($('editName'));

const addFormatSelect = $('addFormat');
if (addFormatSelect) addFormatSelect.addEventListener('change', () => syncFormatPlaceholder(addFormatSelect));

$('themeToggle').addEventListener('click', () => {
  applyTheme(theme === 'dark' ? 'light' : 'dark');
});

$('addForm').addEventListener('submit', (event) => {
  event.preventDefault();
  addPayment();
});

$('paymentsList').addEventListener('click', (event) => {
  const row = event.target.closest('.pay-row');
  if (!row) return;
  const id = row.dataset.id;
  if (event.target.closest('[data-action="toggle-paid"]')) {
    const p = findPayment(id);
    // Снятие галочки («не оплачено») — прежний синтезированный звон; повторное нажатие («оплачено») — звук монеты.
    if (p && p.paid) playCoin();
    else playAdd();
    togglePaid(id);
    return;
  }
  if (event.target.closest('[data-action="edit"]')) {
    const p = findPayment(id);
    if (p) openEdit(p);
  }
});

$('trainingsList').addEventListener('click', (event) => {
  const cell = event.target.closest('[data-action="cell"]');
  if (cell) {
    handleCellTap(cell.dataset.payment, Number(cell.dataset.idx));
    return;
  }
  const remove = event.target.closest('[data-action="unmark"]');
  if (remove) {
    playMarkRemove();
    handleUnmark(remove.dataset.payment);
    return;
  }
  const dateInput = event.target.closest('input[data-action="mark-date"]');
  if (dateInput) openDatePicker(dateInput);
});

$('trainingsList').addEventListener('change', (event) => {
  const input = event.target.closest('input[data-action="mark-date"]');
  if (!input) return;
  const mark = trainings.find((t) => t.id === input.dataset.mark) || null;
  if (!mark) {
    renderTrainings();
    return;
  }
  if (!isValidDateStr(input.value)) {
    renderTrainings();
    return;
  }
  mark.date = input.value;
  mark.updatedAt = nextUpdatedAt();
  persist();
  playDate();
  renderTrainings();
});

// Звук касания при переключении вкладок нижнего меню — внутри нажатия пользователя.
const bottomNav = document.querySelector('.bottom-nav');
if (bottomNav) {
  bottomNav.addEventListener('click', (event) => {
    const link = event.target.closest('.nav-item');
    if (!link || locked) return;
    // Закрытые во время обучения вкладки не издают звук и не уводят со страницы.
    if (link.classList.contains('is-locked')) {
      event.preventDefault();
      return;
    }
    const target = link.dataset.nav;
    if (target && target !== currentPage) playTap();
  });
}

// Обучение: переходы по мере заполнения формы оплаты (поля остаются доступны для естественного ввода).
(function bindOnboardingAddForm() {
  const name = $('addName');
  const amount = $('addAmount');
  const format = $('addFormat');
  const date = $('addDate');
  if (name) {
    name.addEventListener('input', () => {
      if (onboardingState.step === 'pay_name' && name.value.trim()) {
        advancePayFieldStep('pay_name', 'pay_amount');
      }
    });
  }
  if (amount) {
    amount.addEventListener('input', () => {
      if (onboardingState.step === 'pay_amount' && parseAmount(amount.value) !== null) {
        advancePayFieldStep('pay_amount', 'pay_format');
      }
    });
  }
  if (format) {
    format.addEventListener('change', () => {
      if (onboardingState.step === 'pay_format' && normalizeFormat(format.value)) {
        advancePayFieldStep('pay_format', 'pay_date');
      }
    });
  }
  if (date) {
    date.addEventListener('click', () => {
      if (onboardingState.step === 'pay_date') holdOnboardingDate('pay_date');
    });
    date.addEventListener('change', () => releaseOnboardingDate());
    date.addEventListener('blur', () => releaseOnboardingDate());
    date.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') releaseOnboardingDate();
    });
  }
})();

// Если календарь даты оплаты закрыт кликом мимо — снимаем удержание таймера.
document.addEventListener(
  'pointerdown',
  (event) => {
    if (!onboardingDateHold || !onboardingOverlay || !onboardingOverlay.isActive()) return;
    const field = document.querySelector('.add-date');
    if (field && !field.contains(event.target)) releaseOnboardingDate();
  },
  true,
);

window.addEventListener('hashchange', route);

window.addEventListener('online', async () => {
  if (!appReady || locked) return;
  if (syncEnabled() && deviceCode) await refreshLicenseInBackground();
  if (locked || paywallActive) return;
  if (syncEnabled()) startSyncPeriod();
  if (syncMeta.pending) scheduleSync(0, false);
  else runSync(true);
});

window.addEventListener('offline', () => {
  /* синхронизация возобновится при появлении сети */
});

document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !appReady || locked) return;
  updateSubscriptionUi();
  if (paywallActive) {
    checkPaywallNow({ auto: true });
    return;
  }
  if (syncEnabled() && deviceCode) await refreshLicenseOnFocus();
  if (locked || paywallActive) return;
  if (syncMeta.pending) scheduleSync(0, false);
  else runSync(true);
});

// Банер подписки: кнопки «Выбрать тариф» на карточках и «Проверить доступ».
$('paywallCheck').addEventListener('click', () => checkPaywallNow({ auto: false }));

/* ------------------------------- Старт ------------------------------- */

function init() {
  setSoundEnabled(soundEnabled);
  adminPage = createAdminPage({
    getCode: () => deviceCode,
    getNow: () => Date.now(),
    toast: (message, isError) => toast(message, isError),
  });
  onboardingOverlay = createOnboardingOverlay({
    body: document.body,
    onCardShow: () => {
      if (!onboardingActive || locked) return;
      playPick();
    },
  });
  if (license && license.onboardingDone) applyServerOnboardingDone();
  syncOnboardingChrome();
  if (!syncEnabled()) legacyMode = true;
  syncAdminChrome();
  updateSubscriptionUi();
  applyTheme(theme, false);
  applyFontSize(fontSize, false);
  updateSoundToggle();
  updateInstallUi();
  initDateFields();
  fillFormatSelect($('addFormat'), true);
  fillFormatSelect($('editFormat'), false);

  const now = new Date();
  const today = todayStr(now);
  setDateValue('addDate', today);

  route();
  appReady = true;
  checkStoredAccess();

  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().catch(() => {});
  }

  if ('serviceWorker' in navigator) {
    const swContainer = navigator.serviceWorker;
    const hadController = Boolean(swContainer.controller);
    let reloadingForUpdate = false;
    // Когда новая версия service worker берёт управление, один раз перезагружаем страницу,
    // чтобы приложение сразу работало на свежих файлах (без старого JS из памяти/кэша).
    swContainer.addEventListener('controllerchange', () => {
      if (!hadController || reloadingForUpdate) return;
      reloadingForUpdate = true;
      location.reload();
    });
    window.addEventListener('load', () => {
      swContainer.register('./sw.js').catch(() => {});
    });
  }
}

init();
