import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ONBOARDING_VERSION,
  EDIT_AUTOCLOSE_MS,
  TRAIN_FINISH_MS,
  SETTINGS_HINT_MS,
  INSTALL_REVEAL_MS,
  CARD_REVEAL_MS,
  CARD_LEAVE_MS,
  infoDurationMs,
  createInitialOnboardingState,
  normalizeOnboardingState,
  isOnboardingDone,
  isPageAllowed,
  isGearUnlocked,
  needsScheduleIntro,
  needsSettingsHint,
  launchPage,
  fallbackPage,
  stepPage,
  isFreeStep,
  withOnboardingStep,
  completePayStatus,
  completePayEdit,
  completeTrainMark,
  completeTrainDate,
  completeTrainFinish,
  completeContractsPeriod,
  completeContractsView,
  completeScheduleIntro,
  completeSettingsHint,
  startSettingsHint,
  enterOnboardingPage,
  isTrainingStep,
  isPaymentsStep,
  isContractsStep,
} from '../js/onboarding.js';

/** Пройти оплату до шага pay_more. */
function stateAtPayMore() {
  let s = createInitialOnboardingState();
  s = withOnboardingStep(s, 'pay_status');
  s = completePayStatus(s);
  s = completePayEdit(s);
  return s;
}

/** Пройти обучение полностью (обычная ветка с тренировками). */
function stateDone(hasTrainingPayments = true) {
  let s = stateAtPayMore();
  s = enterOnboardingPage(s, 'trainings', { hasTrainingPayments });
  if (hasTrainingPayments) {
    s = completeTrainMark(s);
    s = completeTrainDate(s);
  }
  s = enterOnboardingPage(s, 'contracts');
  s = completeContractsPeriod(s);
  s = completeContractsView(s);
  s = enterOnboardingPage(s, 'schedule');
  s = completeScheduleIntro(s);
  s = startSettingsHint(s);
  s = completeSettingsHint(s);
  return s;
}

test('тайминги: информационное окно 1,6 с + 0,05 с × знак, от 2,0 до 4,5 с', () => {
  assert.equal(infoDurationMs(''), 2000);
  assert.equal(infoDurationMs('а'), 2000);
  assert.equal(infoDurationMs('1234567890'), 2100);
  assert.equal(infoDurationMs('12345678901234567890'), 2600);
  assert.equal(infoDurationMs('x'.repeat(200)), 4500);
  assert.equal(SETTINGS_HINT_MS, 3000);
  assert.equal(EDIT_AUTOCLOSE_MS, 3000);
  assert.equal(INSTALL_REVEAL_MS, 2000);
  assert.ok(CARD_REVEAL_MS > 0 && CARD_LEAVE_MS > 0);
});

test('normalizeOnboardingState: мусор → старт с ОПЛАТ, корректные поля сохраняются', () => {
  const init = createInitialOnboardingState();
  assert.equal(init.v, ONBOARDING_VERSION);
  assert.equal(init.done, false);
  assert.equal(init.step, 'pay_name');
  assert.equal(init.lessons.payDone, false);

  assert.deepEqual(normalizeOnboardingState(null), init);
  assert.deepEqual(normalizeOnboardingState('bad'), init);
  assert.deepEqual(normalizeOnboardingState({}), init);

  const kept = normalizeOnboardingState({
    step: 'contracts_view',
    lessons: { payDone: true, trainDone: true, unknown: true },
  });
  assert.equal(kept.step, 'contracts_view');
  assert.equal(kept.lessons.payDone, true);
  assert.equal('unknown' in kept.lessons, false);
  assert.equal(kept.lessons.contractsDone, false);

  // Неизвестный шаг при отсутствии пройденных уроков — снова начало обучения.
  assert.equal(normalizeOnboardingState({ step: 'nope' }).step, 'pay_name');
  // Завершённое обучение «липкое»: его нельзя случайно пересчитать в незавершённое.
  const sticky = normalizeOnboardingState({ v: ONBOARDING_VERSION, done: true, step: 'pay_name' });
  assert.equal(sticky.done, true);
  assert.equal(sticky.step, null);
  assert.equal(isOnboardingDone(sticky), true);
});

