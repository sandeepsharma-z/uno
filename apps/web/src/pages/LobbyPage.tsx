import { deckAfterDeal } from "../deal";
import { TableLoader } from "../TableLoader";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getRoom, leaveRoom, removePlayer, startMatch, setReady, waitForEvents } from "../api";
import type { RoomEvent, RoomSnapshot } from "../types";

export function LobbyPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const audioRef = useRef<HTMLAudioElement>(null);
  const refreshInFlightRef = useRef(false);
  const [soundOn, setSoundOn] = useState(false);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [manualCopy, setManualCopy] = useState("");
  useEffect(() => {
    if (!copyStatus) return;
    const timer = window.setTimeout(() => setCopyStatus(""), 2600);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    try { const next = await getRoom(code); setRoom(next); setError(""); if (next.status === "PLAYING" && next.activeMatchId) navigate(`/game/${next.activeMatchId}`, { replace: true }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Lobby could not be loaded."); }
    finally { refreshInFlightRef.current = false; }
  }, [code, navigate]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!room?.id) return;
    const controller = new AbortController();
    let cursor = "0";
    const listen = async () => {
      while (!controller.signal.aborted) {
        try {
          const batch = await waitForEvents(room.id, cursor, controller.signal);
          if (controller.signal.aborted) return;
          cursor = batch.cursor;
          if (batch.events.length > 0) {
            const membership = [...batch.events].reverse().find(event =>
              event.payload.playerId === room.viewerPlayerId && ["PLAYER_LEFT", "PLAYER_REMOVED", "PLAYER_JOINED"].includes(event.type));
            if (membership && membership.type !== "PLAYER_JOINED") {
              window.location.replace("/");
              return;
            }
            setRoom((current) => current ? applyLobbyEvents(current, batch.events) : current);
            const started = batch.events.find((event) => event.type === "MATCH_STARTED" && typeof event.payload.matchId === "string");
            if (started) { navigate(`/game/${String(started.payload.matchId)}`, { replace: true }); return; }
            if (batch.events.some(event => ["ROOM_SETTINGS_UPDATED", "PLAYER_JOINED", "PLAYER_LEFT", "PLAYER_REMOVED"].includes(event.type))) await refresh();
          }
        } catch {
          if (!controller.signal.aborted) await new Promise((resolve) => setTimeout(resolve, 350));
        }
      }
    };
    const sync = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    void listen();
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
    };
  }, [room?.id, refresh, navigate]);

  if (!room) return <TableLoader label="Opening the lobby" error={error} />;
  const me = room.players.find((player) => player.id === room.viewerPlayerId);
  if (!me) return null;
  const waiting = room.players.filter(p => !p.isHost && p.status !== "READY").map(p => p.displayName);
  const everyoneReady = room.players.length >= 2 && room.players.every((player) => player.isHost || player.status === "READY");
  const emptySeats = Array.from({ length: Math.max(0, room.maxPlayers - room.players.length) });

  async function copyInvite(shareLink = false) {
    if (!room) return;
    setManualCopy("");
    setCopyStatus("");
    const link = new URL("/play", window.location.origin);
    link.searchParams.set("join", room.code);
    if (shareLink && navigator.share) {
      try {
        await navigator.share({ title: "UNO Clan", text: "Join my game in UNO Clan!", url: link.href });
        return;
      } catch (reason) {
        if (reason instanceof Error && reason.name === "AbortError") return;
      }
    }
    const value = shareLink ? link.href : room.code;
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(shareLink ? "Invite link copied!" : "Room code copied!");
    } catch {
      setManualCopy(value);
    }
  }
  async function toggleSound() { const audio = audioRef.current; if (!audio) return; if (soundOn) audio.pause(); else await audio.play().catch(() => undefined); setSoundOn(!soundOn); }
  async function leave() { setBusy(true); try { await leaveRoom(room!.id); window.location.replace("/"); } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not leave the room."); setBusy(false); } }
  async function submitLobbyAction(action: "ready" | "start") {
    if (busy || !room || !me || (action === "start" && !everyoneReady)) return;
    setBusy(true);
    setError("");
    try {
      if (action === "start") {
        const result = await startMatch(room.id);
        navigate("/game/" + result.matchId, { replace: true });
      } else {
        const { player } = await setReady(room.id, me.status !== "READY");
        setRoom(current => current && ({
          ...current, players: current.players.map(p => p.id === player.id ? { ...p, status: player.status } : p),
        }));
      }
    } catch (reason) {
      // A response may have been lost after commit, or a guest changed readiness.
      const latest = await getRoom(code).catch(() => null);
      if (latest?.activeMatchId) {
        navigate("/game/" + latest.activeMatchId, { replace: true });
        return;
      }
      if (latest) {
        setRoom(latest);
        if (action === "start" && latest.players.some(p => !p.isHost && p.status !== "READY")) return;
        if (action === "ready" && latest.players.some(p => p.id === me.id && p.status !== me.status)) return;
      }
      setError(reason instanceof Error && !reason.message.startsWith("Request failed")
        ? reason.message : "Couldn’t confirm the lobby update. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function remove(playerId: string) { setBusy(true); try { await removePlayer(room!.id, playerId); await refresh(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Player could not be removed."); } finally { setBusy(false); } }

  return <main className="lobby-nxt2-page">
    <div className="lobby-nxt2-bg" /><div className="lobby-nxt2-vignette" /><div className="lobby-nxt2-card-art-home"><img src="/images/floating-lobby.png" alt="" /></div>
    <div className="container lobby-nxt2-container">
      <header className="lobby-nxt2-header"><a className="lobby-nxt2-home-btn" href="/" aria-disabled={busy} onClick={(event) => { event.preventDefault(); if (!busy) void leave(); }}><i className="ph ph-arrow-left" /><span>Home</span></a><div className="lobby-nxt2-header-actions"><button className="sound-btn" id="soundBtn" type="button" aria-label="Toggle background music" onClick={() => void toggleSound()}><span className="sound-icon"><i id="soundIcon" className={`ph ${soundOn ? "ph-speaker-high" : "ph-speaker-slash"}`} /></span><span id="soundText">{soundOn ? "Sound On" : "Sound Off"}</span></button><button type="button" className="lobby-nxt2-copy-btn" onClick={() => void copyInvite()}><i className="ph ph-copy" /><span>Copy Code</span></button></div></header>
      <section className="lobby-nxt2-main">
        <div className="lobby-nxt2-intro"><div className="lobby-nxt2-eyebrow"><span /> GAME LOBBY <span /></div><h1>UNO Clan <strong>Room</strong></h1><p>Waiting for your friends to join. Share the room link and get ready to play.</p></div>
        <div className="row g-3 lobby-nxt2-info-row"><div className="col-12 col-lg-6"><article className="lobby-nxt2-info-card"><div className="lobby-nxt2-card-art"><img src="/images/lobby-1.png" alt="" /></div><div className="lobby-nxt2-info-icon"><i className="ph ph-hash" /></div><div className="lobby-nxt2-info-content"><span className="lobby-nxt2-info-label">ROOM CODE</span><div className="lobby-nxt2-room-code-row"><strong>{room.code}</strong><button type="button" className="lobby-nxt2-mini-copy" onClick={() => void copyInvite()} aria-label="Copy room code"><i className="ph ph-copy" /></button></div><small>Share this code with your friends</small></div></article></div><div className="col-12 col-lg-6"><article className="lobby-nxt2-info-card"><div className="lobby-nxt2-card-art"><img src="/images/lobby-2.png" alt="" /></div><div className="lobby-nxt2-info-icon"><i className="ph ph-stack" /></div><div className="lobby-nxt2-info-content"><span className="lobby-nxt2-info-label">STARTING CARDS</span><strong className="lobby-nxt2-info-value">{room.startingHandSize} Cards</strong><small>{deckAfterDeal(room.players.length, room.startingHandSize)} left before the first flip</small></div></article></div></div>
        <section className="lobby-nxt2-players-card"><div className="lobby-nxt2-section-header"><div><span className="lobby-nxt2-section-label">PLAYERS</span><h2>Ready to play</h2></div><div className="lobby-nxt2-player-count"><strong>{room.players.length}</strong><span>/</span><span>{room.maxPlayers}</span></div></div><div className="lobby-nxt2-invite-row"><div className="lobby-nxt2-invite-icon"><i className="ph ph-link" /></div><div className="lobby-nxt2-invite-text"><strong>Invite your friends</strong><span>Send a link to join this room.</span></div><button type="button" className="lobby-nxt2-invite-btn" onClick={() => void copyInvite(true)}><i className="ph ph-share-network" /><span>Share link</span></button></div>
          {copyStatus && <div className="unomgb-x-event-toast" role="status">{copyStatus}</div>}
          {manualCopy && <label className="invite-fallback">Select and copy {manualCopy === room.code ? "the code" : "the invite link"}
            <input readOnly value={manualCopy} autoFocus onFocus={event => event.target.select()} onClick={event => event.currentTarget.select()} />
          </label>}
          <div className="lobby-nxt2-players-list">{room.players.map((player) => <div className="lobby-nxt2-player-row" key={player.id}><div className="lobby-nxt2-player-avatar">{player.displayName.slice(0,1).toUpperCase()}</div><div className="lobby-nxt2-player-info"><div className="lobby-nxt2-player-name-row"><strong className="lobby-nxt2-player-name">{player.displayName}{player.id === me.id ? " (You)" : ""}</strong>{player.isHost && <span className="lobby-nxt2-host-badge"><i className="ph ph-user-circle-plus" />Host</span>}</div></div><div className="lobby-nxt2-player-actions"><div className="lobby-nxt2-player-online"><i />{player.status === "READY" ? "Ready" : player.status === "DISCONNECTED" ? "Offline" : "Online"}</div>{me.isHost && !player.isHost && <button type="button" className="lobby-nxt2-remove-btn" onClick={() => void remove(player.id)}><i className="ph ph-x" /><span>Remove</span></button>}</div></div>)}{emptySeats.map((_, index) => <div className="lobby-nxt2-player-row lobby-nxt2-empty-player" key={index}><div className="lobby-nxt2-player-avatar empty"><i className="ph ph-user-plus" /></div><div className="lobby-nxt2-player-info"><strong>Waiting for player...</strong><span>Open slot</span></div></div>)}</div>
          {error && <div className="api-error" role="alert">{error}</div>}<div className="lobby-nxt2-start-wrap">{me.isHost ? <button className="lobby-nxt2-start-btn" disabled={!everyoneReady || busy} onClick={() => void submitLobbyAction("start")}><span>{busy ? "Starting…" : everyoneReady ? "Start Game" : room.players.length < 2 ? "Waiting for players" : "Ready " + (room.players.length - waiting.length) + "/" + room.players.length}</span><i className="ph ph-arrow-right" /></button> : <button className={`lobby-nxt2-start-btn ${me.status === "READY" ? "is-ready" : ""}`} disabled={busy} onClick={() => void submitLobbyAction("ready")}><span>{busy ? "Updating…" : me.status === "READY" ? "Ready — tap to cancel" : "I'm Ready"}</span><i className="ph ph-check-circle" /></button>}<p>{room.players.length < 2 ? "At least 2 players are required to start." : me.isHost ? (waiting.length ? "Waiting for " + waiting.join(", ") + " to tap I’m Ready." : "Everyone is ready.") : "The host will start once everyone is ready."}</p></div>
        </section>
      </section>
    </div><audio ref={audioRef} src="/images/hero-song.mp3" loop preload="metadata" />
  </main>;
}

