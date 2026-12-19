// Страница «Доступы» — только для устройства владельца (код администратора).
// Показывает коды, имена, активацию, тестовый период и подписки; создаёт новые коды.
// Все данные и проверка прав — на сервере; в публичный код ключи и коды не попадают.

import { adminList, adminCreate, adminUpdate, syncEnabled } from './sync.js';
import {
  ADMIN_FILTERS,
  adminState,
  adminStateLabel,
  adminPeriodText,
  canExtendRecord,
  formatDateTimeShort,
  inviteMessage,
  parseAdminListResponse,
  parseAdminRecordResponse,
  planName,
  PLAN_MONTHS,
  previewPeriod,
} from './subscription.js';
import { todayStr, formatDateShort, isValidDateStr } from './logic.js';

function tx(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
}

async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* попробуем запасной способ */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function createAdminPage({ getCode, getNow = () => Date.now(), toast = () => {} } = {}) {
  const searchInput = document.getElementById('accessSearch');
  const summaryEl = document.getElementById('accessSummary');
  const filtersEl = document.getElementById('accessFilters');
  const bodyEl = document.getElementById('accessBody');
  const newBtn = document.getElementById('accessNewBtn');

  const dialog = document.getElementById('accessDialog');
  const form = document.getElementById('accessForm');
  const dialogTitle = document.getElementById('accessDialogTitle');
  const dialogCode = document.getElementById('accessDialogCode');
  const copyCodeBtn = document.getElementById('accessCopyCode');
  const nameInput = document.getElementById('accessName');
  const noteInput = document.getElementById('accessNote');
  const openToggle = document.getElementById('accessOpenToggle');
  const planSelect = document.getElementById('accessPlan');
  const startWrap = document.getElementById('accessStartWrap');
  const startInput = document.getElementById('accessStart');
  const startText = document.querySelector('[data-date-text="accessStart"]');
  const extendToggle = document.getElementById('accessExtendToggle');
  const periodPreview = document.getElementById('accessPeriodPreview');
  const resetTrialBtn = document.getElementById('accessResetTrial');
  const errorEl = document.getElementById('accessError');
  const saveBtn = document.getElementById('accessSave');
  const cancelBtn = document.getElementById('accessCancel');

  const newDialog = document.getElementById('newCodeDialog');
  const newCodeValue = document.getElementById('newCodeValue');
  const newCopyCode = document.getElementById('newCodeCopy');
  const newCopyMessage = document.getElementById('newCodeCopyMessage');
  const newDone = document.getElementById('newCodeDone');

  let records = [];
  let now = getNow();
  let filter = 'all';
  let search = '';
  let loadedOnce = false;
  let loading = false;
  let loadError = '';
  let busy = false;
  let editing = null;
  let openState = true;
  let planState = '';
  let startState = todayStr();
  let extendState = false;
  let lastNewCode = '';

  function setError(message) {
    if (!errorEl) return;
    errorEl.textContent = message || '';
    errorEl.hidden = !message;
  }

  function syncStartText() {
    if (!startInput || !startText) return;
    startInput.value = startState || '';
    if (isValidDateStr(startState)) {
      startText.textContent = formatDateShort(startState);
      startText.classList.remove('is-placeholder');
    } else {
      startText.textContent = 'дд.мм.гггг';
      startText.classList.add('is-placeholder');
    }
  }

  function updateOpenToggle() {
    if (!openToggle) return;
    openToggle.setAttribute('aria-checked', String(openState));
    openToggle.setAttribute('aria-label', openState ? 'Доступ открыт' : 'Доступ закрыт');
    const label = openToggle.closest('.access-toggle-row')?.querySelector('.settings-label');
    if (label) label.textContent = openState ? 'Доступ открыт' : 'Доступ закрыт';
  }

  function renderPlanControls() {
    if (!planSelect) return;
    const paid = Boolean(PLAN_MONTHS[planState]);
    if (startWrap) startWrap.hidden = !paid;
    const extendable = Boolean(editing && canExtendRecord(editing, now) && paid);
    if (extendToggle) {
      extendToggle.hidden = !extendable;
      extendToggle.setAttribute('aria-checked', String(extendable && extendState));
      extendToggle.classList.toggle('is-on', extendable && extendState);
      extendToggle.textContent = extendable && editing && editing.subEnd
        ? `Продлить от ${formatDateShort(editing.subEnd)}`
        : 'Продлить от текущего окончания';
    }
    if (!paid) {
      if (periodPreview) {
        periodPreview.textContent = planState === 'free'
          ? 'Свободный доступ — без ограничения срока.'
          : 'Только тестовый период: 72 часа с первой активации.';
      }
      return;
    }
    const preview = previewPeriod({
      plan: planState,
      start: startState,
      existing: editing,
      extend: extendState,
      today: todayStr(new Date(now)),
    });
    if (periodPreview && preview) {
      periodPreview.textContent = extendState
        ? `Продление: ${formatDateShort(preview.start)}–${formatDateShort(preview.end)} (по ${formatDateShort(preview.end)})`
        : `Период: ${formatDateShort(preview.start)}–${formatDateShort(preview.end)} (по ${formatDateShort(preview.end)})`;
    }
  }

  function openEdit(record) {
    if (!dialog || !record) return;
    editing = record;
    openState = record.status === 'open';
    planSelect.value = record.plan || '';
    planState = planSelect.value;
    startState = record.subStart || todayStr(new Date(now));
    extendState = false;
    dialogCode.textContent = record.code;
    nameInput.value = record.name || '';
    noteInput.value = record.note || '';
    dialogTitle.textContent = record.name ? `Доступ · ${record.name}` : `Доступ · ${record.code.slice(-4)}`;
    updateOpenToggle();
    syncStartText();
    renderPlanControls();
    if (resetTrialBtn) resetTrialBtn.hidden = !record.activatedAt;
    setError('');
    document.body.classList.add('modal-open');
    dialog.showModal();
    nameInput.focus();
  }

  function closeEdit() {
    if (!dialog || !dialog.open) return;
    dialog.close();
  }

  function closeNew() {
    if (newDialog && newDialog.open) newDialog.close();
  }

  function closeDialogs() {
    closeEdit();
    closeNew();
  }

  function counts() {
    const out = { all: records.length, new: 0, trial: 0, active: 0, expired: 0, blocked: 0 };
    for (const rec of records) {
      const st = adminState(rec, now);
      if (st === 'new') out.new += 1;
      else if (st === 'trial') out.trial += 1;
      else if (st === 'active' || st === 'free' || st === 'scheduled') out.active += 1;
      else if (st === 'blocked') out.blocked += 1;
      else out.expired += 1;
    }
    return out;
  }

  function matchesFilter(rec, countsValue) {
    if (filter === 'all') return true;
    const st = adminState(rec, now);
    if (filter === 'active') return st === 'active' || st === 'free' || st === 'scheduled';
    if (filter === 'expired') return st === 'expired';
    return st === filter;
  }

  function renderFilters(cnt) {
    if (!filtersEl) return;
    filtersEl.textContent = '';
    for (const f of ADMIN_FILTERS) {
      const btn = tx('button', 'access-chip');
      btn.type = 'button';
      btn.dataset.filter = f.id;
      btn.setAttribute('role', 'tab');
      const selected = filter === f.id;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', String(selected));
      btn.append(tx('span', 'access-chip-label', f.label), tx('span', 'access-chip-count', String(cnt[f.id] || 0)));
      filtersEl.append(btn);
    }
  }

  function renderCard(rec) {
    const state = adminState(rec, now);
    const card = tx('article', `access-card is-${state}`);
    card.dataset.id = String(rec.id);

    const head = tx('div', 'access-card-head');
    const nameWrap = tx('div', 'access-card-names');
    nameWrap.append(tx('div', 'access-card-name', rec.name || 'Без имени'));
    if (rec.note) nameWrap.append(tx('div', 'access-card-note', rec.note));
    const badge = tx('span', `access-badge is-${state}`, adminStateLabel(rec, now));
    head.append(nameWrap, badge);

    const codeRow = tx('div', 'access-card-code-row');
    codeRow.append(tx('span', 'access-code', rec.code));
    const copyBtn = tx('button', 'access-copy-btn', 'Копировать');
    copyBtn.type = 'button';
    copyBtn.dataset.action = 'copy-code';
    codeRow.append(copyBtn);

    const meta = tx('div', 'access-card-meta');
    meta.append(tx(
      'span',
      'access-card-line',
      rec.activatedAt ? `Активирован: ${formatDateTimeShort(rec.activatedAt)}` : 'Ещё не активирован',
    ));
    meta.append(tx('span', 'access-card-line', adminPeriodText(rec)));

    const actions = tx('div', 'access-card-actions');
    const editBtn = tx('button', 'btn btn-ghost btn-mini', 'Изменить');
    editBtn.type = 'button';
    editBtn.dataset.action = 'edit';
    actions.append(editBtn);

    card.append(head, codeRow, meta, actions);
    return card;
  }

  function render() {
    if (!bodyEl) return;
    const cnt = counts();
    if (summaryEl) {
      summaryEl.textContent = `Всего: ${cnt.all} · Активные: ${cnt.active} · Тест: ${cnt.trial} · Истекли: ${cnt.expired} · Закрыты: ${cnt.blocked}`;
    }
    renderFilters(cnt);

    bodyEl.textContent = '';
    if (loadError) {
      const errBox = tx('div', 'access-message access-message-error');
      errBox.append(tx('div', '', loadError));
      const retry = tx('button', 'btn btn-ghost btn-mini', 'Повторить');
      retry.type = 'button';
      retry.dataset.action = 'retry';
      errBox.append(retry);
      bodyEl.append(errBox);
    }
    if (loading && !records.length) {
      bodyEl.append(tx('div', 'access-message', 'Загрузка…'));
      return;
    }
    if (!records.length) {
      if (!loadError) {
        bodyEl.append(tx('div', 'access-message', 'Кодов пока нет. Нажмите «+ Код», чтобы создать первый.'));
      }
      return;
    }

    const q = search.trim().toLowerCase();
    const list = records
      .filter((rec) => matchesFilter(rec, cnt))
      .filter((rec) => {
        if (!q) return true;
        const haystack = `${rec.name} ${rec.note} ${rec.code}`.toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => b.id - a.id);

    if (!list.length) {
      bodyEl.append(tx('div', 'access-message', 'Ничего не найдено.'));
      return;
    }
    const listEl = tx('div', 'access-list');
    for (const rec of list) listEl.append(renderCard(rec));
    bodyEl.append(listEl);
  }

  async function refresh({ silent = false } = {}) {
    if (!syncEnabled()) {
      loadError = 'Сервер недоступен. Проверьте интернет и повторите.';
      loadedOnce = true;
      render();
      return false;
    }
    const code = getCode();
    if (!code) {
      loadError = 'Нет кода устройства.';
      render();
      return false;
    }
    if (loading) return false;
    loading = true;
    loadError = '';
    if (!silent) render();
    let ok = false;
    try {
      const res = await adminList(code);
      if (res && res.ok) {
        const parsed = parseAdminListResponse(res);
        if (parsed) {
          records = parsed.records;
          now = parsed.now || getNow();
          loadedOnce = true;
          loadError = '';
          ok = true;
        } else {
          loadError = 'Не удалось прочитать список доступов.';
        }
      } else if (res && res.error === 'forbidden') {
        loadError = 'Нет доступа к управлению кодами.';
      } else {
        loadError = 'Не удалось загрузить доступы. Проверьте интернет и повторите.';
      }
    } finally {
      loading = false;
      render();
    }
    return ok;
  }

  function openNewCode(code) {
    lastNewCode = code;
    if (newCodeValue) newCodeValue.textContent = code;
    if (newDialog) {
      document.body.classList.add('modal-open');
      newDialog.showModal();
    }
  }

  /* ------------------------------ События ------------------------------ */

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      search = searchInput.value || '';
      render();
    });
  }

  if (filtersEl) {
    filtersEl.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-filter]');
      if (!btn) return;
      filter = btn.dataset.filter || 'all';
      render();
    });
  }

  if (bodyEl) {
    bodyEl.addEventListener('click', async (event) => {
      const retry = event.target.closest('[data-action="retry"]');
      if (retry) {
        refresh();
        return;
      }
      const copyBtn = event.target.closest('[data-action="copy-code"]');
      if (copyBtn) {
        const card = copyBtn.closest('.access-card');
        const rec = records.find((r) => String(r.id) === (card && card.dataset.id));
        if (rec) {
          const ok = await copyToClipboard(rec.code);
          toast(ok ? 'Код скопирован' : 'Не удалось скопировать', !ok);
        }
        return;
      }
      const editBtn = event.target.closest('[data-action="edit"]');
      if (editBtn) {
        const card = editBtn.closest('.access-card');
        const rec = records.find((r) => String(r.id) === (card && card.dataset.id));
        if (rec) openEdit(rec);
      }
    });
  }

  if (newBtn) {
    newBtn.addEventListener('click', async () => {
      if (busy || !syncEnabled()) {
        if (!syncEnabled()) toast('Сервер недоступен', true);
        return;
      }
      const code = getCode();
      if (!code) return;
      busy = true;
      newBtn.disabled = true;
      try {
        const res = await adminCreate(code, 1);
        if (res && res.ok) {
          const parsed = parseAdminListResponse(res);
          if (parsed) {
            records = parsed.records;
            now = parsed.now || getNow();
            loadedOnce = true;
            loadError = '';
            render();
            const created = parsed.created[0];
            if (created) openNewCode(created.code);
          } else {
            toast('Не удалось прочитать ответ сервера', true);
          }
        } else if (res && res.error === 'forbidden') {
          toast('Нет доступа к управлению кодами', true);
        } else {
          toast('Не удалось создать код', true);
        }
      } finally {
        busy = false;
        newBtn.disabled = false;
      }
    });
  }

  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy || !editing) return;
      const code = getCode();
      if (!code) return;
      setError('');
      const payload = {
        id: editing.id,
        name: nameInput.value.trim(),
        note: noteInput.value.trim(),
        status: openState ? 'open' : 'block',
      };
      const planChanged = planState !== (editing.plan || '');
      const startChanged = Boolean(PLAN_MONTHS[planState]) && !extendState && isValidDateStr(startState)
        && startState !== (editing.subStart || '');
      const wantsExtend = Boolean(PLAN_MONTHS[planState] && extendState && canExtendRecord(editing, now));
      if (planChanged || startChanged || wantsExtend) {
        payload.plan = planState;
        if (PLAN_MONTHS[planState] && wantsExtend) payload.extend = true;
        else if (PLAN_MONTHS[planState]) payload.start = startState;
      }
      busy = true;
      if (saveBtn) saveBtn.disabled = true;
      try {
        const res = await adminUpdate(code, payload);
        if (res && res.ok) {
          const parsed = parseAdminRecordResponse(res);
          if (parsed) {
            records = records.map((r) => (r.id === parsed.record.id ? parsed.record : r));
            now = parsed.now || getNow();
          }
          closeEdit();
          render();
          toast('Сохранено');
          refresh({ silent: true });
        } else if (res && res.error === 'forbidden') {
          setError('Нет доступа к управлению кодами.');
        } else {
          setError('Не удалось сохранить. Проверьте интернет и повторите.');
        }
      } finally {
        busy = false;
        if (saveBtn) saveBtn.disabled = false;
      }
    });
  }

  if (dialog) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeEdit();
    });
    dialog.addEventListener('close', () => {
      document.body.classList.remove('modal-open');
      editing = null;
    });
  }

  if (cancelBtn) cancelBtn.addEventListener('click', closeEdit);

  if (copyCodeBtn) {
    copyCodeBtn.addEventListener('click', async () => {
      if (!editing) return;
      const ok = await copyToClipboard(editing.code);
      toast(ok ? 'Код скопирован' : 'Не удалось скопировать', !ok);
    });
  }

  if (openToggle) {
    openToggle.addEventListener('click', () => {
      openState = !openState;
      updateOpenToggle();
    });
  }

  if (planSelect) {
    planSelect.addEventListener('change', () => {
      planState = planSelect.value;
      if (PLAN_MONTHS[planState] && editing && canExtendRecord(editing, now) && editing.plan !== planState) {
        extendState = true;
      }
      if (PLAN_MONTHS[planState] && (planState !== (editing && editing.plan ? editing.plan : ''))) {
        startState = todayStr(new Date(now));
        syncStartText();
      }
      renderPlanControls();
    });
  }

  if (startInput) {
    startInput.addEventListener('change', () => {
      if (isValidDateStr(startInput.value)) {
        startState = startInput.value;
        syncStartText();
        renderPlanControls();
      }
    });
  }

  if (extendToggle) {
    extendToggle.addEventListener('click', () => {
      extendState = !extendState;
      renderPlanControls();
    });
  }

  if (resetTrialBtn) {
    resetTrialBtn.addEventListener('click', async () => {
      if (busy || !editing) return;
      const ok = confirm('Сбросить тестовый период? Код снова получит 72 часа теста с текущего момента.');
      if (!ok) return;
      const code = getCode();
      if (!code) return;
      busy = true;
      try {
        const res = await adminUpdate(code, { id: editing.id, resetTrial: true });
        if (res && res.ok) {
          const parsed = parseAdminRecordResponse(res);
          if (parsed) {
            records = records.map((r) => (r.id === parsed.record.id ? parsed.record : r));
            now = parsed.now || getNow();
          }
          closeEdit();
          render();
          toast('Тестовый период сброшен');
        } else {
          setError('Не удалось сбросить тестовый период. Проверьте интернет.');
        }
      } finally {
        busy = false;
      }
    });
  }

  if (newDialog) {
    newDialog.addEventListener('click', (event) => {
      if (event.target === newDialog) closeNew();
    });
    newDialog.addEventListener('close', () => {
      document.body.classList.remove('modal-open');
    });
  }
  if (newDone) newDone.addEventListener('click', closeNew);
  if (newCopyCode) {
    newCopyCode.addEventListener('click', async () => {
      const ok = await copyToClipboard(lastNewCode);
      toast(ok ? 'Код скопирован' : 'Не удалось скопировать', !ok);
    });
  }
  if (newCopyMessage) {
    newCopyMessage.addEventListener('click', async () => {
      const ok = await copyToClipboard(inviteMessage(lastNewCode));
      toast(ok ? 'Сообщение скопировано' : 'Не удалось скопировать', !ok);
    });
  }

  return {
    render() {
      render();
      if (!loadedOnce && !loading) refresh();
      else if (loadedOnce) refresh({ silent: true });
    },
    refresh: () => refresh({ silent: records.length > 0 }),
    closeDialogs,
    reset() {
      records = [];
      loadedOnce = false;
      loadError = '';
      filter = 'all';
      search = '';
      if (searchInput) searchInput.value = '';
      closeDialogs();
    },
  };
}

export { planName };