test('бесшумное обновление: состояние обучения прежней версии считается пройденным и не показывается снова', () => {
  // Старая версия (v: 1) завершила обучение в прежнем наборе уроков (без новых полей) — после обновления всё открыто.
  const oldDone = normalizeOnboardingState({
    v: 1,
    done: true,
    step: null,
    lessons: { payDone: true, trainDone: true, contractsDone: true },
  });
  assert.equal(oldDone.v, ONBOARDING_VERSION);
  assert.equal(oldDone.done, true);
  assert.equal(oldDone.step, null);
  assert.equal(isOnboardingDone(oldDone), true);
  assert.equal(isPageAllowed(oldDone, 'trainings'), true);
  assert.equal(isPageAllowed(oldDone, 'payments'), true);
  assert.equal(isPageAllowed(oldDone, 'contracts'), true);
  assert.equal(isPageAllowed(oldDone, 'schedule'), true);
  assert.equal(isPageAllowed(oldDone, 'instructions'), true);
  assert.equal(isGearUnlocked(oldDone), true);
  assert.equal(needsScheduleIntro(oldDone), false);
  assert.equal(needsSettingsHint(oldDone), false);
  assert.equal(enterOnboardingPage(oldDone, 'trainings', { hasTrainingPayments: true }).step, null);
  assert.equal(enterOnboardingPage(oldDone, 'schedule').step, null);
  assert.equal(launchPage(oldDone, { lastPage: 'schedule' }), 'schedule');

  // Даже незавершённое на момент обновления состояние прежней версии больше не показывает обучающие блоки.
  const oldPartial = normalizeOnboardingState({
    v: 1,
    done: false,
    step: 'contracts_period',
    lessons: { payDone: true, trainDone: true, contractsDone: false },
  });
  assert.equal(oldPartial.done, true);
  assert.equal(oldPartial.step, null);
  assert.equal(isOnboardingDone(oldPartial), true);
  assert.equal(isGearUnlocked(oldPartial), true);
  assert.equal(isPageAllowed(oldPartial, 'schedule'), true);
  assert.equal(isPageAllowed(oldPartial, 'instructions'), true);

  // Новый пользователь (ключа ещё нет) проходит обучение как обычно.
  const fresh = normalizeOnboardingState(null);
  assert.equal(fresh.v, ONBOARDING_VERSION);
  assert.equal(fresh.done, false);
  assert.equal(fresh.step, 'pay_name');
  // Текущая версия с незавершённым обучением сохраняется.
  const current = normalizeOnboardingState({
    v: ONBOARDING_VERSION,
    done: false,
    step: 'train_mark',
    lessons: { payDone: true },
  });
  assert.equal(current.done, false);
  assert.equal(current.step, 'train_mark');
});

test('доступы в начале обучения: открыты только ОПЛАТЫ, вкладки и шестерёнка закрыты', () => {
  const s = createInitialOnboardingState();
  assert.equal(isPageAllowed(s, 'payments'), true);
  assert.equal(isPageAllowed(s, 'trainings'), false);
  assert.equal(isPageAllowed(s, 'contracts'), false);
  assert.equal(isPageAllowed(s, 'schedule'), false);
  assert.equal(isPageAllowed(s, 'instructions'), false);
  assert.equal(isGearUnlocked(s), false);

  assert.equal(stepPage('pay_name'), 'payments');
  assert.equal(stepPage('pay_status'), 'payments');
  assert.equal(stepPage('pay_more'), 'payments');
  assert.equal(stepPage('train_mark'), 'trainings');
  assert.equal(stepPage('train_finish'), 'trainings');
  assert.equal(stepPage('train_vedenie'), 'trainings');
  assert.equal(stepPage('contracts_period'), 'contracts');
  assert.equal(stepPage('contracts_view'), 'contracts');
  assert.equal(stepPage('schedule_tab'), null);
  assert.equal(stepPage('schedule_intro'), 'schedule');
  assert.equal(stepPage('settings_tab'), 'schedule');
  assert.equal(stepPage('settings_hint'), null);
  assert.equal(isPaymentsStep('pay_edit'), true);
  assert.equal(isTrainingStep('train_date'), true);
  assert.equal(isContractsStep('contracts_view'), true);
  assert.equal(isFreeStep('pay_more'), true);
  assert.equal(isFreeStep('train_finish'), true);
  assert.equal(isFreeStep('schedule_tab'), false);
  assert.equal(isFreeStep('settings_tab'), true);
  assert.equal(TRAIN_FINISH_MS, 5000);
  assert.equal(isFreeStep('pay_status'), false);
});

