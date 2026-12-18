// Переносит имена для приветствия из локального КОДЫ.txt в access.json (только имя, без фамилии).
// Запуск: node tools/sync-names.mjs
// Сами коды и фамилии остаются только в КОДЫ.txt (он в .gitignore и не публикуется).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { firstNameFromNote } from '../js/codes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ACCESS_JSON = path.join(ROOT, 'access.json');
const CODES_TXT = path.join(ROOT, 'КОДЫ.txt');

if (!fs.existsSync(ACCESS_JSON)) {
  console.error('Не найден access.json');
  process.exit(1);
}
if (!fs.existsSync(CODES_TXT)) {
  console.error('Не найден КОДЫ.txt (локальный файл с кодами и именами)');
  process.exit(1);
}

let data;
try {
  data = JSON.parse(fs.readFileSync(ACCESS_JSON, 'utf8'));
} catch {
  console.error('access.json содержит некорректный JSON — исправьте файл и повторите');
  process.exit(1);
}
if (!data || typeof data !== 'object' || !Array.isArray(data.codes)) {
  console.error('В access.json не найден массив "codes"');
  process.exit(1);
}

const namesById = new Map();
for (const line of fs.readFileSync(CODES_TXT, 'utf8').split(/\r?\n/)) {
  // Формат строки: "  1. XXXX-XXXX-XXXX   — кому: Имя Фамилия"
  const m = line.match(/^\s*(\d+)\.\s+.*?—\s*кому:\s*(.*)$/u);
  if (!m) continue;
  const id = Number.parseInt(m[1], 10);
  if (!Number.isInteger(id)) continue;
  const name = firstNameFromNote(m[2]);
  if (name) namesById.set(id, name);
  else namesById.delete(id);
}

let named = 0;
let unnamed = 0;
for (const entry of data.codes) {
  if (!entry || typeof entry !== 'object') continue;
  const name = namesById.get(entry.id) || '';
  if (name) {
    entry.name = name;
    named += 1;
  } else {
    delete entry.name;
    unnamed += 1;
  }
}

fs.writeFileSync(ACCESS_JSON, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(`Имена перенесены в access.json: с именем ${named}, без имени ${unnamed}.`);
console.log('Коды и фамилии в access.json не попадают.');
