// Коды доступа: нормализация ввода и проверка по списку из access.json.
// В репозитории (access.json) хранятся только SHA-256 хэши кодов, статус open/block
// и (необязательно) имя для приветствия — без фамилий.
// Сами коды лежат в локальном файле КОДЫ.txt (он в .gitignore и в GitHub не попадает).
// Добавить коды: node tools/gen-codes.mjs [количество]
// Перенести имена из КОДЫ.txt в access.json: node tools/sync-names.mjs

import { sha256Hex } from './logic.js';

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 12;
export const ACCESS_OPEN = 'open';
export const ACCESS_BLOCK = 'block';

// Похожие кириллические буквы (если забыли переключить раскладку).
const CYR_LOOKALIKE = {
  А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M',
  О: 'O', Р: 'P', Т: 'T', У: 'Y', Х: 'X', З: '3',
};

/** Оставляет только заглавные латинские буквы и цифры: 'ab-cd ef' -> 'ABCDEF'. Похожие кириллические буквы заменяет латинскими. */
export function normalizeCode(input) {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[АВСЕНКМОРТУХЗ]/g, (ch) => CYR_LOOKALIKE[ch])
    .replace(/[^A-Z0-9]/g, '');
}

/** 'ABCDEFGHJKLM' -> 'ABCD-EFGH-JKLM' (группы по 4). */
export function formatCode(normalized) {
  const s = normalizeCode(normalized).slice(0, CODE_LENGTH);
  return (s.match(/.{1,4}/g) || []).join('-');
}

export function hashCode(normalizedCode) {
  return sha256Hex(normalizeCode(normalizedCode));
}

/**
 * Имя для приветствия из заметки после «кому:» в КОДЫ.txt.
 * Берём только первое слово (имя); фамилия и остальной текст отбрасываются.
 */
export function firstNameFromNote(note) {
  const text = String(note ?? '').trim();
  if (!text) return '';
  const match = text.match(/[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё-]*/u);
  return match ? match[0].slice(0, 40) : '';
}

/**
 * Разбирает содержимое access.json (строку или уже объект).
 * Возвращает { codes: [{ id, hash, status, name? }] } или null, если структура не подходит.
 * Некорректные записи пропускаются; статус open — только при точном значении "open",
 * всё остальное считается блокировкой (block). name — необязательное имя для приветствия.
 */
export function parseAccessList(source) {
  let data = source;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.codes)) return null;
  const codes = [];
  const seen = new Set();
  for (const raw of data.codes) {
    if (!raw || typeof raw !== 'object') continue;
    const hash = typeof raw.hash === 'string' ? raw.hash.trim().toLowerCase() : '';
    if (!/^[0-9a-f]{64}$/.test(hash) || seen.has(hash)) continue;
    seen.add(hash);
    const id = Number.isFinite(raw.id) ? raw.id : codes.length + 1;
    const status =
      typeof raw.status === 'string' && raw.status.trim().toLowerCase() === ACCESS_OPEN
        ? ACCESS_OPEN
        : ACCESS_BLOCK;
    const name = typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
    codes.push(name ? { id, hash, status, name } : { id, hash, status });
  }
  return { codes };
}

/** Статус кода по его хэшу: 'open' | 'block' | null (кода нет в списке). */
export function findAccessStatus(hash, codes = []) {
  if (typeof hash !== 'string') return null;
  const entry = codes.find((c) => c.hash === hash);
  return entry ? entry.status : null;
}

/** Имя для приветствия по хэшу кода ('' если имени нет). */
export function findAccessName(hash, codes = []) {
  if (typeof hash !== 'string') return '';
  const entry = codes.find((c) => c.hash === hash);
  return entry && typeof entry.name === 'string' ? entry.name : '';
}

/**
 * Проверяет введённый код по списку из access.json. Регистр, дефисы и пробелы не важны.
 * Статусы: 'ok' | 'blocked' | 'invalid' | 'empty'.
 */
export function verifyAccessCode(input, codes = []) {
  const code = normalizeCode(input);
  if (!code) return { status: 'empty', hash: null, id: null };
  if (code.length !== CODE_LENGTH) return { status: 'invalid', hash: null, id: null };
  const hash = hashCode(code);
  const entry = codes.find((c) => c.hash === hash);
  if (!entry) return { status: 'invalid', hash: null, id: null };
  if (entry.status !== ACCESS_OPEN) return { status: 'blocked', hash, id: entry.id };
  return { status: 'ok', hash, id: entry.id };
}
