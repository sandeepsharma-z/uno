import { deckAfterDeal, deckSize } from "../deal";
import { createRoomSchema, joinRoomSchema } from "@unobash/contracts";
import { useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { createRoom, joinRoom } from "../api";

export function HomePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const invite = params.get("join")?.trim().toUpperCase();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [mode, setMode] = useState<"create" | "join">(invite !== undefined ? "join" : "create");
  const [name, setName] = useState("");
  const [roomName, setRoomName] = useState("");
  const [roomCode, setRoomCode] = useState(invite && /^[A-Z2-9]{6}$/.test(invite) ? invite : "");
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [startingHandSize, setStartingHandSize] = useState<5 | 7 | 10>(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [invalid, setInvalid] = useState<{ field: string; message: string } | null>(null);

  function clearErrors() {
    setInvalid(null);
    setError("");
  }

  function validation(field: string) {
    return invalid?.field === field ? { "aria-invalid": true, "aria-describedby": "field-error" } as const : {};
  }

  function hint(field: string) {
    return invalid?.field === field && <small id="field-error" className="field-error" role="alert">{invalid.message}</small>;
  }

  async function toggleSound() {
    const audio = audioRef.current;
    if (!audio) return;
    if (soundOn) audio.pause();
    else await audio.play().catch(() => undefined);
    setSoundOn(!soundOn);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    clearErrors();
    const parsed = mode === "create"
      ? createRoomSchema.safeParse({ playerName: name, roomName, maxPlayers, startingHandSize, turnTimeoutSeconds: null })
      : joinRoomSchema.safeParse({ playerName: name, roomCode });
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      const field = String(issue.path[0]);
      setInvalid({ field, message: issue.message });
      document.getElementById(field === "playerName" ? "name" : field)?.focus();
      return;
    }
    setBusy(true);
    try {
      const room = "roomCode" in parsed.data
        ? await joinRoom(parsed.data.playerName, parsed.data.roomCode)
        : await createRoom(parsed.data);
      navigate(`/lobby/${room.code}`);
    } catch (reason) {
      setError(reason instanceof TypeError ? "Check your connection and try again." : reason instanceof Error ? reason.message : "Could not enter the room.");
    } finally { setBusy(false); }
  }

  return <main className="hero">
    <div className="hero-bg" aria-hidden="true" /><div className="hero-vignette" aria-hidden="true" />
    <div className="card-art-wrap" aria-hidden="true"><div className="card-art-float"><picture><source media="(max-width: 768px)" srcSet="/images/floating3-mobile.png" /><img src="/images/floating3.png" className="card-art" alt="" /></picture></div></div>
    <div className="container hero-container">
      <header className="topbar"><a className="brand" href="/" aria-label="UnoBash home"><span className="brand-name">Uno<span> Bash</span></span></a><button className="sound-btn" id="soundBtn" type="button" aria-label="Toggle background music" onClick={() => void toggleSound()}><span className="sound-icon"><i id="soundIcon" className={`ph ${soundOn ? "ph-speaker-high" : "ph-speaker-slash"}`} /></span><span id="soundText">{soundOn ? "Sound On" : "Sound Off"}</span></button></header>
      <section className="hero-content">
        <div className="intro"><div className="eyebrow"><span /> PLAY TOGETHER <span /></div><h1>Same Game.<br /><strong>Bigger Fun.</strong></h1><p>Play UNO online with your friends. Create a room, join in seconds, and let the cards decide.</p></div>
        <div className="lobby-card">
          <div className="lobby-top"><div><small>GAME LOBBY</small><h2>{mode === "create" ? "Create a game" : "Join a game"}</h2></div><div className="live-pill"><i />Live</div></div>
          <div className="mode-switch" role="tablist"><button className={`mode ${mode === "create" ? "active" : ""}`} type="button" aria-selected={mode === "create"} disabled={busy} onClick={() => { clearErrors(); setMode("create"); }}><i className="ph ph-plus-circle" /><span><b>Create Room</b><em>Host a new game</em></span></button><button className={`mode ${mode === "join" ? "active" : ""}`} type="button" aria-selected={mode === "join"} disabled={busy} onClick={() => { clearErrors(); setMode("join"); }}><i className="ph ph-sign-in" /><span><b>Join Room</b><em>Enter a room code</em></span></button></div>
          <form onChange={clearErrors} onSubmit={submit} noValidate><div className="row g-3">
            <div className="col-12"><label htmlFor="name">PLAYER NAME</label><div className="input-wrap"><i className="ph ph-user" /><input id="name" {...validation("playerName")} value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="Your name" autoComplete="name" required /></div>{hint("playerName")}</div>
            {mode === "create" ? <><div className="col-12"><label htmlFor="roomName">ROOM NAME</label><div className="input-wrap"><i className="ph ph-dice-five" /><input id="roomName" {...validation("roomName")} value={roomName} onChange={(e) => setRoomName(e.target.value)} maxLength={32} placeholder="Friday Night Game" required /></div>{hint("roomName")}</div><div className="col-6"><label htmlFor="players">PLAYERS</label><div className="input-wrap select-wrap"><i className="ph ph-users-three" /><select id="players" value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>{[2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <option key={v} value={v}>{v} Players</option>)}</select><i className="ph ph-caret-down chevron" /></div></div><div className="col-6"><label htmlFor="cards">CARDS</label><div className="input-wrap select-wrap"><i className="ph ph-stack" /><select id="cards" value={startingHandSize} onChange={(e) => setStartingHandSize(Number(e.target.value) as 5 | 7 | 10)}><option value={5}>5 Cards</option><option value={7}>7 Cards (Standard)</option><option value={10}>10 Cards</option></select><i className="ph ph-caret-down chevron" /></div></div>
              <div className="col-12 deal-summary" aria-live="polite">
                <strong>{deckSize} cards</strong> · {maxPlayers} players × {startingHandSize} each · {deckAfterDeal(maxPlayers, startingHandSize)} left before the first flip
              </div>
            </> : <div className="col-12"><label htmlFor="roomCode">ROOM CODE</label><div className="input-wrap"><i className="ph ph-hash" /><input id="roomCode" {...validation("roomCode")} value={roomCode} onChange={(e) => setRoomCode(e.target.value.toUpperCase())} maxLength={6} placeholder="A7K9P2" autoComplete="off" required /></div>{hint("roomCode")}</div>}
          </div>{error && <div className="api-error" role="alert">{error}</div>}<button className="submit-btn" type="submit" disabled={busy}><span>{busy ? "Please wait…" : mode === "create" ? "Create Room" : "Join Room"}</span><i className="ph ph-arrow-right arrow" /></button></form>
          <div className="lobby-meta"><span>Private room</span><span className="dot" /><span>{mode === "create" ? "Share the room link with friends" : "Enter the code shared by your friend"}</span></div>
        </div>
      </section>
      <div className="bottom-hints"><span>Fast gameplay</span><span>Play with friends</span><span>Desktop &amp; mobile</span></div>
    </div>
    <audio ref={audioRef} src="/images/hero-song.mp3" loop preload="metadata" />
  </main>;
}
