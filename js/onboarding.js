// Gym&Pay — первое обучение: чистая логика шагов/доступов и оверлей подсветки.

export const ONBOARDING_VERSION = 2;
export const CARD_REVEAL_MS = 280;
export const CARD_LEAVE_MS = 200;
export const EDIT_AUTOCLOSE_MS = 3000;
export const TRAIN_FINISH_MS = 5000;
export const SETTINGS_HINT_MS = 3000;
export const INSTALL_REVEAL_MS = 2000;
export const INFO_BASE_MS = 1600;
export const INFO_PER_CHAR_MS = 50;
export const INFO_MIN_MS = 2000;
export const INFO_MAX_MS = 4500;

export const MAIN_PAGES = ['trainings', 'payments', 'schedule', 'contracts'];
export const LESSON_KEYS = ['payDone', 'trainDone', 'trainVedenieSeen', 'contractsDone', 'scheduleIntroSeen', 'settingsHintSeen'];

const PAY_STEPS = ['pay_name', 'pay_amount', 'pay_format', 'pay_date', 'pay_confirm', 'pay_status', 'pay_edit', 'pay_more'];
const TRAIN_STEPS = ['train_mark', 'train_date', 'train_finish', 'train_vedenie'];
const CONTRACT_STEPS = ['contracts_period', 'contracts_view'];
const ALL_STEPS = [
  ...PAY_STEPS,
  ...TRAIN_STEPS,
  ...CONTRACT_STEPS,
  'schedule_intro',
  'settings_tab',
  'settings_hint',
];

/** Длительность информационной карточки: 1,6 с + 0,05 с × знак, от 2,0 до 4,5 с. */
export function infoDurationMs(text) {
  const length = Array.from(String(text == null ? '' : text)).length;
  return Math.round(Math.min(INFO_MAX_MS, Math.max(INFO_MIN_MS, INFO_BASE_MS + INFO_PER_CHAR_MS * length)));
}

function emptyLessons() {
  const lessons = {};
  for (const key of LESSON_KEYS) lessons[key] = false;
  return lessons;
}

/** Начальное состояние (ключ ещё не сохранён) — обучение с ОПЛАТ. */
export function createInitialOnboardingState() {
  return {
    v: ONBOARDING_VERSION,
    done: false,
    step: 'pay_name',
    lessons: emptyLessons(),
  };
}

/** Полностью пройденное обучение: все уроки засчитаны, подсказки больше не показываются. */
export function createCompletedOnboardingState() {
  const lessons = emptyLessons();
  for (const key of LESSON_KEYS) lessons[key] = true;
  return {
    v: ONBOARDING_VERSION,
    done: true,
    step: null,
    lessons,
  };
}

function normalizeDone(state) {
  const l = state.lessons;
  state.done = Boolean(
    l.payDone &&
      l.contractsDone &&
      l.scheduleIntroSeen &&
      l.settingsHintSeen &&
      (l.trainDone || l.trainVedenieSeen),
  );
  return state;
}

/** Нормализует сохранённое состояние; null/мусор → старт обучения с ОПЛАТ. */
export function normalizeOnboardingState(raw) {
  if (!raw || typeof raw !== 'object') return createInitialOnboardingState();
  // Завершённое обучение и состояния прежних версий приложения считаем пройденными:
  // обновление не должно снова показывать пользователю обучающие блоки.
  if (raw.done === true || (typeof raw.v === 'number' && raw.v !== ONBOARDING_VERSION)) {
    return createCompletedOnboardingState();
  }
  const state = {
    v: ONBOARDING_VERSION,
    done: false,
    step: ALL_STEPS.includes(raw.step) ? raw.step : null,
    lessons: emptyLessons(),
  };
  if (raw.lessons && typeof raw.lessons === 'object') {
    for (const key of LESSON_KEYS) state.lessons[key] = raw.lessons[key] === true;
  }
  // Без активного шага и без пройденных уроков — считаем, что обучение ещё не начиналось.
  if (state.step === null && !state.lessons.payDone && !state.done) {
    state.step = 'pay_name';
  }
  normalizeDone(state);
  // Незавершённое обучение без активного шага продолжается с ближайшего этапа
  // (например, после обновления старой версии или если шаг не сохранился).
  if (!state.done && state.step === null) {
    if (state.lessons.scheduleIntroSeen && !state.lessons.settingsHintSeen) state.step = 'settings_tab';
  }
  return normalizeDone(state);
}

