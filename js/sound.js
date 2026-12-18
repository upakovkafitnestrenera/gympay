// Короткие звуки: синтез через Web Audio API + записанные mp3 из папки sounds/.
// Все файлы лежат внутри приложения и кэшируются для работы офлайн.

let ctx = null;

function getCtx() {
  if (ctx) return ctx;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch {
    ctx = null;
  }
  return ctx;
}

function readyCtx() {
  const c = getCtx();
  if (!c) return null;
  try {
    if (c.state === 'suspended') c.resume().catch(() => {});
  } catch {
    /* звук не должен ломать приложение */
  }
  return c;
}

function blip(c, { type = 'sine', freq, to = 0, start = 0, dur = 0.2, gain = 0.1, attack = 0.006 }) {
  const t = c.currentTime + start;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

function noiseBurst(c, { start = 0, dur = 0.02, gain = 0.04, freq = 3000, q = 1.5 }) {
  const sr = c.sampleRate;
  const len = Math.max(1, Math.floor(sr * dur));
  const buf = c.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = c.createGain();
  const t = c.currentTime + start;
  g.gain.setValueAtTime(Math.max(0.0002, gain), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(c.destination);
  src.start(t);
}

// Один металлический «клик» монеты: основной тон + негармонические обертоны + шумовой щелчок.
function clink(c, start, freq, gain) {
  blip(c, { type: 'triangle', freq, start, dur: 0.16, gain });
  blip(c, { type: 'sine', freq: freq * 2.76, start, dur: 0.09, gain: gain * 0.42 });
  blip(c, { type: 'sine', freq: freq * 5.4, start, dur: 0.05, gain: gain * 0.16 });
  noiseBurst(c, { start, dur: 0.018, gain: gain * 0.55, freq: Math.min(freq * 2.5, 7000), q: 2 });
}

/** Короткий звон падающих монет (~0,4 с). */
export function playCoin() {
  const c = readyCtx();
  if (!c) return;
  try {
    const t = 0.01;
    clink(c, t, 2093, 0.05); // первая монетка
    clink(c, t + 0.06, 1568, 0.06); // вторая — ниже
    clink(c, t + 0.125, 1318.5, 0.07); // третья, самая звонкая
    clink(c, t + 0.2, 1046.5, 0.05); // последняя, затухающая
  } catch {
    /* игнорируем */
  }
}

/** Короткий мягкий звук касания (тайп) для переключения вкладок. */
export function playTap() {
  const c = readyCtx();
  if (!c) return;
  try {
    blip(c, { type: 'triangle', freq: 760, to: 430, start: 0.005, dur: 0.045, gain: 0.07, attack: 0.002 });
    noiseBurst(c, { start: 0.005, dur: 0.022, gain: 0.035, freq: 2200, q: 1 });
  } catch {
    /* игнорируем */
  }
}

/** Тихий тап: выбор уже отмеченной ячейки (без постановки/снятия). */
export function playPick() {
  const c = readyCtx();
  if (!c) return;
  try {
    blip(c, { type: 'sine', freq: 1180, to: 900, start: 0.004, dur: 0.035, gain: 0.035, attack: 0.002 });
  } catch {
    /* игнорируем */
  }
}

// Записанные звуки (mp3) с ленивым созданием Audio и прогревом заранее.
// clip — короткий фрагмент файла: { from, dur } в секундах (для длинных записей).
function createSamplePlayer(src, volume, clip = null) {
  let audio = null;
  let stopTimer = null;
  let playSeq = 0;

  function ensure() {
    if (audio) return audio;
    if (typeof Audio === 'undefined') return null;
    try {
      audio = new Audio(src);
      audio.preload = 'auto';
      audio.volume = volume;
      audio.load();
    } catch {
      audio = null;
    }
    return audio;
  }

  function stopClip() {
    if (stopTimer) {
      clearTimeout(stopTimer);
      stopTimer = null;
    }
    if (!audio) return;
    try {
      audio.pause();
    } catch {
      /* игнорируем */
    }
  }

  return {
    preload() {
      ensure();
    },
    play() {
      try {
        const a = ensure();
        if (!a) return;
        playSeq += 1;
        a.muted = false;
        stopClip();
        try {
          a.currentTime = clip ? clip.from : 0;
        } catch {
          /* игнорируем */
        }
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        if (clip) {
          stopTimer = setTimeout(stopClip, Math.round(clip.dur * 1000));
        }
      } catch {
        /* звук не должен ломать приложение */
      }
    },
    // «Прогрев» внутри пользовательского жеста: беззвучно запускаем и сразу ставим на паузу,
    // чтобы браузер разрешил воспроизведение позже (например, звук монеты на сплэше).
    unlock() {
      try {
        const a = ensure();
        if (!a) return;
        const seq = playSeq;
        a.muted = true;
        try {
          a.currentTime = clip ? clip.from : 0;
        } catch {
          /* игнорируем */
        }
        const reset = () => {
          a.muted = false;
          // Если за это время уже запустился настоящий звук — не останавливаем его.
          if (playSeq !== seq) return;
          try {
            a.pause();
            a.currentTime = clip ? clip.from : 0;
          } catch {
            /* игнорируем */
          }
        };
        const p = a.play();
        if (p && typeof p.then === 'function') {
          p.then(reset, () => {
            a.muted = false;
          });
        } else {
          reset();
        }
      } catch {
        /* звук не должен ломать приложение */
      }
    },
  };
}

// Добавление оплаты — записанный звук падения монеты.
// Источник: Freesound #324760 «coin drop on concrete» by PetervH, лицензия CC0.
const addPlayer = createSamplePlayer('./sounds/coin-drop.mp3', 0.85);
// Постановка отметки тренировки.
// Источник: Freesound #546974 «UI Click» by finix473, лицензия CC0.
const markAddPlayer = createSamplePlayer('./sounds/mark-add.mp3', 0.8);
// Снятие отметки тренировки.
// Источник: Freesound #876170 «Inventory UI Click (Fantasy RPG Menu)» by Assetsmith, лицензия CC0.
const markRemovePlayer = createSamplePlayer('./sounds/scale-click.mp3', 0.8);
// Изменение даты отметки.
// Источник: Freesound #528561 «Soft UI Button Click» by Jummit, лицензия CC0.
const datePlayer = createSamplePlayer('./sounds/date-edit.mp3', 0.85);
// Перелистывание расписания — короткий фрагмент «вух».
// Источник: Freesound #425706 «Woosh_Medium_Short_01.wav» by moogy73, лицензия CC0.
const whooshPlayer = createSamplePlayer('./sounds/whoosh.mp3', 0.7, { from: 0.05, dur: 0.8 });

// Прогреваем звуки заранее, чтобы первое нажатие звучало без задержки.
addPlayer.preload();
markAddPlayer.preload();
markRemovePlayer.preload();
datePlayer.preload();
whooshPlayer.preload();

/** Разблокировать звуки по первому касанию/нажатию (best-effort, для звука монеты на сплэше). */
export function unlockSounds() {
  readyCtx();
  addPlayer.unlock();
  markAddPlayer.unlock();
  markRemovePlayer.unlock();
  datePlayer.unlock();
  whooshPlayer.unlock();
}

/** Звук монеты: при добавлении новой оплаты и на сплэше (в начале вращения монеты). */
export function playAdd() {
  addPlayer.play();
}

/** Звук постановки отметки тренировки. */
export function playMarkAdd() {
  markAddPlayer.play();
}

/** Звук снятия отметки тренировки. */
export function playMarkRemove() {
  markRemovePlayer.play();
}

/** Звук изменения даты отметки. */
export function playDate() {
  datePlayer.play();
}

/** Мягкий щелчок при нажатии на слот РАСПИСАНИЯ. */
export function playSlot() {
  const c = readyCtx();
  if (!c) return;
  try {
    blip(c, { type: 'triangle', freq: 620, to: 470, start: 0.004, dur: 0.045, gain: 0.055, attack: 0.002 });
    noiseBurst(c, { start: 0.004, dur: 0.018, gain: 0.022, freq: 2400, q: 1 });
  } catch {
    /* игнорируем */
  }
}

/** Короткий приятный сигнал после сохранения события. */
export function playEventSaved() {
  const c = readyCtx();
  if (!c) return;
  try {
    blip(c, { type: 'sine', freq: 880, start: 0.01, dur: 0.12, gain: 0.06, attack: 0.008 });
    blip(c, { type: 'triangle', freq: 1318.5, start: 0.095, dur: 0.16, gain: 0.055, attack: 0.008 });
  } catch {
    /* игнорируем */
  }
}

/** Мягкий нисходящий звук при удалении события. */
export function playEventDeleted() {
  const c = readyCtx();
  if (!c) return;
  try {
    blip(c, { type: 'triangle', freq: 520, to: 260, start: 0.005, dur: 0.14, gain: 0.05, attack: 0.004 });
  } catch {
    /* игнорируем */
  }
}

/** Звук «вух» при смене дня/недели/месяца в РАСПИСАНИИ. */
export function playSwipe() {
  whooshPlayer.play();
}
