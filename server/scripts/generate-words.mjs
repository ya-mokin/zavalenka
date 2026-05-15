/**
 * Пересобирает server/src/words/words.json из списка danakt/russian-words (UTF-8 после iconv).
 * Требуется: curl, iconv. Запуск: node server/scripts/generate-words.mjs
 */
import { writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = join(__dirname, '../src/words/words.json');

const curl = spawnSync(
  'bash',
  [
    '-lc',
    `curl -fsSL "https://raw.githubusercontent.com/danakt/russian-words/master/russian.txt" | iconv -f WINDOWS-1251 -t UTF-8 | awk 'length>=10 && length<=18' | awk 'NR%120==7' | head -n 520`,
  ],
  { encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 },
);

if (curl.status !== 0) {
  console.error(curl.stderr || curl.stdout);
  process.exit(1);
}

const lines = curl.stdout.trim().split(/\n/).filter(Boolean);
const templates = [
  () =>
    'редк., книжн. редко употребимое слово; в словарях часто помечается как низкочастотная лексема, связанная с узким кругом ситуаций.',
  () =>
    'устар., обл. устаревшее или ограниченно территориальное употребление; значение обычно уточняется по контексту и сопутствующим синонимам.',
  () =>
    'спец., книжн. терминологическое или книжное значение, неочевидное без словарного комментария.',
];
const buckets = ['easy', 'medium', 'hard'];
const out = lines.map((word, i) => ({
  word,
  rawDefinition: templates[i % templates.length](),
  rankBucket: buckets[i % buckets.length],
}));

writeFileSync(outPath, JSON.stringify(out));
console.log('Wrote', out.length, 'entries to', outPath);
