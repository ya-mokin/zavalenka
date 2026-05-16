import { Navigate, Route, Routes } from 'react-router-dom';
import { NewGamePage } from './pages/NewGamePage.js';
import { HostPage } from './pages/HostPage.js';
import { JoinPage } from './pages/JoinPage.js';
import { CaptainPage } from './pages/CaptainPage.js';

export default function App() {
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex-1">
        <Routes>
          <Route path="/" element={<NewGamePage />} />
          <Route path="/host/:roomCode" element={<HostPage />} />
          <Route path="/join/:roomCode" element={<JoinPage />} />
          <Route path="/captain/:roomCode" element={<CaptainPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
      <footer className="shrink-0 border-t border-slate-800/80 px-4 py-2 text-center text-[11px] text-slate-500">
        Сборка {__APP_BUILD__}
      </footer>
    </div>
  );
}
