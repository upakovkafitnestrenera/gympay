// Генерация кодов доступа.
// Запуск: node tools/gen-codes.mjs [количество]   (по умолчанию 10)
// Что делает:
//  1) добавляет в access.json новые записи { id, hash, status: "open" } (хэши SHA-256, сами коды в репозиторий не попадают);
//  2) дописывает сами коды в локальный КОДЫ.txt в корне проекта (он в .gitignore).
// Чтобы имя для приветствия попало в приложение, впишите его после «кому:» в КОДЫ.txt
// и выполните node tools/sync-names.mjs — в access.json попадёт только имя (без фамилии).

import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sha256Hex } from '../js/logic.js';
import { CODE_ALPHABET, CODE_LENGTH, formatCode } from '../js/codes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ACCESS_JSON = path.join(ROOT, 'access.json');
const CODES_TXT = path.join(ROOT, 'КОДЫ.txt');

const count = Math.max(1, Number.parseInt(process.argv[2] || '10', 10) || 10);

let data;
if (fs.existsSync(ACCESS_JSON)) {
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
} else {
  data = { app: 'money', version: 1, codes: [] };
}

const hashes = new Set(
  data.codes.map((c) => (c && typeof c.hash === 'string' ? c.hash.toLowerCase() : '')),
);
let nextId = 0;
for (const c of data.codes) {
  if (c && Number.isInteger(c.id) && c.id > nextId) nextId = c.id;
}
nextId += 1;

const entries = [];
while (entries.length < count) {
  let raw = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) raw += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  const hash = sha256Hex(raw);
  if (hashes.has(hash)) continue;
  hashes.add(hash);
  entries.push({ id: nextId + entries.length, hash, raw });
}

for (const e of entries) data.codes.push({ id: e.id, hash: e.hash, status: 'open' });
fs.writeFileSync(ACCESS_JSON, JSON.stringify(data, null, 2) + '\n', 'utf8');

// Сами коды — только локально, в git не попадают.
const header =
  'КОДЫ ДОСТУПА — приложение «Money»\n' +
  'Один код = одно устройство: после входа код запоминается на устройстве и больше не спрашивается.\n' +
  'Номер строки = id записи в access.json (статус open/block меняется в access.json).\n' +
  'После «кому:» впишите имя (при желании фамилию — для приветствия берётся только имя).\n' +
  'Затем выполните node tools/sync-names.mjs, чтобы имя появилось в access.json.\n' +
  'Храните файл отдельно: коды больше нигде не восстановить.\n';

let prefix;
if (!fs.existsSync(CODES_TXT)) {
  prefix = `${header}\n`;
} else {
  const prev = fs.readFileSync(CODES_TXT, 'utf8');
  prefix = prev.endsWith('\n\n') ? '' : prev.endsWith('\n') ? '\n' : '\n\n';
}

const date = new Date().toLocaleDateString('ru-RU');
const lines = entries
  .map((e) => `  ${String(e.id).padStart(2, ' ')}. ${formatCode(e.raw)}   — кому: `)
  .join('\n');
const batch = `Партия от ${date} — ${count} шт.\n${lines}\n`;
fs.appendFileSync(CODES_TXT, prefix + batch, 'utf8');

console.log(`Добавлено кодов: ${entries.length} (всего в access.json: ${data.codes.length})`);
console.log('Хэши добавлены в access.json');
console.log('Коды записаны в КОДЫ.txt (локально, не коммитится)');
console.log('Если облачная синхронизация уже настроена, обновите её вручную.');
