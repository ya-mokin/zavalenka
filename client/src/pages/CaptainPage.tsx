import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { PublicGameSnapshot } from '@zavalinka/shared';
import { createSocket } from '../api/socket';
import { FortuneWheelOverlay, type FortuneSegment } from '../components/FortuneWheelOverlay';
import { PrimaryButton } from '../components/PrimaryButton';
import { captainStorageKey } from '../config';
import { useCountdown } from '../hooks/useCountdown';
import { useGameStore } from '../store/useGameStore';
import { formatMs, getCurrentRound, teamsSortedWithPlace } from '../utils/game';

type CaptainAuth = { teamId: string; captainToken: string };

export function CaptainPage() {
  const { roomCode = '' } = useParams();
  const navigate = useNavigate();
  const snapshot = useGameStore((s) => s.snapshot);
  const setSnapshot = useGameStore((s) => s.setSnapshot);
  const setSocket = useGameStore((s) => s.setSocket);
  const [auth, setAuth] = useState<CaptainAuth | null>(null);
  const [defText, setDefText] = useState('');
  /** После отправки поле скрыто; textarea снова показывается по «Редактировать». */
  const [defEditing, setDefEditing] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [fortune, setFortune] = useState<{ winnerId: string; segments: FortuneSegment[] } | null>(null);
  /** Блок «Мне повезёт» на время round:vote, пока не пришёл ack. */
  const [luckSubmitting, setLuckSubmitting] = useState(false);

  useEffect(() => {
    const raw = localStorage.getItem(captainStorageKey(roomCode));
    if (!raw) {
      navigate(`/join/${roomCode}`);
      return;
    }
    let a: CaptainAuth;
    try {
      a = JSON.parse(raw) as CaptainAuth;
    } catch {
      navigate(`/join/${roomCode}`);
      return;
    }
    setAuth(a);
    const socket = createSocket({ roomCode, captainToken: a.captainToken });
    setSocket(socket);
    socket.on('state:update', (s: PublicGameSnapshot) => setSnapshot(s));
    socket.connect();
    return () => {
      socket.disconnect();
      setSocket(null);
      setSnapshot(null);
    };
  }, [navigate, roomCode, setSnapshot, setSocket]);

  useEffect(() => {
    setPick(null);
    setFortune(null);
    setLuckSubmitting(false);
    setDefEditing(false);
    if (snapshot?.status === 'ROUND_INPUT') setDefText('');
  }, [snapshot?.status, snapshot?.currentRound]);

  const round = getCurrentRound(snapshot);
  const timer = useCountdown(round?.phaseDeadline ?? null);

  const myTeam = useMemo(() => {
    if (!snapshot || !auth) return null;
    return snapshot.teams.find((t) => t.id === auth.teamId) ?? null;
  }, [auth, snapshot]);

  const emitAck = (event: string, payload?: unknown) =>
    new Promise<{ ok?: boolean; error?: string }>((resolve) => {
      const s = useGameStore.getState().socket;
      if (!s) {
        resolve({ ok: false, error: 'Нет соединения' });
        return;
      }
      s.emit(event, payload ?? {}, (r: unknown) =>
        resolve((r as { ok?: boolean; error?: string } | undefined) ?? { ok: false, error: 'Нет ответа сервера' }),
      );
    });

  if (!auth) {
    return <div className="flex min-h-dvh items-center justify-center text-slate-400">Загрузка…</div>;
  }

  if (!snapshot) {
    return <div className="flex min-h-dvh items-center justify-center text-slate-400">Подключение…</div>;
  }

  const sendDef = async () => {
    const r = await emitAck('round:submitDefinition', { teamId: auth.teamId, text: defText });
    if (r?.ok === false) {
      alert(r.error ?? 'Ошибка');
      return;
    }
    if (r?.ok === true) setDefEditing(false);
  };

  const sendVote = async () => {
    if (!pick) return;
    const r = await emitAck('round:vote', { teamId: auth.teamId, definitionId: pick });
    if (r?.ok === false) alert(r.error ?? 'Ошибка');
  };

  const sendVoteById = async (definitionId: string): Promise<boolean> => {
    const r = await emitAck('round:vote', { teamId: auth.teamId, definitionId });
    if (r?.ok !== true) {
      alert(r?.error ?? 'Ошибка');
      return false;
    }
    setPick(definitionId);
    return true;
  };

  const leave = async () => {
    const r = await emitAck('captain:leave');
    if (r?.ok === false) {
      alert(r.error ?? 'Ошибка');
      return;
    }
    localStorage.removeItem(captainStorageKey(roomCode));
    navigate(`/join/${roomCode}`);
  };

  const defSubmitted =
    snapshot.status === 'ROUND_INPUT' && round
      ? !!round.submissions.find((s) => s.teamId === auth.teamId)?.submitted
      : false;
  const showDefinitionEditor = snapshot.status === 'ROUND_INPUT' && round && (!defSubmitted || defEditing);

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-5 px-4 py-8 pb-16">
      <header className="space-y-1">
        <div className="text-xs uppercase text-slate-500">Капитан</div>
        <h1 className="text-2xl font-bold text-white">{myTeam?.name ?? 'Команда'}</h1>
        {myTeam && (
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <span className="inline-block h-2 w-8 rounded-full" style={{ background: myTeam.color }} />
            <span>{myTeam.captainName}</span>
          </div>
        )}
      </header>

      {snapshot.status === 'LOBBY' && (
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <div className="text-slate-200">Ожидание начала игры…</div>
          {myTeam?.members && myTeam.members.length > 0 && (
            <div className="text-sm text-slate-400">Состав: {myTeam.members.join(', ')}</div>
          )}
          <div className="text-sm text-slate-400">Другие команды</div>
          <ul className="space-y-2">
            {snapshot.teams
              .filter((t) => t.id !== auth.teamId)
              .map((t) => (
                <li key={t.id} className="flex items-center gap-2 text-sm">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: t.color }} />
                  {t.name}
                </li>
              ))}
          </ul>
          <PrimaryButton variant="ghost" className="w-full" onClick={() => void leave()}>
            Покинуть игру
          </PrimaryButton>
        </section>
      )}

      {snapshot.status === 'ROUND_INPUT' && round && (
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <div className="flex items-center justify-between">
            <div className="text-sm text-slate-400">Раунд {round.roundNumber}</div>
            <div className="font-mono text-indigo-200">{formatMs(timer)}</div>
          </div>
          <div className="text-center text-4xl font-extrabold text-white">{round.word}</div>
          {showDefinitionEditor ? (
            <label className="grid gap-2 text-sm">
              <span className="text-slate-400">Ваше ложное определение</span>
              <textarea
                value={defText}
                maxLength={280}
                onChange={(e) => setDefText(e.target.value)}
                rows={5}
                className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-base"
              />
              <span className="text-right text-xs text-slate-500">{defText.length}/280</span>
            </label>
          ) : null}
          {showDefinitionEditor ? (
            <PrimaryButton className="w-full" disabled={!defText.trim()} onClick={() => void sendDef()}>
              Отправить
            </PrimaryButton>
          ) : (
            <PrimaryButton className="w-full" variant="ghost" onClick={() => setDefEditing(true)}>
              Редактировать
            </PrimaryButton>
          )}
          {defSubmitted && (
            <div className="text-sm text-emerald-300">
              Определение принято. Можно изменить до конца таймера.
            </div>
          )}
        </section>
      )}

      {snapshot.status === 'ROUND_VOTING' && round && (() => {
        const defs = round.shuffledDefinitions ?? [];
        /** Сервер не принимает голос за свою подделку (`sub_<teamId>`). */
        const ownSubmissionId = `sub_${auth.teamId}`;
        const voteableDefs = defs.filter((d) => String(d.id) !== ownSubmissionId);
        const voted = !!round.votes.find((v) => v.teamId === auth.teamId)?.voted;
        const deadline = round.phaseDeadline;
        const wheelLocked = !!fortune || voted || luckSubmitting;
        const segments: FortuneSegment[] = voteableDefs.map((d) => ({
          id: String(d.id),
          displayIndex: d.displayIndex,
        }));
        return (
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          {fortune && deadline ? (
            <FortuneWheelOverlay
              segments={fortune.segments}
              winnerId={fortune.winnerId}
              phaseDeadline={deadline}
              onDone={() => setFortune(null)}
            />
          ) : null}
          <div className="flex items-center justify-between">
            <div className="text-3xl font-bold text-white">{round.word}</div>
            <div className="font-mono text-indigo-200">{formatMs(timer)}</div>
          </div>
          <div className="grid gap-2">
            {defs.map((d) => {
              const isOwnFake = String(d.id) === ownSubmissionId;
              return (
              <label
                key={String(d.id)}
                className={`flex gap-3 rounded-xl border p-3 ${
                  isOwnFake ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
                } ${
                  pick === String(d.id) ? 'border-indigo-500 bg-indigo-500/10' : 'border-slate-800 bg-slate-950/40'
                } ${wheelLocked ? 'pointer-events-none opacity-50' : ''}`}
              >
                <input
                  type="radio"
                  className="mt-1"
                  name="vote"
                  disabled={wheelLocked || isOwnFake}
                  checked={pick === String(d.id)}
                  onChange={() => setPick(String(d.id))}
                />
                <div>
                  <div className="text-xs text-slate-500">{d.displayIndex}</div>
                  <div className="text-base leading-snug text-slate-100">{d.text}</div>
                </div>
              </label>
            );
            })}
          </div>
          <PrimaryButton
            variant="ghost"
            className="w-full"
            disabled={wheelLocked || voteableDefs.length === 0 || deadline == null}
            onClick={() => {
              void (async () => {
                if (!voteableDefs.length || deadline == null) return;
                const choice = voteableDefs[Math.floor(Math.random() * voteableDefs.length)]!;
                setLuckSubmitting(true);
                try {
                  const ok = await sendVoteById(String(choice.id));
                  if (!ok) return;
                  setFortune({ winnerId: String(choice.id), segments });
                } finally {
                  setLuckSubmitting(false);
                }
              })();
            }}
          >
            Мне повезёт
          </PrimaryButton>
          <PrimaryButton className="w-full" disabled={!pick || wheelLocked} onClick={() => void sendVote()}>
            Проголосовать
          </PrimaryButton>
          {voted && (
            <div className="text-sm text-emerald-300">Голос учтён. Можно изменить до конца таймера.</div>
          )}
        </section>
        );
      })()}

      {snapshot.status === 'ROUND_RESULTS' && round && (
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <div className="text-sm text-slate-400">Результаты раунда {round.roundNumber}</div>
          <div className="text-2xl font-bold text-white">{round.word}</div>
          <ul className="space-y-2">
            {(round.resultDefinitions ?? []).map((d) => {
              const myVoteHere = d.votes.some((v) => v.teamId === auth.teamId);
              return (
                <li
                  key={String(d.id)}
                  className={`rounded-xl border p-3 text-sm ${
                    d.isTrue ? 'border-emerald-700 bg-emerald-950/30' : 'border-slate-800 bg-slate-950/40'
                  } ${myVoteHere ? 'ring-2 ring-indigo-400 ring-offset-2 ring-offset-slate-950' : ''}`}
                >
                  {myVoteHere && (
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-indigo-300">Ваш выбор</div>
                  )}
                  <div className="text-xs text-slate-500">{d.isTrue ? 'Правда' : 'Подделка'}</div>
                  <div className="mt-1 text-base">{d.text}</div>
                  <div className="mt-1 text-xs text-slate-500">Голосов: {d.votes.length}</div>
                </li>
              );
            })}
          </ul>
          <div className="text-sm text-slate-300">
            Ваши очки за раунд: +{round.scoreDelta[auth.teamId] ?? 0}
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <tbody>
                {teamsSortedWithPlace(snapshot.teams).map((t) => (
                    <tr key={t.id} className="border-t border-slate-800">
                      <td className="px-2 py-1 text-slate-500">{t.place}</td>
                      <td className="px-2 py-1">{t.name}</td>
                      <td className="px-2 py-1 text-right font-semibold">{t.score}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {snapshot.status === 'GAME_OVER' && (
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <h2 className="text-xl font-bold text-white">Итоги</h2>
          {myTeam && (
            <div className="text-lg text-slate-200">
              Ваш счёт: <span className="font-bold text-indigo-200">{myTeam.score}</span>
            </div>
          )}
          <div className="overflow-hidden rounded-xl border border-slate-800">
            <table className="w-full text-left text-sm">
              <tbody>
                {teamsSortedWithPlace(snapshot.teams).map((t) => (
                    <tr key={t.id} className="border-t border-slate-800">
                      <td className="px-3 py-2 text-slate-500">{t.place}</td>
                      <td className="px-3 py-2">{t.name}</td>
                      <td className="px-3 py-2 text-right font-semibold">{t.score}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <PrimaryButton className="w-full" onClick={() => navigate('/')}>
            Новая игра
          </PrimaryButton>
        </section>
      )}
    </div>
  );
}