function applyLobbyEvents(room: RoomSnapshot, events: RoomEvent[]): RoomSnapshot {
  return events.reduce<RoomSnapshot>((current, event) => {
    if (event.type === "PLAYER_JOINED" && typeof event.payload.playerId === "string") {
      if (current.players.some((player) => player.id === event.payload.playerId)) return current;
      return { ...current, players: [...current.players, {
        id: event.payload.playerId,
        displayName: typeof event.payload.displayName === "string" ? event.payload.displayName : "Player",
        seatIndex: typeof event.payload.seatIndex === "number" ? event.payload.seatIndex : current.players.length,
        status: "JOINED" as const, isHost: false, score: 0,
      }].sort((a, b) => a.seatIndex - b.seatIndex) };
    }
    if (event.type === "PLAYER_READY_CHANGED" && typeof event.payload.playerId === "string") {
      const status: "READY" | "JOINED" = event.payload.status === "READY" ? "READY" : "JOINED";
      return { ...current, players: current.players.map((player) => player.id === event.payload.playerId ? { ...player, status } : player) };
    }
    if ((event.type === "PLAYER_LEFT" || event.type === "PLAYER_REMOVED") && typeof event.payload.playerId === "string") {
      return { ...current, hostPlayerId: typeof event.payload.hostPlayerId === "string" ? event.payload.hostPlayerId : current.hostPlayerId, players: current.players.filter((player) => player.id !== event.payload.playerId) };
    }
    if (event.type === "HOST_TRANSFERRED" && typeof event.payload.hostPlayerId === "string") {
      return { ...current, hostPlayerId: event.payload.hostPlayerId, players: current.players.map((player) => ({ ...player, isHost: player.id === event.payload.hostPlayerId })) };
    }
    return current;
  }, room);
}