test('normalizeOnboardingState: незавершённое обучение продолжается с этапа настроек; окна расписания больше нет', () => {
  // После контрактов обучение ждёт первого входа в РАСПИСАНИЕ: шаг не навязывается.
  const afterContracts = normalizeOnboardingState({
    step: null,
    lessons: { payDone: true, trainDone: true, contractsDone: true, scheduleIntroSeen: false, settingsHintSeen: false },
  });
  assert.equal(afterContracts.step, null);
  assert.equal(afterContracts.done, false);
  // Старое сохранённое состояние с шагом schedule_tab тоже продолжается без окна.
  const legacyScheduleTab = normalizeOnboardingState({
    step: 'schedule_tab',
    lessons: { payDone: true, trainDone: true, contractsDone: true, scheduleIntroSeen: false, settingsHintSeen: false },
  });
  assert.equal(legacyScheduleTab.step, null);
  assert.equal(legacyScheduleTab.done, false);

  // После окна расписания без шага — переходим к подсветке шестерёнки.
  const afterSchedule = normalizeOnboardingState({
    step: null,
    lessons: { payDone: true, trainDone: true, contractsDone: true, scheduleIntroSeen: true, settingsHintSeen: false },
  });
  assert.equal(afterSchedule.step, 'settings_tab');
  assert.equal(afterSchedule.done, false);

  // Всё пройдено — шаг не восстанавливается.
  const finished = normalizeOnboardingState({
    step: null,
    done: true,
    lessons: { payDone: true, trainDone: true, contractsDone: true, scheduleIntroSeen: true, settingsHintSeen: true },
  });
  assert.equal(finished.step, null);
  assert.equal(finished.done, true);
});

test('сценарий оплаты: шаги по цепочке, доступ к ТРЕНИРОВКАМ открывает pay_more', () => {
  let s = createInitialOnboardingState();
  s = withOnboardingStep(s, 'pay_amount');
  s = withOnboardingStep(s, 'pay_format');
  s = withOnboardingStep(s, 'pay_date');
  s = withOnboardingStep(s, 'pay_confirm');
  assert.equal(s.step, 'pay_confirm');
  assert.equal(isPageAllowed(s, 'trainings'), false);

  s = withOnboardingStep(s, 'pay_status');
  assert.equal(isPageAllowed(s, 'trainings'), false);
  s = completePayStatus(s);
  assert.equal(s.step, 'pay_edit');
  assert.equal(isPageAllowed(s, 'trainings'), false);
  s = completePayEdit(s);
  assert.equal(s.step, 'pay_more');
  assert.equal(isPageAllowed(s, 'trainings'), true);

  // Переход в ТРЕНИРОВКИ закрывает шаг оплаты и запускает обычное обучение.
  const next = enterOnboardingPage(s, 'trainings', { hasTrainingPayments: true });
  assert.equal(next.lessons.payDone, true);
  assert.equal(next.step, 'train_mark');
  assert.equal(isPageAllowed(next, 'contracts'), false);
  assert.equal(isPageAllowed(next, 'schedule'), false);
});

