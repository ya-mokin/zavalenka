import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';

/** Раздача собранного Vite-клиента (Docker / production). */
export function attachClientStatic(app: Express): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const clientDist = resolve(here, '../../client/dist');
  if (!existsSync(join(clientDist, 'index.html'))) {
    return null;
  }

  app.use(express.static(clientDist));

  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/socket.io')) return next();
    res.sendFile(resolve(clientDist, 'index.html'), (err) => (err ? next(err) : undefined));
  });

  return clientDist;
}
