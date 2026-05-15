import type { PublicGameSnapshot } from '@zavalinka/shared';

export function getCurrentRound(s: PublicGameSnapshot | null) {
  if (!s?.rounds?.length) return null;
  return s.rounds[s.rounds.length - 1];
}

export function formatMs(ms: number | null): string {
  if (ms === null) return '—';
  const sec = Math.ceil(ms / 1000);
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
