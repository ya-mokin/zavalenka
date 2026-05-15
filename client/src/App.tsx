import { Navigate, Route, Routes } from 'react-router-dom';
import { NewGamePage } from './pages/NewGamePage.js';
import { HostPage } from './pages/HostPage.js';
import { JoinPage } from './pages/JoinPage.js';
import { CaptainPage } from './pages/CaptainPage.js';

export default function App() {
  return (
    <div className="min-h-dvh">
      <Routes>
        <Route path="/" element={<NewGamePage />} />
        <Route path="/host/:roomCode" element={<HostPage />} />
        <Route path="/join/:roomCode" element={<JoinPage />} />
        <Route path="/captain/:roomCode" element={<CaptainPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
