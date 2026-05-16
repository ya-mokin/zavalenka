import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');

function appBuildLabel(): string {
  const fromEnv = process.env.VITE_APP_BUILD?.trim();
  if (fromEnv) return fromEnv;

  const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8')) as { version: string };
  let sha = '';
  try {
    sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8', cwd: repoRoot }).trim();
  } catch {
    /* нет .git (Docker) или git недоступен */
  }
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return sha ? `${pkg.version} · ${sha} · ${stamp}` : `${pkg.version} · ${stamp}`;
}

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_BUILD__: JSON.stringify(appBuildLabel()),
  },
  server: {
    port: 5173,
  },
});
