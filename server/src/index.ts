import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { attachSocketHandlers } from './sockets/handlers.js';
import { attachClientStatic } from './static.js';

const PORT = Number(process.env.PORT ?? 3001);
const corsOrigin = process.env.CLIENT_ORIGIN
  ? process.env.CLIENT_ORIGIN.split(',').map((s) => s.trim())
  : true;

const PUBLIC_URL = process.env.PUBLIC_URL ?? `http://127.0.0.1:${PORT}`;

const app = express();
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: corsOrigin, credentials: true },
});

attachSocketHandlers(io, PUBLIC_URL);

const clientDist = attachClientStatic(app);
if (clientDist) {
  // eslint-disable-next-line no-console
  console.log('Serving client from', clientDist);
}

httpServer.listen(PORT, '0.0.0.0', () => {
  // eslint-disable-next-line no-console
  console.log(`Zavalinka listening on 0.0.0.0:${PORT} (public URL: ${PUBLIC_URL})`);
});
