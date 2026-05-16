/**
 * Звук барабана: положите `client/public/audio/baraban_1995_hq.mp3` локально (не в git).
 * Скорость подстраивается под длительность анимации (`playbackRate`).
 */

const base = (import.meta.env as { BASE_URL?: string }).BASE_URL ?? '/';
const src = `${base}audio/baraban_1995_hq.mp3`.replace(/([^:]\/)\/+/g, '$1');

/** `_slowdownMs` оставлен для совместимости с вызовом из колеса (у MP3 одна дорожка). */
export function playWheelDrumRoll(totalDurationMs: number, _slowdownMs: number): () => void {
  if (typeof Audio === 'undefined' || totalDurationMs < 80) {
    return () => {};
  }

  const audio = new Audio(src);
  audio.preload = 'auto';
  audio.volume = 0.88;

  let stopped = false;
  let stopTimer: number | undefined;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (stopTimer !== undefined) window.clearTimeout(stopTimer);
    audio.removeEventListener('loadedmetadata', onMeta);
    audio.pause();
    audio.currentTime = 0;
    audio.removeAttribute('src');
    audio.load();
  };

  const onMeta = () => {
    if (stopped) return;
    const natural = audio.duration;
    const targetSec = Math.max(0.25, totalDurationMs / 1000);
    if (Number.isFinite(natural) && natural > 0.1) {
      let rate = natural / targetSec;
      rate = Math.min(4, Math.max(0.2, rate));
      audio.playbackRate = rate;
    }
    void audio.play().catch(() => {});
  };

  if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
    void Promise.resolve().then(onMeta);
  } else {
    audio.addEventListener('loadedmetadata', onMeta, { once: true });
  }

  stopTimer = window.setTimeout(stop, totalDurationMs + 220);

  return stop;
}
