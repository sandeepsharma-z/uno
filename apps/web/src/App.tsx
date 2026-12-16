import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ensureSession } from "./api";
import { GamePage } from "./pages/GamePage";
import { HomePage } from "./pages/HomePage";
import { LobbyPage } from "./pages/LobbyPage";
import { unlockGameAudio } from "./game-effects";

export function App() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [backendError, setBackendError] = useState(false);

  useEffect(() => {
    ensureSession()
      .then(() => setStatus("ready"))
      .catch(() => { setBackendError(true); setStatus("ready"); });
  }, []);

  useEffect(() => {
    const unlock = () => void unlockGameAudio();
    document.addEventListener("pointerdown", unlock, { once: true });
    document.addEventListener("keydown", unlock, { once: true });
    return () => { document.removeEventListener("pointerdown", unlock); document.removeEventListener("keydown", unlock); };
  }, []);

  if (status === "loading") return <div className="boot-screen"><div className="brand-mark">UNO <b>BASH</b></div><span>Preparing the table…</span></div>;

  return (
    <>
      {backendError && <div className="offline-banner">Database is offline locally. Start MySQL to create or join rooms.</div>}
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/lobby/:code" element={<LobbyPage />} />
        <Route path="/game/:matchId" element={<GamePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
