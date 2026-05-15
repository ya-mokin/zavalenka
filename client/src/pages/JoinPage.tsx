import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { createSocket, emitRoomPeek } from '../api/socket';
import { PrimaryButton } from '../components/PrimaryButton';
import { TEAM_COLORS } from '../constants/colors';
import { captainStorageKey } from '../config';

export function JoinPage() {
  const { roomCode = '' } = useParams();
  const navigate = useNavigate();
  const [teamName, setTeamName] = useState('');
  const [captainName, setCaptainName] = useState('');
  const [membersRaw, setMembersRaw] = useState('');
  const [color, setColor] = useState<string>(TEAM_COLORS[0]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [peek, setPeek] = useState<{ status?: string; teams?: { color: string }[] } | null>(null);

  const used = useMemo(() => new Set((peek?.teams ?? []).map((t) => t.color)), [peek]);

  useEffect(() => {
    const socket = createSocket({});
    socket.connect();
    const load = async () => {
      const res = await emitRoomPeek(socket, roomCode);
      if (!res.ok) {
        setError(res.error ?? 'Комната не найдена');
        return;
      }
      if (res.status === 'GAME_OVER') {
        setError('Игра уже завершена');
        return;
      }
      if (res.status !== 'LOBBY') {
        setError('Игра уже идёт');
        return;
      }
      setError(null);
      setPeek({ status: res.status, teams: res.teams });
    };
    void load();
    const id = setInterval(() => void load(), 2500);
    return () => {
      clearInterval(id);
      socket.disconnect();
    };
  }, [roomCode]);

  const join = async () => {
    setBusy(true);
    setError(null);
    const socket = createSocket({});
    await new Promise<void>((r) => {
      socket.once('connect', () => r());
      socket.once('connect_error', () => r());
    });
    const members = membersRaw
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    socket.emit(
      'game:join',
      { roomCode, teamName, captainName, color, members },
      (res: { ok: boolean; teamId?: string; captainToken?: string; error?: string }) => {
        if (!res.ok) {
          setError(res.error ?? 'Не удалось войти');
          setBusy(false);
          socket.disconnect();
          return;
        }
        localStorage.setItem(
          captainStorageKey(roomCode),
          JSON.stringify({ teamId: res.teamId, captainToken: res.captainToken }),
        );
        socket.disconnect();
        navigate(`/captain/${roomCode}`);
      },
    );
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold text-white">Присоединиться</h1>
        <p className="text-sm text-slate-400">
          Комната <span className="font-mono text-slate-200">{roomCode}</span>
        </p>
      </header>

      {error && <div className="rounded-xl border border-rose-900/60 bg-rose-950/40 p-3 text-sm text-rose-100">{error}</div>}

      {!error && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <label className="grid gap-1 text-sm">
            <span className="text-slate-400">Название команды (2–30 символов)</span>
            <input
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-400">Имя капитана</span>
            <input
              value={captainName}
              onChange={(e) => setCaptainName(e.target.value)}
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-400">Состав (необязательно, через запятую или с новой строки)</span>
            <textarea
              value={membersRaw}
              onChange={(e) => setMembersRaw(e.target.value)}
              rows={3}
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
            />
          </label>
          <div className="grid gap-2 text-sm">
            <span className="text-slate-400">Цвет команды</span>
            <div className="flex flex-wrap gap-2">
              {TEAM_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={used.has(c)}
                  onClick={() => setColor(c)}
                  className={`h-10 w-10 rounded-full border-2 ${color === c ? 'border-white' : 'border-transparent'} ${
                    used.has(c) ? 'opacity-30' : ''
                  }`}
                  style={{ background: c }}
                  title={used.has(c) ? 'Занят' : c}
                />
              ))}
            </div>
          </div>
          <PrimaryButton className="w-full" disabled={busy} onClick={() => void join()}>
            Войти в игру
          </PrimaryButton>
        </div>
      )}
    </div>
  );
}