test('ТРЕНИРОВКИ → КОНТРАКТЫ → РАСПИСАНИЕ → НАСТРОЙКИ: этапы открытия и завершение', () => {
  let s = enterOnboardingPage(stateAtPayMore(), 'trainings', { hasTrainingPayments: true });
  assert.equal(s.step, 'train_mark');

  s = completeTrainMark(s);
  assert.equal(s.step, 'train_date');
  s = completeTrainDate(s);
  assert.equal(s.step, 'train_finish');
  // Вкладка КОНТРАКТЫ подсвечена и доступна, РАСПИСАНИЕ и шестерёнка ещё закрыты.
  assert.equal(isPageAllowed(s, 'contracts'), true);
  assert.equal(isPageAllowed(s, 'trainings'), true);
  assert.equal(isPageAllowed(s, 'schedule'), false);
  assert.equal(isGearUnlocked(s), false);

  // Окно «Отметьте все проведённые тренировки…» закрывается само через 5 с, пользователь остаётся в ТРЕНИРОВКАХ.
  s = completeTrainFinish(s);
  assert.equal(s.step, null);
  assert.equal(s.lessons.trainDone, true);
  assert.equal(s.lessons.contractsDone, false);
  assert.equal(isPageAllowed(s, 'trainings'), true);
  assert.equal(isPageAllowed(s, 'contracts'), true);
  assert.equal(isPageAllowed(s, 'schedule'), false);
  assert.equal(launchPage(s, { lastPage: 'trainings' }), 'trainings');
  // При входе в КОНТРАКТЫ обучение контрактам начинается.
  s = enterOnboardingPage(s, 'contracts');
  assert.equal(s.step, 'contracts_period');
  assert.equal(s.lessons.contractsDone, false);

  // Если успеть нажать КОНТРАКТЫ, пока окно ещё открыто, — тоже сразу обучение контрактам.
  const early = enterOnboardingPage(completeTrainDate(completeTrainMark(enterOnboardingPage(stateAtPayMore(), 'trainings', { hasTrainingPayments: true }))), 'contracts');
  assert.equal(early.lessons.trainDone, true);
  assert.equal(early.step, 'contracts_period');

  s = completeContractsPeriod(s);
  assert.equal(s.step, 'contracts_view');
  s = completeContractsView(s);
  // После КОНТРАКТОВ окна «Перейдите в РАСПИСАНИЕ» нет: пользователь остаётся в КОНТРАКТАХ,
  // вкладка РАСПИСАНИЕ просто становится активной, шестерёнка ещё закрыта.
  assert.equal(s.step, null);
  assert.equal(s.lessons.contractsDone, true);
  assert.equal(isPageAllowed(s, 'schedule'), true);
  assert.equal(isPageAllowed(s, 'instructions'), false);
  assert.equal(isGearUnlocked(s), false);
  assert.equal(needsScheduleIntro(s), true);
  assert.equal(needsSettingsHint(s), false);
  assert.equal(isOnboardingDone(s), false);

  // Переход в РАСПИСАНИЕ — окно о возможностях.
  s = enterOnboardingPage(s, 'schedule');
  assert.equal(s.step, 'schedule_intro');
  s = completeScheduleIntro(s);
  assert.equal(s.step, 'settings_tab');
  assert.equal(s.lessons.scheduleIntroSeen, true);
  assert.equal(isOnboardingDone(s), false);
  // После окна РАСПИСАНИЯ открывается шестерёнка НАСТРОЕК.
  assert.equal(isPageAllowed(s, 'instructions'), true);
  assert.equal(isGearUnlocked(s), true);
  assert.equal(needsSettingsHint(s), true);

  // Нажатие шестерёнки — подсказка на 3 секунды, затем настройки.
  s = startSettingsHint(s);
  assert.equal(s.step, 'settings_hint');
  assert.equal(isOnboardingDone(s), false);
  s = completeSettingsHint(s);
  assert.equal(s.step, null);
  assert.equal(s.done, true);
  assert.equal(isOnboardingDone(s), true);
  assert.equal(isPageAllowed(s, 'trainings'), true);
  assert.equal(isPageAllowed(s, 'schedule'), true);
  assert.equal(isPageAllowed(s, 'instructions'), true);

  // Повторное нажатие шестерёнки и повторный вход в РАСПИСАНИЕ ничего не запускают.
  assert.equal(needsSettingsHint(s), false);
  assert.equal(startSettingsHint(s).step, null);
  assert.equal(enterOnboardingPage(s, 'schedule').step, null);
});

