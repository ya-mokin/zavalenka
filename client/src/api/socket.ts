import { io, type Socket } from 'socket.io-client';
import type { GameSettings, SocketAuthPayload } from '@zavalinka/shared';
import { SOCKET_URL } from '../config';

export type CreateGameResult =
  | { roomCode: string; hostToken: string; joinLink: string }
  | { error: string };

export function createSocket(auth: SocketAuthPayload): Socket {
  const url = SOCKET_URL.length > 0 ? SOCKET_URL : undefined;
  return io(url, {
    autoConnect: true,
    transports: ['websocket', 'polling'],
    auth,
  });
}

export function emitCreateGame(socket: Socket, settings: Partial<GameSettings>): Promise<CreateGameResult> {
  return new Promise((resolve) => {
    socket.emit('game:create', settings, (res: { roomCode?: string; hostToken?: string; joinLink?: string; error?: string }) => {
      if (res?.error) resolve({ error: res.error });
      else resolve(res as CreateGameResult);
    });
  });
}

export function emitRoomInfo(
  socket: Socket,
  roomCode: string,
): Promise<{ ok: boolean; status?: string; error?: string }> {
  return new Promise((resolve) => {
    socket.emit('room:info', roomCode, (res: unknown) =>
      resolve(res as { ok: boolean; status?: string; error?: string }),
    );
  });
}

export function emitRoomPeek(
  socket: Socket,
  roomCode: string,
): Promise<{
  ok: boolean;
  status?: string;
  teams?: { id: string; name: string; color: string }[];
  error?: string;
}> {
  return new Promise((resolve) => {
    socket.emit('room:peek', roomCode, (res: unknown) =>
      resolve(
        res as {
          ok: boolean;
          status?: string;
          teams?: { id: string; name: string; color: string }[];
          error?: string;
        },
      ),
    );
  });
}
