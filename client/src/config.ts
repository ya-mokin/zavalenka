/** В dev по умолчанию API на :3001; в prod (Docker) — тот же origin, если VITE_SOCKET_URL не задан. */
const viteUrl = import.meta.env.VITE_SOCKET_URL as string | undefined;
export const SOCKET_URL =
  viteUrl !== undefined && viteUrl !== ''
    ? viteUrl
    : import.meta.env.DEV
      ? 'http://localhost:3001'
      : '';

export function hostStorageKey(roomCode: string): string {
  return `zavalinka_host_${roomCode}`;
}

export function captainStorageKey(roomCode: string): string {
  return `zavalinka_captain_${roomCode}`;
}