export function cloneOnboardingState(state) {
  const src = normalizeOnboardingState(state);
  return {
    v: ONBOARDING_VERSION,
    done: src.done,
    step: src.step,
    lessons: { ...src.lessons },
  };
}

export function isOnboardingDone(state) {
  return Boolean(state && state.done && !state.step);
}

/** Страница, к которой привязан шаг (null — шаг поверх текущей/последней страницы). */
export function stepPage(step) {
  if (!step) return null;
  if (PAY_STEPS.includes(step)) return 'payments';
  if (TRAIN_STEPS.includes(step)) return 'trainings';
  if (CONTRACT_STEPS.includes(step)) return 'contracts';
  if (step === 'schedule_intro' || step === 'settings_tab') return 'schedule';
  return null;
}

export function isFreeStep(step) {
  return (
    step === 'pay_more' ||
    step === 'train_finish' ||
    step === 'train_vedenie' ||
    step === 'settings_tab'
  );
}

function contractsReachable(state) {
  return Boolean(
    state.lessons.contractsDone ||
      state.lessons.trainDone ||
      state.lessons.trainVedenieSeen ||
      state.step === 'train_finish' ||
      state.step === 'train_vedenie' ||
      CONTRACT_STEPS.includes(state.step),
  );
}

/** Доступна ли страница (вкладка, расписание, инструкция) в текущем состоянии обучения. */
export function isPageAllowed(state, page) {
  const s = normalizeOnboardingState(state);
  if (s.done) return true;
  if (page === 'payments') return true;
  if (page === 'trainings') return s.step === 'pay_more' || s.lessons.payDone;
  if (page === 'contracts') return contractsReachable(s);
  if (page === 'schedule') return s.lessons.contractsDone;
  if (page === 'instructions') return s.lessons.scheduleIntroSeen;
  return false;
}

export function isGearUnlocked(state) {
  const s = normalizeOnboardingState(state);
  return Boolean(s.done || s.lessons.scheduleIntroSeen);
}

export function needsScheduleIntro(state) {
  const s = normalizeOnboardingState(state);
  return s.lessons.contractsDone && !s.lessons.scheduleIntroSeen;
}

export function needsSettingsHint(state) {
  const s = normalizeOnboardingState(state);
  return isGearUnlocked(s) && !s.lessons.settingsHintSeen;
}

function normalizeLastPage(lastPage) {
  return MAIN_PAGES.includes(lastPage) ? lastPage : null;
}

/** Страница запуска/возврата: при незавершённом обучении — страница шага, после — последняя основная. */
export function launchPage(state, { lastPage = null } = {}) {
  const s = normalizeOnboardingState(state);
  const last = normalizeLastPage(lastPage);
  const byStep = stepPage(s.step);
  if (byStep) return byStep;
  if (s.done) return last || 'trainings';
  if (s.lessons.contractsDone) return last || 'trainings';
  if (s.lessons.payDone) return 'trainings';
  return 'payments';
}

/** Куда перенаправить с закрытой страницы во время незавершённого обучения. */
export function fallbackPage(state, { lastPage = null } = {}) {
  const s = normalizeOnboardingState(state);
  if (s.done) return normalizeLastPage(lastPage) || 'trainings';
  const byStep = stepPage(s.step);
  if (byStep) return byStep;
  if (s.lessons.contractsDone) return normalizeLastPage(lastPage) || 'trainings';
  if (s.lessons.payDone) return 'trainings';
  return 'payments';
}

export function withOnboardingStep(state, step) {
  const next = cloneOnboardingState(state);
  next.step = ALL_STEPS.includes(step) ? step : null;
  return normalizeDone(next);
}

function patchState(state, patch) {
  const next = cloneOnboardingState(state);
  if (patch.lessons) Object.assign(next.lessons, patch.lessons);
  if (Object.prototype.hasOwnProperty.call(patch, 'step')) next.step = patch.step;
  return normalizeDone(next);
}

/** Переходы по шагам оплаты/тренировок/контрактов (чистые). */
export function completePayStatus(state) {
  return withOnboardingStep(state, 'pay_edit');
}

export function completePayEdit(state) {
  return withOnboardingStep(state, 'pay_more');
}

export function completeTrainMark(state) {
  return withOnboardingStep(state, 'train_date');
}

export function completeTrainDate(state) {
  return withOnboardingStep(state, 'train_finish');
}

/** Окно «Отметьте все проведённые тренировки…» закрывается само; пользователь остаётся в ТРЕНИРОВКАХ. */
export function completeTrainFinish(state) {
  const next = cloneOnboardingState(state);
  next.lessons.trainDone = true;
  next.step = null;
  return normalizeDone(next);
}

