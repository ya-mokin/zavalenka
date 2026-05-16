import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import type { PublicGameSnapshot } from '@zavalinka/shared';
import { createSocket } from '../api/socket';
import { PrimaryButton } from '../components/PrimaryButton';
import { hostStorageKey } from '../config';
import { useCountdown } from '../hooks/useCountdown';
import { useGameStore } from '../store/useGameStore';
import { copyText, formatMs, getCurrentRound, teamsSortedWithPlace } from '../utils/game';

function Scoreboard({ snapshot }: { snapshot: PublicGameSnapshot }) {
  const rows = teamsSortedWithPlace(snapshot.teams);
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-900/80 text-slate-400">
          <tr>
            <th className="px-3 py-2">#</th>
            <th className="px-3 py-2">Команда</th>
            <th className="px-3 py-2 text-right">Очки</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} className="border-t border-slate-800">
              <td className="px-3 py-2 text-slate-500">{t.place}</td>
              <td className="px-3 py-2">
                <span className="mr-2 inline-block h-2 w-2 rounded-full align-middle" style={{ background: t.color }} />
                {t.name}
              </td>
              <td className="px-3 py-2 text-right font-semibold">{t.score}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HostPage() {
  const { roomCode = '' } = useParams();
  const navigate = useNavigate();
  const snapshot = useGameStore((s) => s.snapshot);
  const setSnapshot = useGameStore((s) => s.setSnapshot);
  const setSocket = useGameStore((s) => s.setSocket);
  const [showTruth, setShowTruth] = useState(false);
  const [copied, setCopied] = useState(false);

  const joinLink = useMemo(
    () => `${window.location.origin.replace(/\/$/, '')}/join/${roomCode}`,
    [roomCode],
  );

  useEffect(() => {
    const token = localStorage.getItem(hostStorageKey(roomCode));
    if (!token) {
      navigate('/');
      return;
    }
    const socket = createSocket({ roomCode, hostToken: token });
    setSocket(socket);
    socket.on('state:update', (s: PublicGameSnapshot) => setSnapshot(s));
    socket.connect();
    return () => {
      socket.disconnect();
      setSocket(null);
      setSnapshot(null);
    };
  }, [navigate, roomCode, setSnapshot, setSocket]);

  const round = getCurrentRound(snapshot);
  const timer = useCountdown(round?.phaseDeadline ?? null);

  if (!snapshot) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-slate-400">
        Подключение к комнате {roomCode}…
      </div>
    );
  }

  const emitAck = (event: string, payload?: unknown) =>
    new Promise<{ ok?: boolean; error?: string }>((resolve) => {
      const s = useGameStore.getState().socket;
      s?.emit(event, payload ?? {}, (r: unknown) => resolve(r as { ok?: boolean; error?: string }));
    });

  const endGame = async () => {
    const r = await emitAck('host:endGame');
    if (r?.ok === false) alert(r.error ?? 'Не удалось завершить');
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-500">Ведущий</div>
          <h1 className="text-3xl font-bold text-white">Комната {snapshot.roomCode}</h1>
          {snapshot.paused && <div className="mt-2 text-amber-300">Пауза</div>}
        </div>
        <div className="flex flex-wrap gap-2">
          <PrimaryButton variant="ghost" onClick={() => void emitAck('host:pause')}>
            {snapshot.paused ? 'Снять паузу' : 'Пауза'}
          </PrimaryButton>
          {snapshot.status !== 'GAME_OVER' && (
            <PrimaryButton variant="danger" onClick={() => void endGame()}>
              Завершить игру
            </PrimaryButton>
          )}
        </div>
      </header>

      <section className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <div className="text-sm font-semibold text-slate-200">Приглашение</div>
          <div className="flex justify-center rounded-xl bg-white p-3">
            <QRCodeSVG value={joinLink} size={200} />
          </div>
          <div className="break-all text-xs text-slate-400">{joinLink}</div>
          <PrimaryButton
            className="w-full"
            onClick={async () => {
              const ok = await copyText(joinLink);
              if (ok) {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } else {
                alert('Не удалось скопировать. Выделите ссылку выше и скопируйте вручную (Ctrl/Cmd+C).');
              }
            }}
          >
            {copied ? 'Скопировано' : 'Скопировать ссылку'}
          </PrimaryButton>
          <div className="text-center text-2xl font-mono font-bold tracking-widest text-white">{snapshot.roomCode}</div>
        </div>

        <div className="space-y-6">
          {snapshot.status === 'LOBBY' && (
            <LobbyHost
              snapshot={snapshot}
              emitAck={emitAck}
              onRemove={(id) => void emitAck('host:removeTeam', { teamId: id })}
            />
          )}

          {snapshot.status === 'ROUND_INPUT' && round && (
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-slate-400">Раунд {round.roundNumber}</div>
                <div className="text-lg font-mono text-indigo-200">{formatMs(timer)}</div>
              </div>
              <div className="text-center text-5xl font-extrabold tracking-tight text-white">{round.word}</div>
              <div>
                <PrimaryButton variant="ghost" className="w-full" onClick={() => setShowTruth((v) => !v)}>
                  {showTruth ? 'Скрыть настоящее определение' : 'Показать настоящее определение'}
                </PrimaryButton>
                {showTruth && (
                  <p className="mt-3 rounded-xl border border-emerald-900/60 bg-emerald-950/40 p-4 text-lg leading-relaxed text-emerald-100">
                    {round.trueDefinition}
                  </p>
                )}
              </div>
              <div className="text-sm text-slate-300">
                <div className="font-semibold text-slate-200">Статус команд</div>
                <ul className="mt-2 space-y-1">
                  {snapshot.teams.map((t) => {
                    const sub = round.submissions.find((s) => s.teamId === t.id);
                    return (
                      <li key={t.id} className="flex items-center justify-between">
                        <span>
                          <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: t.color }} />
                          {t.name}
                        </span>
                        <span>{sub?.submitted ? '✓' : '…'}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div className="flex flex-wrap gap-2">
                <PrimaryButton variant="danger" onClick={() => void emitAck('host:skipWord')}>
                  Пропустить слово
                </PrimaryButton>
                <PrimaryButton onClick={() => void emitAck('round:goVote')}>Перейти к голосованию</PrimaryButton>
              </div>
            </div>
          )}

          {snapshot.status === 'ROUND_VOTING' && round && (
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-3xl font-bold text-white">{round.word}</div>
                <div className="text-lg font-mono text-indigo-200">{formatMs(timer)}</div>
              </div>
              <ol className="list-decimal space-y-3 pl-5 text-slate-100 marker:text-slate-400">
                {(round.shuffledDefinitions ?? []).map((d) => (
                  <li key={String(d.id)} className="pl-1">
                    {d.text}
                  </li>
                ))}
              </ol>
              <div className="text-sm text-slate-300">
                Голоса:{' '}
                {snapshot.teams.map((t) => {
                  const v = round.votes.find((x) => x.teamId === t.id);
                  return (
                    <span key={t.id} className="mr-3">
                      {t.name}: {v?.voted ? '✓' : '…'}
                    </span>
                  );
                })}
              </div>
              <PrimaryButton onClick={() => void emitAck('round:showResults')}>Показать результаты</PrimaryButton>
            </div>
          )}

          {snapshot.status === 'ROUND_RESULTS' && round && (
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
              <div className="text-sm text-slate-400">Раунд {round.roundNumber} — результаты</div>
              <div className="text-3xl font-bold text-white">{round.word}</div>
              <ul className="space-y-3">
                {(round.resultDefinitions ?? []).map((d) => (
                  <li
                    key={String(d.id)}
                    className={`rounded-xl border p-4 ${d.isTrue ? 'border-emerald-600 bg-emerald-950/30' : 'border-slate-800 bg-slate-950/40'}`}
                  >
                    <div className="text-xs uppercase text-slate-500">{d.isTrue ? 'Правда' : 'Подделка'}</div>
                    <div className="mt-1 text-lg">{d.text}</div>
                    <div className="mt-2 text-sm text-slate-400">
                      Автор:{' '}
                      {d.isTrue ? 'словарь' : snapshot.teams.find((t) => t.id === d.authorTeamId)?.name ?? '—'}
                    </div>
                    <div className="mt-2 text-sm text-slate-300">
                      Голосов: {d.votes.length} — {d.votes.map((v) => v.teamName).join(', ') || '—'}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="text-sm text-slate-300">
                Очки за раунд:
                <ul className="mt-1">
                  {snapshot.teams.map((t) => (
                    <li key={t.id}>
                      {t.name}: +{round.scoreDelta[t.id] ?? 0}
                    </li>
                  ))}
                </ul>
              </div>
              <Scoreboard snapshot={snapshot} />
              <PrimaryButton onClick={() => void emitAck('round:next')}>Следующий раунд</PrimaryButton>
            </div>
          )}

          {snapshot.status === 'GAME_OVER' && (
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
              <h2 className="text-2xl font-bold text-white">Игра окончена</h2>
              <TopThree snapshot={snapshot} />
              <Scoreboard snapshot={snapshot} />
              <PrimaryButton onClick={() => navigate('/')}>Новая игра</PrimaryButton>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function TopThree({ snapshot }: { snapshot: PublicGameSnapshot }) {
  const top = teamsSortedWithPlace(snapshot.teams).slice(0, 3);
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {top.map((t) => (
        <div
          key={t.id}
          className={`rounded-2xl border p-4 ${t.place === 1 ? 'border-amber-500/60 bg-amber-500/10' : 'border-slate-800 bg-slate-950/40'}`}
        >
          <div className="text-xs text-slate-400">{t.place} место</div>
          <div className="mt-1 text-lg font-semibold text-white">{t.name}</div>
          <div className="text-2xl font-bold text-indigo-200">{t.score}</div>
        </div>
      ))}
    </div>
  );
}

function LobbyHost({
  snapshot,
  emitAck,
  onRemove,
}: {
  snapshot: PublicGameSnapshot;
  emitAck: (e: string, p?: unknown) => Promise<{ ok?: boolean; error?: string }>;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Лобби</h2>
          <p className="mt-1 text-xs text-slate-500">
            {snapshot.settings.wordSource === 'custom'
              ? `Слова: свой список (${snapshot.settings.customWordPool?.length ?? 0})`
              : 'Слова: случайные из словаря'}
          </p>
        </div>
        <PrimaryButton
          disabled={snapshot.teams.length < 2}
          onClick={() => void emitAck('game:start')}
        >
          Начать игру
        </PrimaryButton>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="text-slate-400">Ввод (сек)</span>
          <input
            type="number"
            className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
            defaultValue={snapshot.settings.inputSeconds}
            onBlur={(e) => void emitAck('settings:update', { inputSeconds: Number(e.target.value) })}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-slate-400">Голосование (сек)</span>
          <input
            type="number"
            className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
            defaultValue={snapshot.settings.voteSeconds}
            onBlur={(e) => void emitAck('settings:update', { voteSeconds: Number(e.target.value) })}
          />
        </label>
        <label className="grid gap-1 text-sm md:col-span-2">
          <span className="text-slate-400">Раундов (0 — только вручную)</span>
          <input
            type="number"
            className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
            defaultValue={snapshot.settings.maxRounds}
            onBlur={(e) => void emitAck('settings:update', { maxRounds: Number(e.target.value) })}
          />
        </label>
      </div>
      <ul className="space-y-2">
        {snapshot.teams.map((t) => (
          <li key={t.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2">
            <div>
              <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: t.color }} />
              <span className="font-semibold">{t.name}</span>
              <span className="text-slate-500"> — {t.captainName}</span>
              {t.members.length > 0 && (
                <div className="text-xs text-slate-500">Состав: {t.members.join(', ')}</div>
              )}
            </div>
            <PrimaryButton variant="ghost" className="text-xs" onClick={() => onRemove(t.id)}>
              Удалить
            </PrimaryButton>
          </li>
        ))}
      </ul>
    </div>
  );
}
