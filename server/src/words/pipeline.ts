import type { CustomWordEntry, DictionaryDifficulty, GameSettings } from '@zavalinka/shared';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { llmRewrite } from '../llm/rewrite.js';

export type DictionaryEntry = {
  word: string;
  rawDefinition: string;
  tags?: string[];
  rankBucket?: 'easy' | 'medium' | 'hard';
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

let cached: DictionaryEntry[] | null = null;

function loadDictionary(): DictionaryEntry[] {
  if (cached) return cached;
  const path = join(__dirname, 'words.json');
  const raw = readFileSync(path, 'utf-8');
  cached = JSON.parse(raw) as DictionaryEntry[];
  return cached;
}

export function dictionaryLookup(word: string): DictionaryEntry | undefined {
  return loadDictionary().find((e) => e.word.toLowerCase() === word.toLowerCase());
}

export function pickRandomWord(
  difficulty: DictionaryDifficulty,
  exclude: Set<string>,
): DictionaryEntry {
  const all = loadDictionary().filter((e) => {
    if (exclude.has(e.word.toLowerCase())) return false;
    const b = e.rankBucket ?? 'medium';
    if (difficulty === 'easy') return b === 'easy' || b === 'medium';
    if (difficulty === 'hard') return b === 'hard' || b === 'medium';
    return true;
  });
  const pool = all.length ? all : loadDictionary().filter((e) => !exclude.has(e.word.toLowerCase()));
  const pick = pool[Math.floor(Math.random() * pool.length)];
  if (!pick) {
    return { word: 'неологизм', rawDefinition: 'редк. новое или искусственно созданное слово.' };
  }
  return pick;
}

const MAX_CUSTOM_WORD_LEN = 64;
const MAX_CUSTOM_DEF_LEN = 1200;
const MAX_CUSTOM_POOL = 200;

/** Нормализация списка своих слов; пустые определения отбрасываются. */
export function normalizeCustomWordPool(raw: CustomWordEntry[] | undefined): CustomWordEntry[] {
  if (!raw?.length) return [];
  const seen = new Set<string>();
  const out: CustomWordEntry[] = [];
  for (const row of raw) {
    const word = row.word.trim().slice(0, MAX_CUSTOM_WORD_LEN);
    const definition = row.definition.trim().slice(0, MAX_CUSTOM_DEF_LEN);
    if (!word || !definition) continue;
    const k = word.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ word, definition });
    if (out.length >= MAX_CUSTOM_POOL) break;
  }
  return out;
}

/** Слово для раунда: встроенный словарь или свой список. */
export function pickWordForRound(settings: GameSettings, used: Set<string>): DictionaryEntry {
  const mode = settings.wordSource ?? 'random';
  if (mode !== 'custom') {
    return pickRandomWord(settings.difficulty, used);
  }
  const pool = normalizeCustomWordPool(settings.customWordPool);
  if (!pool.length) {
    return pickRandomWord(settings.difficulty, used);
  }
  const available = pool.filter((e) => !used.has(e.word.toLowerCase()));
  const pickList = available.length ? available : pool;
  const entry = pickList[Math.floor(Math.random() * pickList.length)]!;
  return { word: entry.word, rawDefinition: entry.definition };
}

/** Удаление помет, «см.», этимологии в скобках, лишних пробелов. */
export function textCleanup(raw: string): string {
  let s = raw.replace(/\s+/g, ' ').trim();
  s = s.replace(/^(редк\.|устар\.|книжн\.|обл\.|диал\.|спец\.|перен\.|о\s+ком-л\.|о\s+чём-л\.)\s*/gi, '');
  s = s.replace(/\s*см\.\s*[^.;]+/gi, '');
  s = s.replace(/\s*также\s+[^.;]+/gi, '');
  s = s.replace(/\[[^\]]*\]/g, '');
  s = s.replace(/\([^)]*лат\.[^)]*\)/gi, '');
  s = s.replace(/\s*;\s*/g, '. ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

export async function prepareDefinitionPipeline(
  word: string,
  rawDefinition: string,
): Promise<{ rawDefinition: string; cleaned: string; trueDefinition: string }> {
  const cleaned = textCleanup(rawDefinition);
  const trueDefinition = await llmRewrite(word, cleaned);
  return { rawDefinition, cleaned, trueDefinition };
}
