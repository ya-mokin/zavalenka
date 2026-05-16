import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { playWheelDrumRoll } from '../audio/wheelDrumRoll';
import { formatMs } from '../utils/game';

export type FortuneSegment = {
  id: string;
  displayIndex: number;
};

type Props = {
  segments: FortuneSegment[];
  winnerId: string;
  /** Абсолютный дедлайн фазы (epoch ms). Длительность вращения ≈ оставшееся время (ограничено). */
  phaseDeadline: number;
  onDone: () => void;
};

const SLOWDOWN_MS = 4000;

/** Классические цвета сегментов (красный / чёрный / золото), как на колёсах в шоу. */
const CASINO_WEDGE_COLORS = [
  '#c41e3a',
  '#14100c',
  '#d4af37',
  '#9b1c31',
  '#1c1917',
  '#c9a227',
  '#8b2942',
  '#262019',
];

/**
 * Колесо фортуны в стиле казино: золотой обод, безель, ступица, указатель.
 * Замедление — только в последние {SLOWDOWN_MS} мс; до этого равномерный оборот.
 */
export function FortuneWheelOverlay({ segments, winnerId, phaseDeadline, onDone }: Props) {
  const flapGradId = useId().replace(/:/g, '');
  const wheelSpinRef = useRef<HTMLDivElement>(null);
  const [, setCountdownTick] = useState(0);
  const spinStartedAtRef = useRef<number | null>(null);
  const animRef = useRef<Animation | null>(null);
  const fallbackTimersRef = useRef<number[]>([]);

  const winnerIndex = useMemo(() => {
    const i = segments.findIndex((s) => String(s.id) === String(winnerId));
    return i >= 0 ? i : 0;
  }, [segments, winnerId]);

  const n = Math.max(1, segments.length);
  const slice = 360 / n;

  const finalRotation = useMemo(() => {
    const ctr = -90 + winnerIndex * slice + slice / 2;
    const delta = ((-90 - ctr) % 360 + 360) % 360;
    const spins = 5 + Math.floor(Math.random() * 4);
    return spins * 360 + delta;
  }, [winnerIndex, slice]);

  /** Нельзя крутить дольше, чем осталось до дедлайна — иначе round:vote получит «Время вышло». */
  const spinDurationMs = useMemo(() => {
    const left = Math.max(0, phaseDeadline - Date.now());
    const want = Math.min(90_000, Math.max(250, left - 650));
    return Math.min(want, Math.max(200, left - 200));
  }, [phaseDeadline]);

  useLayoutEffect(() => {
    spinStartedAtRef.current = Date.now();
    const el = wheelSpinRef.current;
    if (!el) return;

    el.style.transform = 'rotate(0deg)';

    const T = spinDurationMs;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const stopDrum = reduceMotion ? null : playWheelDrumRoll(T, SLOWDOWN_MS);
    const finalDeg = finalRotation;
    const fastMs = Math.max(0, T - SLOWDOWN_MS);
    const midDeg = T > SLOWDOWN_MS ? (finalDeg * fastMs) / T : 0;

    const clearFallback = () => {
      for (const id of fallbackTimersRef.current) window.clearTimeout(id);
      fallbackTimersRef.current = [];
    };

    const run = () => {
      animRef.current?.cancel();
      clearFallback();
      el.style.transition = 'none';

      if (typeof el.animate === 'function') {
        const keyframes =
          T > SLOWDOWN_MS
            ? [
                { transform: 'rotate(0deg)', easing: 'linear' },
                {
                  transform: `rotate(${midDeg}deg)`,
                  offset: fastMs / T,
                  easing: 'cubic-bezier(0.06, 0.78, 0.14, 1)',
                },
                { transform: `rotate(${finalDeg}deg)` },
              ]
            : [
                { transform: 'rotate(0deg)', easing: 'cubic-bezier(0.08, 0.72, 0.12, 1)' },
                { transform: `rotate(${finalDeg}deg)` },
              ];

        const anim = el.animate(keyframes as Keyframe[], { duration: T, fill: 'forwards' });
        animRef.current = anim;
        return;
      }

      /* Fallback без Web Animations API: два участка transition */
      if (T > SLOWDOWN_MS) {
        requestAnimationFrame(() => {
          el.style.transition = `transform ${fastMs}ms linear`;
          el.style.transform = `rotate(${midDeg}deg)`;
        });
        const t2 = window.setTimeout(() => {
          el.style.transition = `transform ${SLOWDOWN_MS}ms cubic-bezier(0.06, 0.78, 0.14, 1)`;
          el.style.transform = `rotate(${finalDeg}deg)`;
        }, fastMs);
        fallbackTimersRef.current.push(t2);
      } else {
        requestAnimationFrame(() => {
          el.style.transition = `transform ${T}ms cubic-bezier(0.08, 0.72, 0.12, 1)`;
          el.style.transform = `rotate(${finalDeg}deg)`;
        });
      }
    };

    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(run);
    });

    return () => {
      stopDrum?.();
      cancelAnimationFrame(raf);
      animRef.current?.cancel();
      animRef.current = null;
      clearFallback();
    };
  }, [finalRotation, spinDurationMs]);

  useEffect(() => {
    const id = window.setInterval(() => setCountdownTick((x) => x + 1), 250);
    return () => clearInterval(id);
  }, []);

  const spinElapsedMs =
    spinStartedAtRef.current === null ? 0 : Math.max(0, Date.now() - spinStartedAtRef.current);
  const remainingSpinMs = Math.max(0, spinDurationMs - spinElapsedMs);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const t = window.setTimeout(() => {
      onDoneRef.current();
    }, spinDurationMs + 80);
    return () => clearTimeout(t);
  }, [spinDurationMs]);

  const gradient = useMemo(() => {
    const parts: string[] = [];
    for (let i = 0; i < n; i++) {
      const start = i * slice;
      const end = (i + 1) * slice;
      const c = CASINO_WEDGE_COLORS[i % CASINO_WEDGE_COLORS.length];
      parts.push(`${c} ${start}deg ${end}deg`);
    }
    return `conic-gradient(from -90deg, ${parts.join(', ')})`;
  }, [n, slice]);

  const spokeMask = useMemo(() => {
    const line = Math.min(1.8, slice * 0.08);
    const clear = slice - line;
    return `repeating-conic-gradient(from -90deg, transparent 0deg ${clear}deg, rgba(10,6,4,0.92) ${clear}deg ${slice}deg)`;
  }, [slice, n]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-b from-emerald-950/90 via-slate-950/95 to-black/90 p-4 backdrop-blur-sm">
      <div className="flex w-full max-w-md flex-col items-center gap-5 rounded-3xl border border-amber-900/40 bg-gradient-to-b from-slate-900 via-slate-950 to-black p-6 shadow-[0_0_60px_rgba(0,0,0,0.75)] ring-1 ring-amber-500/20">
        <p className="text-center text-sm font-medium tracking-wide text-amber-100/90">
          Колесо фортуны
        </p>

        <div className="relative mx-auto flex w-[min(92vw,20rem)] justify-center md:w-[24rem]">
          <div
            className="pointer-events-none absolute left-1/2 z-30 flex justify-center"
            style={{ top: '-2px', transform: 'translateX(-50%)' }}
          >
            {/* Кончик вниз к ободу (раньше треугольник смотрел вверх). */}
            <svg
              width="44"
              height="52"
              viewBox="0 0 44 52"
              aria-hidden
              className="drop-shadow-[0_6px_8px_rgba(0,0,0,0.85)]"
              style={{ transform: 'rotate(180deg)', transformOrigin: '50% 50%' }}
            >
              <defs>
                <linearGradient id={flapGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fff8dc" />
                  <stop offset="35%" stopColor="#f0c14a" />
                  <stop offset="70%" stopColor="#b8860b" />
                  <stop offset="100%" stopColor="#5c3d0a" />
                </linearGradient>
              </defs>
              <path
                fill={`url(#${flapGradId})`}
                stroke="#2a1a05"
                strokeWidth="1.5"
                d="M22 4 L40 42 Q22 50 4 42 Z"
              />
              <path fill="#3d2914" opacity="0.35" d="M22 12 L34 38 Q22 44 10 38 Z" />
            </svg>
          </div>

          <div
            className="mt-6 rounded-full p-[10px] shadow-[0_20px_50px_rgba(0,0,0,0.75)]"
            style={{
              background: 'linear-gradient(145deg, #fff4c4 0%, #e8b84a 22%, #a56c12 55%, #4a2c08 100%)',
            }}
          >
            <div
              className="rounded-full p-[5px]"
              style={{
                background: 'linear-gradient(180deg, #2a2218 0%, #0c0906 100%)',
                boxShadow: 'inset 0 2px 8px rgba(255,220,160,0.12)',
              }}
            >
              <div
                ref={wheelSpinRef}
                className="relative aspect-square w-[min(78vw,17.5rem)] overflow-hidden rounded-full md:w-[21rem] [--wheel-d:min(78vw,17.5rem)] md:[--wheel-d:21rem]"
                style={{
                  transform: 'rotate(0deg)',
                  boxShadow: 'inset 0 0 0 2px rgba(0,0,0,0.55), inset 0 -18px 40px rgba(0,0,0,0.35)',
                }}
              >
                <div className="absolute inset-0 rounded-full" style={{ background: gradient }} />
                <div className="absolute inset-0 rounded-full" style={{ background: spokeMask }} />
                <div
                  className="pointer-events-none absolute inset-0 rounded-full"
                  style={{
                    boxShadow:
                      'inset 0 0 50px rgba(0,0,0,0.55), inset 0 0 120px rgba(0,0,0,0.25), inset 0 -30px 60px rgba(0,0,0,0.4)',
                  }}
                />

                {segments.map((seg, i) => {
                  const ang = -90 + i * slice + slice / 2;
                  return (
                    <div
                      key={seg.id}
                      className="pointer-events-none absolute left-1/2 top-1/2"
                      style={{
                        width: 0,
                        height: 0,
                        transform: `translate(-50%, -50%) rotate(${ang}deg) translateY(calc(-0.31 * var(--wheel-d)))`,
                      }}
                    >
                      <span
                        className="absolute left-1/2 top-1/2 whitespace-nowrap font-black tabular-nums tracking-tight text-white md:text-3xl"
                        style={{
                          fontSize: n > 8 ? '1.15rem' : '1.35rem',
                          transform: `translate(-50%, -50%) rotate(${-ang}deg)`,
                          textShadow:
                            '0 0 2px #000, 0 2px 4px #000, 0 0 18px rgba(0,0,0,0.9), 0 0 2px #fef3c7',
                        }}
                      >
                        {seg.displayIndex}
                      </span>
                    </div>
                  );
                })}

                <div
                  className="pointer-events-none absolute left-1/2 top-1/2 z-20 h-[19%] w-[19%] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-amber-950/80 shadow-[0_8px_24px_rgba(0,0,0,0.65),inset_0_2px_12px_rgba(255,250,220,0.35)]"
                  style={{
                    background:
                      'radial-gradient(circle at 30% 25%, #fff8e7 0%, #f0c14a 28%, #b8860b 58%, #5c3d0a 100%)',
                  }}
                />
                <div className="pointer-events-none absolute left-1/2 top-1/2 z-[21] h-[7%] w-[7%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-950/90 shadow-inner" />
              </div>
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-slate-400">
          До остановки: <span className="font-mono font-semibold text-amber-100">{formatMs(remainingSpinMs)}</span>
        </p>
      </div>
    </div>
  );
}
