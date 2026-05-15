import type { CaptainSession } from './game/room.js';

declare module 'socket.io' {
  interface SocketData {
    roomCode?: string;
    hostToken?: string;
    captainToken?: string;
    isHost?: boolean;
    captain?: CaptainSession;
  }
}