export function completeContractsPeriod(state) {
  return withOnboardingStep(state, 'contracts_view');
}

export function completeContractsView(state) {
  const next = cloneOnboardingState(state);
  next.lessons.contractsDone = true;
  // После КОНТРАКТОВ пользователь остаётся там; РАСПИСАНИЕ просто становится активным.
  next.step = next.lessons.scheduleIntroSeen && !next.lessons.settingsHintSeen ? 'settings_tab' : null;
  return normalizeDone(next);
}

export function completeScheduleIntro(state) {
  const next = cloneOnboardingState(state);
  next.lessons.scheduleIntroSeen = true;
  next.step = next.lessons.settingsHintSeen ? null : 'settings_tab';
  return normalizeDone(next);
}

export function completeSettingsHint(state) {
  return patchState(state, { lessons: { settingsHintSeen: true }, step: null });
}

export function startSettingsHint(state) {
  if (!needsSettingsHint(state)) return normalizeOnboardingState(state);
  return withOnboardingStep(state, 'settings_hint');
}

/**
 * Событие входа/перехода на страницу: разблокирует нужные шаги и переводит ветки обучения.
 * ctx.hasTrainingPayments — есть ли оплаты тренировочных форматов.
 */
export function enterOnboardingPage(state, page, { hasTrainingPayments = false } = {}) {
  const next = cloneOnboardingState(state);

  if (page === 'trainings') {
    if (next.step === 'pay_more') {
      next.lessons.payDone = true;
      next.step = null;
    }
    if (next.lessons.payDone && !next.lessons.trainDone) {
      const active = next.step === 'train_mark' || next.step === 'train_date' || next.step === 'train_finish';
      if (hasTrainingPayments) {
        // Обычное обучение со шкалой (в т.ч. ветка «только ведение» после добавления тренировок).
        if (!active) next.step = 'train_mark';
      } else if (next.step === 'train_mark' || next.step === 'train_date' || next.step === 'train_finish') {
        // шкалы больше нет — если сообщение о ведении ещё не видели, покажем его
        next.step = next.lessons.trainVedenieSeen ? null : 'train_vedenie';
      } else if (next.step === null) {
        if (!next.lessons.trainVedenieSeen && !next.done) next.step = 'train_vedenie';
      }
    }
  } else if (page === 'contracts') {
    const afterContracts = () => {
      if (next.lessons.scheduleIntroSeen && !next.lessons.settingsHintSeen) return 'settings_tab';
      return null;
    };
    if (next.step === 'train_finish') {
      next.lessons.trainDone = true;
      next.step = next.lessons.contractsDone ? afterContracts() : 'contracts_period';
    } else if (next.step === 'train_vedenie') {
      next.lessons.trainVedenieSeen = true;
      next.step = next.lessons.contractsDone ? afterContracts() : 'contracts_period';
    } else if (
      !next.lessons.contractsDone &&
      next.step === null &&
      (next.lessons.trainDone || next.lessons.trainVedenieSeen)
    ) {
      // Окно тренировок уже закрылось само — обучение контрактам начинается при входе в КОНТРАКТЫ.
      next.step = 'contracts_period';
    }
  } else if (page === 'schedule') {
    if (next.lessons.contractsDone && !next.lessons.scheduleIntroSeen && next.step === null) {
      next.step = 'schedule_intro';
    }
  }
  return normalizeDone(next);
}

export function isTrainingStep(step) {
  return TRAIN_STEPS.includes(step);
}

export function isPaymentsStep(step) {
  return PAY_STEPS.includes(step);
}

export function isContractsStep(step) {
  return CONTRACT_STEPS.includes(step);
}

/* ------------------------------ Оверлей ------------------------------ */

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Создаёт оверлей обучения: 4 затемняющих/размывающих панели вокруг «окна»,
 * рамка-подсветка с оранжевым свечением и карточка с разворотом через clip-path.
 * UI-часть не знает о данных приложения: получает резолверы элементов и колбэки.
 */
