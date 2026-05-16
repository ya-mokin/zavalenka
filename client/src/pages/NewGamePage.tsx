import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CustomWordEntry, DictionaryDifficulty, GameSettings, WordSourceMode } from '@zavalinka/shared';
import { createSocket, emitCreateGame } from '../api/socket';
import { PrimaryButton } from '../components/PrimaryButton';
import { hostStorageKey } from '../config';

export function NewGamePage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [settings, setSettings] = useState<GameSettings>({
    inputSeconds: 90,
    voteSeconds: 45,
    difficulty: 'medium',
    maxRounds: 3,
    wordSource: 'random',
    customWordPool: [],
  });
  /** Режим «свой список»: по одной строке на слово и на определение (строки сопоставляются по номеру). */
  const [customWordsRaw, setCustomWordsRaw] = useState('');
  const [customDefsRaw, setCustomDefsRaw] = useState('');

  const navigateJoin = () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) return;
    navigate(`/join/${code}`);
  };

  const create = async () => {
    const wordSource: WordSourceMode = settings.wordSource ?? 'random';
    let customWordPool: CustomWordEntry[] = [];
    if (wordSource === 'custom') {
      const wordLines = customWordsRaw.split(/\r?\n/).map((l) => l.trim());
      const defLines = customDefsRaw.split(/\r?\n/).map((l) => l.trim());
      const indices: number[] = [];
      for (let i = 0; i < wordLines.length; i++) {
        if (wordLines[i]) indices.push(i);
      }
      if (indices.length === 0) {
        alert('Введите хотя бы одно слово — каждое слово с новой строки.');
        return;
      }
      for (const i of indices) {
        const word = wordLines[i]!;
        const definition = defLines[i] ?? '';
        if (!definition) {
          alert(`Для слова «${word}» (строка ${i + 1}) введите определение в той же строке во втором поле.`);
          return;
        }
        customWordPool.push({ word, definition });
      }
    }

    const payload: GameSettings = {
      ...settings,
      wordSource,
      customWordPool: wordSource === 'custom' ? customWordPool : [],
    };

    setBusy(true);
    const socket = createSocket({});
    await new Promise<void>((r) => {
      socket.once('connect', () => r());
      socket.once('connect_error', () => r());
    });
    try {
      const res = await emitCreateGame(socket, payload);
      if (!('roomCode' in res)) {
        alert('error' in res ? res.error : 'Ошибка создания');
        return;
      }
      localStorage.setItem(hostStorageKey(res.roomCode), res.hostToken);
      socket.disconnect();
      navigate(`/host/${res.roomCode}`);
    } finally {
      setBusy(false);
    }
  };

  const diff = useMemo(
    () =>
      ({
        easy: 'Легко',
        medium: 'Средне',
        hard: 'Сложно',
      }) satisfies Record<DictionaryDifficulty, string>,
    [],
  );

  const wordMode = settings.wordSource ?? 'random';

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight text-white">Завалинка</h1>
        <p className="text-sm text-slate-400">
          Командная игра в блеф: угадайте настоящее словарное определение среди подделок.
        </p>
      </header>

      <PrimaryButton className="w-full py-3 text-base" disabled={busy} onClick={() => void create()}>
        Создать игру
      </PrimaryButton>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
        <div className="text-sm font-semibold text-slate-200">Присоединиться по коду</div>
        <div className="mt-3 flex gap-2">
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="Напр. X7K2M"
            className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm outline-none ring-indigo-500/40 focus:ring-2"
          />
          <PrimaryButton onClick={navigateJoin}>Войти</PrimaryButton>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
        <div className="text-sm font-semibold text-slate-200">Настройки новой игры</div>
        <div className="mt-4 grid gap-4">
          <fieldset className="grid gap-2">
            <legend className="text-sm text-slate-400">Слова для раундов</legend>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
              <input
                type="radio"
                name="wordSource"
                checked={wordMode === 'random'}
                onChange={() => {
                  setCustomWordsRaw('');
                  setCustomDefsRaw('');
                  setSettings((s) => ({ ...s, wordSource: 'random', customWordPool: [] }));
                }}
                className="accent-indigo-500"
              />
              Случайные из встроенного словаря
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
              <input
                type="radio"
                name="wordSource"
                checked={wordMode === 'custom'}
                onChange={() => setSettings((s) => ({ ...s, wordSource: 'custom' }))}
                className="accent-indigo-500"
              />
              Свой список (ввод вручную)
            </label>
          </fieldset>

          {wordMode === 'custom' && (
            <div className="grid gap-4 text-sm">
              <p className="text-slate-400">
                Строки в двух полях идут парами: 1-я строка слова — 1-я строка определения, и т.д. Пустые строки
                в первом поле пропускаются. До 200 пар, слово до 64 символов, определение до 1200.
              </p>
              <label className="grid gap-2">
                <span className="text-slate-300">Слова (по одному в строке)</span>
                <textarea
                  value={customWordsRaw}
                  onChange={(e) => setCustomWordsRaw(e.target.value)}
                  rows={6}
                  placeholder={'абракадабра\nпетрикор'}
                  className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-sm"
                />
              </label>
              <label className="grid gap-2">
                <span className="text-slate-300">Словарные определения (те же номера строк)</span>
                <textarea
                  value={customDefsRaw}
                  onChange={(e) => setCustomDefsRaw(e.target.value)}
                  rows={6}
                  placeholder={'Набор слов или слогов без смысла; жарг. пустая болтовня.\nЗапах почвы после дождя.'}
                  className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-sm leading-relaxed"
                />
              </label>
            </div>
          )}

          <label className="grid gap-1 text-sm">
            <span className="text-slate-400">
              Сложность словаря{wordMode === 'custom' ? ' (только для случайных слов из файла)' : ''}
            </span>
            <select
              value={settings.difficulty}
              disabled={wordMode === 'custom'}
              onChange={(e) =>
                setSettings((s) => ({ ...s, difficulty: e.target.value as DictionaryDifficulty }))
              }
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {(Object.keys(diff) as DictionaryDifficulty[]).map((k) => (
                <option key={k} value={k}>
                  {diff[k]}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1 text-sm">
            <span className="text-slate-400">Время на ввод (сек)</span>
            <input
              type="number"
              min={20}
              max={600}
              value={settings.inputSeconds}
              onChange={(e) => setSettings((s) => ({ ...s, inputSeconds: Number(e.target.value) }))}
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-400">Время на голосование (сек)</span>
            <input
              type="number"
              min={15}
              max={300}
              value={settings.voteSeconds}
              onChange={(e) => setSettings((s) => ({ ...s, voteSeconds: Number(e.target.value) }))}
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-400">Раундов до финала (0 — только вручную)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={settings.maxRounds}
              onChange={(e) => setSettings((s) => ({ ...s, maxRounds: Number(e.target.value) }))}
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
            />
          </label>
        </div>
      </section>
    </div>
  );
}
