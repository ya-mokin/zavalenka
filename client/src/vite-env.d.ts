/// <reference types="vite/client" />

declare const __APP_BUILD__: string;

interface ImportMetaEnv {
  readonly VITE_SOCKET_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