export function createOnboardingOverlay({ body = document.body, onCardShow = null } = {}) {
  const root = document.createElement('div');
  root.className = 'ob-root';
  root.hidden = true;

  const panels = {};
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const panel = document.createElement('div');
    panel.className = `ob-panel ob-panel-${side}`;
    panel.setAttribute('aria-hidden', 'true');
    root.append(panel);
    panels[side] = panel;
  }

  const shield = document.createElement('div');
  shield.className = 'ob-shield';
  shield.setAttribute('aria-hidden', 'true');
  root.append(shield);

  const spot = document.createElement('div');
  spot.className = 'ob-spot';
  spot.setAttribute('aria-hidden', 'true');
  root.append(spot);

  const card = document.createElement('div');
  card.className = 'ob-card';
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  root.append(card);

  body.append(root);

  let config = null;
  let pulsedEl = null;
  let targetEl = null;
  let hideTimer = null;
  let refreshRaf = 0;
  let refreshRetries = 0;
  let soundPlayed = false;

  const holds = new Set();
  const timer = {
    total: 0,
    remaining: 0,
    startedAt: 0,
    handle: null,
    revealed: false,
    fired: false,
    running: false,
  };
  let revealTimer = null;

  function resolve(resolver) {
    try {
      if (typeof resolver === 'function') return resolver() || null;
      if (typeof resolver === 'string') return document.querySelector(resolver);
      if (resolver && resolver.isConnected) return resolver;
    } catch {
      /* игнорируем */
    }
    return null;
  }

  function isHeld() {
    return holds.size > 0 || (typeof document !== 'undefined' && document.hidden);
  }

  function clearTimerHandle() {
    if (timer.handle) {
      clearTimeout(timer.handle);
      timer.handle = null;
    }
    timer.running = false;
  }

  function clearReveal() {
    if (revealTimer) {
      clearTimeout(revealTimer);
      revealTimer = null;
    }
  }

  function clearHideTimer() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

  function pauseTimer() {
    if (timer.running) {
      const elapsed = performance.now() - timer.startedAt;
      timer.remaining = Math.max(0, timer.remaining - elapsed);
      clearTimerHandle();
    }
  }

  function fireTimer() {
    timer.handle = null;
    timer.running = false;
    timer.fired = true;
    timer.remaining = 0;
    const cb = config && config.onTimeout;
    if (typeof cb === 'function') cb();
  }

  function startTimer() {
    if (!config || !config.timerMs || timer.fired || !timer.revealed) return;
    if (timer.running || isHeld()) return;
    if (timer.remaining <= 0) {
      fireTimer();
      return;
    }
    timer.startedAt = performance.now();
    timer.running = true;
    timer.handle = setTimeout(fireTimer, timer.remaining);
  }

  function resumeTimer() {
    if (!config || timer.fired) return;
    if (timer.remaining > 0 && !timer.running && !isHeld() && timer.revealed) startTimer();
  }

  function playSoundOnce() {
    if (soundPlayed || isHeld() || !config) return;
    soundPlayed = true;
    if (typeof onCardShow === 'function') {
      try {
        onCardShow();
      } catch {
        /* звук не должен ломать обучение */
      }
    }
  }

  function setPulse(el) {
    if (pulsedEl === el) return;
    if (pulsedEl) pulsedEl.classList.remove('ob-pulse');
    pulsedEl = el;
    if (pulsedEl && config && config.pulse) pulsedEl.classList.add('ob-pulse');
  }

  function updateHeld() {
    if (!config) return;
    const held = isHeld();
    root.classList.toggle('is-held', held);
    if (held) {
      pauseTimer();
    } else {
      refresh();
      resumeTimer();
      if (timer.revealed || !config.timerMs) playSoundOnce();
    }
  }

  function buildCardContent(content = {}) {
    const frag = document.createDocumentFragment();
    if (content.legend === 'payment-status') {
      const title = document.createElement('div');
      title.className = 'ob-card-title';
      title.textContent = content.title || 'Статус платежа:';
      frag.append(title);
      const list = document.createElement('div');
      list.className = 'ob-legend';
      const paid = document.createElement('div');
      paid.className = 'ob-legend-row';
      const paidCoin = document.createElement('span');
      paidCoin.className = 'ob-legend-coin is-paid';
      paidCoin.setAttribute('aria-hidden', 'true');
      paidCoin.textContent = '✓';
      const paidText = document.createElement('span');
      paidText.textContent = content.paidText || 'Платёж проведён';
      paid.append(paidCoin, paidText);
      const wait = document.createElement('div');
      wait.className = 'ob-legend-row';
      const waitCoin = document.createElement('span');
      waitCoin.className = 'ob-legend-coin is-waiting';
      waitCoin.setAttribute('aria-hidden', 'true');
      const waitText = document.createElement('span');
      waitText.textContent = content.waitText || 'Ожидается платёж';
      wait.append(waitCoin, waitText);
      list.append(paid, wait);
      frag.append(list);
    } else {
      const p = document.createElement('p');
      p.className = 'ob-card-text';
      p.textContent = content.text || '';
      frag.append(p);
    }
    return frag;
  }

  function setBox(el, left, top, width, height) {
    el.style.left = `${Math.max(0, Math.round(left))}px`;
    el.style.top = `${Math.max(0, Math.round(top))}px`;
    el.style.width = `${Math.max(0, Math.round(width))}px`;
    el.style.height = `${Math.max(0, Math.round(height))}px`;
  }

  function positionCard(el, targetRect) {
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;
    const cardW = Math.min(340, vw - 16);
    card.style.width = `${cardW}px`;
    const cardH = card.offsetHeight || 64;
    const placement = config.placement || 'auto';
    let top;
    let left;
    const nav = document.querySelector('.bottom-nav');
    const navTop = nav ? nav.getBoundingClientRect().top : vh;

    if (placement === 'nav') {
      top = navTop - cardH - 10;
      const cx = el ? el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2 : vw / 2;
      left = cx - cardW / 2;
    } else if (placement === 'center') {
      top = (vh - cardH) / 2;
      left = vw / 2 - cardW / 2;
    } else if (placement === 'below' || placement === 'below-anchor') {
      const anchor = resolve(config.resolveCardAnchor) || el;
      const ar = anchor ? anchor.getBoundingClientRect() : targetRect;
      top = ar.bottom + 10;
      left = (anchor ? ar.left : 8);
      if (placement === 'below') left = ar.left + ar.width / 2 - cardW / 2;
    } else if (placement === 'top') {
      const bar = document.querySelector('.appbar');
      const barBottom = bar ? bar.getBoundingClientRect().bottom : 0;
      top = barBottom + 10;
      left = vw / 2 - cardW / 2;
    } else {
      const below = targetRect.bottom + 12;
      const above = targetRect.top - cardH - 12;
      if (below + cardH <= vh - 10) {
        top = below;
      } else if (above >= 10) {
        top = above;
      } else {
        top = clamp((vh - cardH) / 2, 10, Math.max(10, vh - cardH - 10));
      }
      left = targetRect.left + targetRect.width / 2 - cardW / 2;
    }

    left = clamp(left, 8, Math.max(8, vw - cardW - 8));
    top = clamp(top, 8, Math.max(8, vh - cardH - 8));
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
  }

  function hidePanelsGeometry() {
    for (const side of ['top', 'right', 'bottom', 'left']) setBox(panels[side], 0, 0, 0, 0);
  }

  function updateGeometry() {
    if (!config) return;
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;
    const free = config.mode === 'free';
    const el = resolve(config.resolveTarget);
    if (el && el !== targetEl) {
      targetEl = el;
    }
    if (!el) {
      refreshRetries += 1;
      if (refreshRetries <= 30) {
        if (!refreshRaf) {
          refreshRaf = requestAnimationFrame(() => {
            refreshRaf = 0;
            updateGeometry();
          });
        }
      }
      return;
    }
    refreshRetries = 0;
    const rect = el.getBoundingClientRect();
    const spotRect = {
      left: clamp(rect.left - 4, 0, vw),
      top: clamp(rect.top - 4, 0, vh),
      right: clamp(rect.right + 4, 0, vw),
      bottom: clamp(rect.bottom + 4, 0, vh),
    };
    const holeEl = config.resolveHole ? resolve(config.resolveHole) : null;
    const hr = holeEl ? holeEl.getBoundingClientRect() : rect;
    const hole = {
      left: clamp(hr.left, 0, vw),
      top: clamp(hr.top, 0, vh),
      right: clamp(hr.right, 0, vw),
      bottom: clamp(hr.bottom, 0, vh),
    };

    if (free) {
      setBox(spot, 0, 0, 0, 0);
      setBox(shield, 0, 0, 0, 0);
      hidePanelsGeometry();
      setPulse(el);
    } else {
      setPulse(config.pulse ? el : null);
      setBox(spot, spotRect.left, spotRect.top, spotRect.right - spotRect.left, spotRect.bottom - spotRect.top);
      const holeW = hole.right - hole.left;
      const holeH = hole.bottom - hole.top;
      setBox(panels.top, 0, 0, vw, hole.top);
      setBox(panels.bottom, 0, hole.bottom, vw, vh - hole.bottom);
      setBox(panels.left, 0, hole.top, hole.left, holeH);
      setBox(panels.right, hole.right, hole.top, vw - hole.right, holeH);
      if (config.passThrough) {
        setBox(shield, 0, 0, 0, 0);
      } else {
        setBox(shield, hole.left, hole.top, holeW, holeH);
      }
    }
    positionCard(el, rect);
  }

  function handleScrollOrResize() {
    if (!config) return;
    updateGeometry();
  }

  window.addEventListener('resize', handleScrollOrResize);
  window.addEventListener('scroll', handleScrollOrResize, true);
  document.addEventListener('visibilitychange', updateHeld);

  function refresh() {
    if (!config) return;
    refreshRetries = 0;
    updateGeometry();
  }

  function show(next) {
    if (!next) return;
    const isSame = config && config.key === next.key && !root.hidden;
    if (isSame) {
      // Тот же шаг: обновляем только положение (например, после перерисовки списка).
      if (next.resolveTarget) config.resolveTarget = next.resolveTarget;
      if (next.resolveHole) config.resolveHole = next.resolveHole;
      if (next.resolveCardAnchor) config.resolveCardAnchor = next.resolveCardAnchor;
      refresh();
      return;
    }

    clearHideTimer();
    clearReveal();
    clearTimerHandle();
    if (pulsedEl) {
      pulsedEl.classList.remove('ob-pulse');
    }
    targetEl = null;
    refreshRetries = 0;

    config = { ...next };
    soundPlayed = false;

    root.hidden = false;
    root.classList.remove('is-free', 'is-held');
    root.classList.toggle('is-free', config.mode === 'free');
    root.classList.add('is-on');
    card.classList.remove('is-closing');

    // Содержимое карточки.
    card.replaceChildren(buildCardContent(config.card || {}));
    card.classList.remove('is-open');
    void card.offsetWidth; // сброс, чтобы разворот начался заново

    // Прокрутка к цели, если её не видно.
    const el = resolve(config.resolveTarget);
    if (el && config.mode !== 'free') {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 640;
      if (r.top < 8 || r.bottom > vh - 8) {
        try {
          el.scrollIntoView({ block: 'center', behavior: 'auto' });
        } catch {
          /* игнорируем */
        }
      }
    }

    updateGeometry();
    requestAnimationFrame(() => {
      if (config && config.key === next.key) card.classList.add('is-open');
    });

    // Таймер стартует после полного появления карточки.
    timer.total = Number(config.timerMs) > 0 ? Number(config.timerMs) : 0;
    timer.remaining = timer.total;
    timer.starting = false;
    timer.revealed = !timer.total;
    timer.fired = false;
    timer.running = false;
    timer.startedAt = 0;

    root.classList.toggle('is-held', isHeld());
    if (timer.total) {
      revealTimer = setTimeout(() => {
        revealTimer = null;
        if (!config || config.key !== next.key) return;
        timer.revealed = true;
        startTimer();
        playSoundOnce();
      }, CARD_REVEAL_MS);
    } else {
      playSoundOnce();
    }
  }

  function hide({ immediate = false } = {}) {
    if (!config && root.hidden) return;
    clearHideTimer();
    clearReveal();
    clearTimerHandle();
    if (pulsedEl) {
      pulsedEl.classList.remove('ob-pulse');
      pulsedEl = null;
    }
    targetEl = null;
    config = null;
    root.classList.remove('is-on', 'is-free', 'is-held');
    card.classList.remove('is-open');
    card.classList.add('is-closing');
    const finish = () => {
      if (config) return;
      root.hidden = true;
      card.classList.remove('is-closing');
      card.replaceChildren();
    };
    if (immediate) finish();
    else hideTimer = setTimeout(finish, CARD_LEAVE_MS + 40);
  }

  function addHold(name) {
    if (!name) return;
    if (holds.has(name)) return;
    holds.add(name);
    updateHeld();
  }

  function removeHold(name) {
    if (!holds.has(name)) return;
    holds.delete(name);
    updateHeld();
  }

  /** Временно скрывает подсветку и останавливает таймер (например, открыт календарь). */
  function holdFromEvent(name) {
    if (!config) return;
    const key = config.key;
    addHold(`event:${name}:${key}`);
  }

  function clearHolds() {
    holds.clear();
    updateHeld();
  }

  return {
    show,
    hide,
    refresh,
    addHold,
    removeHold,
    clearHolds,
    isActive: () => Boolean(config),
    currentKey: () => (config ? config.key : null),
    root,
    _updateHeld: updateHeld,
  };
}
