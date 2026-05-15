import type { Server, Socket } from 'socket.io';
import type { GameSettings, SocketAuthPayload } from '@zavalinka/shared';
import { GameRoom, hostTokenIndex, rooms } from '../game/room.js';

const TEAM_COLORS = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#64748b',
  '#78716c',
  '#0ea5e9',
  '#a855f7',
];

function ack<T>(cb: unknown, payload: T): void {
  if (typeof cb === 'function') (cb as (p: T) => void)(payload);
}

function roomBySocket(socket: Socket): GameRoom | null {
  const code = socket.data.roomCode as string | undefined;
  if (!code) return null;
  return rooms.get(code) ?? null;
}

export function attachSocketHandlers(io: Server, clientOrigin: string): void {
  io.use((socket, next) => {
    const auth = (socket.handshake.auth ?? {}) as SocketAuthPayload;
    socket.data.roomCode = auth.roomCode;
    socket.data.hostToken = auth.hostToken;
    socket.data.captainToken = auth.captainToken;
    next();
  });

  io.on('connection', (socket) => {
    void onConnect(socket, io, clientOrigin);
  });
}

async function onConnect(socket: Socket, io: Server, clientOrigin: string): Promise<void> {
  const auth = (socket.handshake.auth ?? {}) as SocketAuthPayload;
  const roomCode = auth.roomCode;
  const room = roomCode ? rooms.get(roomCode) : undefined;

  socket.on('disconnect', () => {
    const r = roomBySocket(socket);
    if (r) r.detachSocket(socket.id);
  });

  socket.on('game:create', async (settings: Partial<GameSettings>, cb) => {
    try {
      const room = await GameRoom.create(io, clientOrigin, settings ?? {});
      rooms.set(room.roomCode, room);
      hostTokenIndex.set(room.hostToken, room.roomCode);
      socket.data.isHost = true;
      socket.data.roomCode = room.roomCode;
      room.attachHostSocket(socket.id);
      room.enterRoom(socket);
      ack(cb, {
        roomCode: room.roomCode,
        hostToken: room.hostToken,
        joinLink: room.getJoinLink(),
      });
    } catch (e) {
      ack(cb, { error: String(e) });
    }
  });

  socket.on('room:info', (code: string, cb) => {
    const r = rooms.get(code);
    if (!r) {
      ack(cb, { ok: false, error: 'Комната не найдена' });
      return;
    }
    const st = r.getState().status;
    ack(cb, { ok: true, status: st });
  });

  socket.on('room:peek', (code: string, cb) => {
    const r = rooms.get(code);
    if (!r) {
      ack(cb, { ok: false, error: 'Комната не найдена' });
      return;
    }
    const st = r.getState();
    ack(cb, {
      ok: true,
      status: st.status,
      teams: st.teams.map((t) => ({ id: t.id, name: t.name, color: t.color })),
    });
  });

  socket.on(
    'game:join',
    (
      payload: {
        roomCode: string;
        teamName: string;
        captainName: string;
        color: string;
        members: string[];
      },
      cb,
    ) => {
      const r = rooms.get(payload.roomCode);
      if (!r) {
        ack(cb, { ok: false, error: 'Комната не найдена' });
        return;
      }
      const status = r.getState().status;
      if (status === 'GAME_OVER') {
        ack(cb, { ok: false, error: 'Игра уже завершена' });
        return;
      }
      if (status !== 'LOBBY') {
        ack(cb, { ok: false, error: 'Игра уже идёт' });
        return;
      }
      if (!TEAM_COLORS.includes(payload.color)) {
        ack(cb, { ok: false, error: 'Недопустимый цвет' });
        return;
      }
      const res = r.joinTeam({
        teamName: payload.teamName,
        captainName: payload.captainName,
        color: payload.color,
        members: payload.members ?? [],
      });
      if (!res.ok) {
        ack(cb, res);
        return;
      }
      socket.data.captain = { teamId: res.teamId, captainToken: res.captainToken };
      socket.data.roomCode = payload.roomCode;
      r.attachCaptainSocket(res.teamId, socket.id);
      r.enterRoom(socket);
      ack(cb, { ok: true, teamId: res.teamId, captainToken: res.captainToken });
    },
  );

  socket.on('game:start', (_p, cb) => {
    const r = roomBySocket(socket);
    if (!r || !socket.data.isHost) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    void r.startGame().then((res) => ack(cb, res));
  });

  socket.on('settings:update', (patch: Partial<GameSettings>, cb) => {
    const r = roomBySocket(socket);
    if (!r || !socket.data.isHost) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    ack(cb, r.updateSettings(patch));
  });

  socket.on('round:submitDefinition', (payload: { teamId: string; text: string }, cb) => {
    const r = roomBySocket(socket);
    const cap = socket.data.captain as { teamId: string } | undefined;
    if (!r || !cap || cap.teamId !== payload.teamId) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    ack(cb, r.submitDefinition(payload.teamId, payload.text));
  });

  socket.on('round:vote', (payload: { teamId: string; definitionId: string }, cb) => {
    const r = roomBySocket(socket);
    const cap = socket.data.captain as { teamId: string } | undefined;
    if (!r || !cap || cap.teamId !== payload.teamId) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    ack(cb, r.vote(payload.teamId, payload.definitionId));
  });

  socket.on('round:next', (_p, cb) => {
    const r = roomBySocket(socket);
    if (!r || !socket.data.isHost) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    void r.nextRound().then((res) => ack(cb, res));
  });

  socket.on('round:goVote', (_p, cb) => {
    const r = roomBySocket(socket);
    if (!r || !socket.data.isHost) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    void r.goVote().then((res) => ack(cb, res));
  });

  socket.on('round:showResults', (_p, cb) => {
    const r = roomBySocket(socket);
    if (!r || !socket.data.isHost) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    ack(cb, r.showResults());
  });

  socket.on('host:skipWord', (_p, cb) => {
    const r = roomBySocket(socket);
    if (!r || !socket.data.isHost) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    void r.skipWord().then((res) => ack(cb, res));
  });

  socket.on('host:endGame', (_p, cb) => {
    const r = roomBySocket(socket);
    if (!r || !socket.data.isHost) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    r.endGame();
    ack(cb, { ok: true });
  });

  socket.on('host:pause', (_p, cb) => {
    const r = roomBySocket(socket);
    if (!r || !socket.data.isHost) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    r.pauseToggle();
    ack(cb, { ok: true });
  });

  socket.on('host:removeTeam', (payload: { teamId: string }, cb) => {
    const r = roomBySocket(socket);
    if (!r || !socket.data.isHost) {
      ack(cb, { ok: false, error: 'Нет прав' });
      return;
    }
    ack(cb, r.removeTeam(payload.teamId));
  });

  socket.on('captain:leave', (_p, cb) => {
    const r = roomBySocket(socket);
    const cap = socket.data.captain as { teamId: string } | undefined;
    if (!r || !cap) {
      ack(cb, { ok: false, error: 'Нет команды' });
      return;
    }
    if (r.getState().status !== 'LOBBY') {
      ack(cb, { ok: false, error: 'Выйти можно только до старта' });
      return;
    }
    ack(cb, r.removeTeam(cap.teamId));
    socket.leave(`room:${r.roomCode}`);
    socket.data.captain = undefined;
    socket.data.roomCode = undefined;
  });

  if (room && auth.hostToken && room.isHostToken(auth.hostToken)) {
    socket.data.isHost = true;
    socket.data.roomCode = room.roomCode;
    room.attachHostSocket(socket.id);
    room.enterRoom(socket);
  } else if (room && auth.captainToken) {
    const sess = room.resolveCaptainToken(auth.captainToken);
    if (sess) {
      socket.data.captain = sess;
      socket.data.roomCode = room.roomCode;
      room.attachCaptainSocket(sess.teamId, socket.id);
      room.enterRoom(socket);
    }
  }
}

export { TEAM_COLORS };
