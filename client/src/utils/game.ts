import type { PublicGameSnapshot } from '@zavalinka/shared';

/** Сортировка по очкам (убыв.), при равенстве очков — одно и то же место (1, 1, 3…). */
export function teamsSortedWithPlace<T extends { id: string; score: number }>(teams: T[]): Array<T & { place: number }> {
  const sorted = [...teams].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.id.localeCompare(b.id);
  });
  let place = 1;
  return sorted.map((t, i) => {
    if (i > 0 && sorted[i - 1]!.score !== t.score) {
      place = i + 1;
    }
    return { ...t, place };
  });
}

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

function copyViaHiddenTextarea(text: string): boolean {
  const el = document.createElement('textarea');
  el.value = text;
  el.setAttribute('readonly', '');
  el.style.position = 'fixed';
  el.style.top = '0';
  el.style.left = '0';
  el.style.opacity = '0';
  el.style.pointerEvents = 'none';
  document.body.appendChild(el);
  el.focus();
  el.select();
  el.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    document.body.removeChild(el);
  }
  return ok;
}

/** Копирование в буфер: Clipboard API в secure context, иначе запасной execCommand (часто нужен по HTTP с LAN/IP). */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // разрешение отклонено или сбой — пробуем fallback
    }
  }
  return copyViaHiddenTextarea(text);
}
