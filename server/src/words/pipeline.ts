import type { DictionaryDifficulty } from '@zavalinka/shared';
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
