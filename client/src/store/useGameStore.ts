import { create } from 'zustand';
import type { PublicGameSnapshot } from '@zavalinka/shared';
import type { Socket } from 'socket.io-client';

type GameStore = {
  socket: Socket | null;
  snapshot: PublicGameSnapshot | null;
  setSocket: (s: Socket | null) => void;
  setSnapshot: (s: PublicGameSnapshot | null) => void;
  reset: () => void;
};

export const useGameStore = create<GameStore>((set) => ({
  socket: null,
  snapshot: null,
  setSocket: (socket) => set({ socket }),
  setSnapshot: (snapshot) => set({ snapshot }),
  reset: () => set({ socket: null, snapshot: null }),
}));