test('ветка «только ведение»: окно в ТРЕНИРОВКАХ, КОНТРАКТЫ подсвечены, позже — обычное обучение', () => {
  let s = enterOnboardingPage(stateAtPayMore(), 'trainings', { hasTrainingPayments: false });
  assert.equal(s.step, 'train_vedenie');
  assert.equal(s.lessons.trainVedenieSeen, false);
  // Вкладка КОНТРАКТЫ уже доступна и подсвечивается.
  assert.equal(isPageAllowed(s, 'contracts'), true);
  assert.equal(isPageAllowed(s, 'schedule'), false);
  assert.equal(isGearUnlocked(s), false);

  // Позже появился тренировочный формат и пользователь вернулся в ТРЕНИРОВКИ — обычное обучение со шкалой.
  const withTraining = enterOnboardingPage(s, 'trainings', { hasTrainingPayments: true });
  assert.equal(withTraining.step, 'train_mark');
  assert.equal(withTraining.lessons.trainVedenieSeen, false);

  // Если осталось только ведение и пользователь уже ушёл в КОНТРАКТЫ.
  const vedenie = enterOnboardingPage(s, 'contracts');
  assert.equal(vedenie.lessons.trainVedenieSeen, true);
  assert.equal(vedenie.step, 'contracts_period');
  let done = completeContractsView(completeContractsPeriod(vedenie));
  assert.equal(done.step, null);
  assert.equal(isOnboardingDone(done), false);
  done = enterOnboardingPage(done, 'schedule');
  assert.equal(done.step, 'schedule_intro');
  done = completeScheduleIntro(done);
  assert.equal(done.step, 'settings_tab');
  done = startSettingsHint(done);
  assert.equal(done.step, 'settings_hint');
  done = completeSettingsHint(done);
  assert.equal(isOnboardingDone(done), true);
  // Урок «только ведение» засчитан: без тренировочных форматов обучение не повторяется.
  assert.equal(enterOnboardingPage(done, 'trainings', { hasTrainingPayments: false }).step, null);
  // Обучение уже завершено — повторно оно не запускается никогда (в т.ч. после обновлений).
  const later = enterOnboardingPage(done, 'trainings', { hasTrainingPayments: true });
  assert.equal(later.step, null);
  assert.equal(later.done, true);
  assert.equal(later.lessons.contractsDone, true);

  // А если тренировочный формат добавили ДО завершения (КОНТРАКТЫ уже пройдены, обучение завершено не полностью):
  let partial = completeContractsView(completeContractsPeriod(enterOnboardingPage(s, 'contracts')));
  assert.equal(isOnboardingDone(partial), false);
  assert.equal(partial.step, null);
  partial = enterOnboardingPage(partial, 'trainings', { hasTrainingPayments: true });
  assert.equal(partial.step, 'train_mark');
  assert.equal(partial.lessons.contractsDone, true);
  // КОНТРАКТЫ уже пройдены — после шкалы снова возвращаемся к РАСПИСАНИЮ, без повторного обучения контрактам.
  partial = completeTrainDate(completeTrainMark(partial));
  partial = enterOnboardingPage(partial, 'contracts');
  assert.equal(partial.lessons.trainDone, true);
  assert.equal(partial.step, null);
  assert.equal(isGearUnlocked(partial), false);
  partial = completeScheduleIntro(enterOnboardingPage(partial, 'schedule'));
  assert.equal(partial.step, 'settings_tab');
  assert.equal(isGearUnlocked(partial), true);
});

test('восстановление после перезагрузки: launchPage/fallbackPage ведут на шаг или последнюю страницу', () => {
  // После завершения обучения — последняя основная страница, по умолчанию ТРЕНИРОВКИ.
  const done = stateDone(true);
  assert.equal(launchPage(done, { lastPage: 'payments' }), 'payments');
  assert.equal(launchPage(done, { lastPage: 'contracts' }), 'contracts');
  assert.equal(launchPage(done, { lastPage: 'schedule' }), 'schedule');
  assert.equal(launchPage(done, { lastPage: null }), 'trainings');
  assert.equal(launchPage(done, { lastPage: 'instructions' }), 'trainings');
  assert.equal(fallbackPage(done, { lastPage: 'payments' }), 'payments');
  assert.equal(fallbackPage(done, { lastPage: 'bogus' }), 'trainings');

  // Во время обучения — страница текущего шага.
  assert.equal(launchPage(createInitialOnboardingState(), { lastPage: 'contracts' }), 'payments');
  assert.equal(launchPage(withOnboardingStep(createInitialOnboardingState(), 'pay_confirm')), 'payments');
  assert.equal(launchPage(stateAtPayMore(), { lastPage: 'payments' }), 'payments');
  const train = completeTrainMark(enterOnboardingPage(stateAtPayMore(), 'trainings', { hasTrainingPayments: true }));
  assert.equal(launchPage(train, { lastPage: 'payments' }), 'trainings');
  assert.equal(fallbackPage(train, { lastPage: 'payments' }), 'trainings');
  let contracts = completeContractsView(completeContractsPeriod(enterOnboardingPage(
    completeTrainDate(train),
    'contracts',
  )));
  assert.equal(contracts.step, null);
  // После КОНТРАКТОВ пользователь остаётся на последней странице (здесь — КОНТРАКТЫ).
  assert.equal(launchPage(contracts, { lastPage: 'contracts' }), 'contracts');
  assert.equal(launchPage(contracts, { lastPage: 'payments' }), 'payments');
  assert.equal(fallbackPage(contracts, { lastPage: 'payments' }), 'payments');
  const afterSchedule = completeScheduleIntro(enterOnboardingPage(contracts, 'schedule'));
  assert.equal(afterSchedule.step, 'settings_tab');
  assert.equal(launchPage(afterSchedule, { lastPage: 'payments' }), 'schedule');
  assert.equal(fallbackPage(afterSchedule, { lastPage: 'payments' }), 'schedule');
  // Незавершённая подсказка настроек не привязывает к странице — возвращаемся на последнюю.
  assert.equal(launchPage(startSettingsHint(afterSchedule), { lastPage: 'schedule' }), 'schedule');
});

test('закрытая страница во время обучения перенаправляется на допустимую', () => {
  const s = createInitialOnboardingState();
  assert.equal(isPageAllowed(s, 'instructions'), false);
  const afterPay = stateAtPayMore();
  assert.equal(fallbackPage(afterPay, { lastPage: 'trainings' }), 'payments');
  const onlyVedenie = enterOnboardingPage(afterPay, 'trainings', { hasTrainingPayments: false });
  assert.equal(fallbackPage(onlyVedenie, { lastPage: 'payments' }), 'trainings');
  assert.equal(isPageAllowed(onlyVedenie, 'schedule'), false);
});

test('ветка «только ведение» без добавления тренировок: после КОНТРАКТОВ идём дальше, не застревая', () => {
  let s = enterOnboardingPage(stateAtPayMore(), 'trainings', { hasTrainingPayments: false });
  s = enterOnboardingPage(s, 'trainings', { hasTrainingPayments: false });
  assert.equal(s.step, 'train_vedenie');
  s = enterOnboardingPage(s, 'contracts');
  assert.equal(s.step, 'contracts_period');
  s = completeContractsView(completeContractsPeriod(s));
  assert.equal(s.step, null);
  assert.equal(isPageAllowed(s, 'schedule'), true);
  assert.equal(isGearUnlocked(s), false);
  assert.equal(needsScheduleIntro(s), true);
});
