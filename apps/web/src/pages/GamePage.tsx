import { createPortal } from "react-dom";
import { cardArt } from "../card-art";
import { TableLoader } from "../TableLoader";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { gameAction, getMatch, leaveRoom, restartMatch, waitForEvents } from "../api";
import type { Card, CardColor, GameSnapshot } from "../types";
import {
  CARD_FLIGHT_MS, animateCardImpact, animateCardTransfer, animateGameCall, animatePenaltyTarget,
  celebrateWinner, gameSoundEnabled, gameVibrate,
  playGameSound, setGameSoundEnabled, soundForCard, stopGameClips, unlockGameAudio,
} from "../game-effects";

const colors: CardColor[] = ["RED", "YELLOW", "GREEN", "BLUE"];

export function GamePage() {
  const { matchId } = useParams();
  return <Table key={matchId} />;
}

function Table() {
  const { matchId = "" } = useParams();
  const navigate = useNavigate();
  const [game, setGame] = useState<GameSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [soundOn, setSoundOn] = useState(gameSoundEnabled());
  const [wildCard, setWildCard] = useState<Card | null>(null);
  const [swapCard, setSwapCard] = useState<Card | null>(null);
  const [grid, setGrid] = useState(false);
  const [logs, setLogs] = useState<string[]>(["The cards are on the table."]);
  const [notice, setNotice] = useState("");
  const flyingCards = useRef(new Map<string, number>());
  const origin = useRef<{ id: string; rect: DOMRect } | null>(null);
  const acceptSnapshot = useCallback((next: GameSnapshot) => {
    setGame(current => {
      if (!current || next.round.number > current.round.number) return next;
      if (next.round.number < current.round.number || next.round.state.version < current.round.state.version) return current;
      return next;
    });
  }, []);
  const alternateWait = useRef(false);
  const seatRow = useRef<HTMLElement>(null);
  const previousTurn = useRef<string | null>(null);
  const gameOpenPlayed = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  async function exitMatch(roomId: string) {
    setLeaving(true);
    setLeaveError("");
    try {
      await leaveRoom(roomId);
      window.location.replace("/");
    } catch (reason) {
      setLeaveError(reason instanceof Error ? reason.message : "Could not leave. Please try again.");
      setLeaving(false);
    }
  }
  const exitDialog = useRef<HTMLDialogElement>(null);
  const [celebration, setCelebration] = useState(0);
  const previousPlace = useRef<number | undefined>(undefined);
  const previousFinishCount = useRef<number | undefined>(undefined);

  const refresh = useCallback(async () => { try { acceptSnapshot(await getMatch(matchId)); setError(""); } catch (reason) { setError(reason instanceof Error ? reason.message : "Game could not be loaded."); } }, [matchId, acceptSnapshot]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!game) return;
    const controller = new AbortController();
    let cursor = game.lastEventId ?? "0";
    async function listen(roomId: string) {
      while (!controller.signal.aborted) {
        try {
          const batch = await waitForEvents(roomId, cursor, controller.signal);
          if (controller.signal.aborted) return;
          cursor = batch.cursor;
          const restart = [...batch.events].reverse().find(event => event.type === "MATCH_RESTARTED");
          if (typeof restart?.payload.matchId === "string") {
            navigate("/game/" + restart.payload.matchId, { replace: true });
            return;
          }
          if (!batch.events.length) continue;
          if (batch.snapshot?.match.id === matchId) acceptSnapshot(batch.snapshot);
          else await refresh();
          const labels = batch.events.map(event => {
            const actor = game?.round.state.players.find(p => p.id === event.payload.playerId);
            const card = event.payload.topCard as Card | undefined;
            if (event.type === "CATCH_UNO") return catchMessage(event.payload, game?.round.state.players ?? []);
            const move = card ? "played " + (card.color ? card.color.toLowerCase() + " " : "") + cardLabel(card)
              : event.type.toLowerCase().replaceAll("_", " ");
            return (actor?.displayName ?? "Game") + " · " + move;
          });
          setLogs(items => [...labels.reverse(), ...items].slice(0, 8));
          if (!document.hidden) batch.events.forEach((event, i) => {
            const draws = event.payload.draws;
            if (Array.isArray(draws) && draws.some(draw => draw?.count >= 10)) playGameSound("large");
            if (event.type === "CATCH_UNO" || i >= batch.events.length - 2) handleEventEffect(event.type, event.payload);
          });
        } catch {
          if (!controller.signal.aborted) await new Promise(resolve => setTimeout(resolve, 350));
        }
      }
    }
    const resume = () => { if (!document.hidden) void refresh(); };
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    void listen(game.match.roomId);
    return () => {
      controller.abort();
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [game?.match.roomId, matchId, refresh, navigate]);

  const starting = game?.round.state.version === 1 && !game.round.state.winnerId;
  useEffect(() => {
    if (!starting || gameOpenPlayed.current) return;
    let cancelled = false;
    void unlockGameAudio().then(() => {
      if (!cancelled && !gameOpenPlayed.current) {
        gameOpenPlayed.current = true;
        playGameSound("game-open");
      }
    });
    return () => { cancelled = true; };
  }, [starting]);
  useEffect(() => stopGameClips, []);

  const me = useMemo(() => game?.round.state.players.find((player) => player.hand), [game]);
  const state = game?.round.state;
  const isMyTurn = Boolean(me && !state?.winnerId && state?.currentPlayerId === me.id);

  useEffect(() => {
    const resume = () => { if (!document.hidden) void unlockGameAudio(); };
    document.addEventListener("visibilitychange", resume);
    document.addEventListener("pointerdown", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      document.removeEventListener("pointerdown", resume);
    };
  }, []);

  useEffect(() => {
    if (!state?.currentPlayerId || state.winnerId) return;
    if (previousTurn.current && previousTurn.current !== state.currentPlayerId && isMyTurn) {
      gameVibrate([45, 35, 80]);
    }
    previousTurn.current = state.currentPlayerId;
    const activeSeat = seatRow.current?.querySelector<HTMLElement>(".opponent.active");
    const side = activeSeat?.parentElement;
    if (activeSeat && side) {
      const offset = activeSeat.getBoundingClientRect().left - side.getBoundingClientRect().left;
      if (offset < 0 || offset + activeSeat.offsetWidth > side.clientWidth) {
        side.scrollBy({ left: offset + (activeSeat.offsetWidth - side.clientWidth) / 2 });
      }
    }
    const timer = window.setTimeout(() => {
      if (document.hidden || !gameSoundEnabled()) return;
      playGameSound(alternateWait.current ? "wait-alt" : "wait");
      alternateWait.current = !alternateWait.current;
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [state?.currentPlayerId, state?.winnerId, state?.version, isMyTurn]);

  const order = state?.finishOrder ?? [];
  const place = me ? order.indexOf(me.id) + 1 : 0;
  useEffect(() => {
    if (!me) return;
    // A reconnect or an automatically ranked last player is not a new win.
    const justFinished = previousPlace.current === 0 && place > 0 && me.cardCount === 0;
    previousPlace.current = place;
    if (!justFinished) return;
    celebrateWinner();
    setCelebration(place);
    const timer = window.setTimeout(() => setCelebration(0), 2800);
    return () => window.clearTimeout(timer);
  }, [place, me?.id, me?.cardCount]);

  useEffect(() => {
    if (!state) return;
    // Everyone hears each finish. The auto-ranked last seat is not another win.
    const count = state.players.filter(p => order.includes(p.id) && p.cardCount === 0).length;
    const previous = previousFinishCount.current;
    previousFinishCount.current = count;
    if (previous !== undefined && count > previous) playGameSound("win");
  }, [state]);

  async function act(type: string, payload: Record<string, unknown> = {}) {
    if (!game) return; setBusy(true); setError("");
    const played = type === "play-card" ? me?.hand?.find(card => card.id === payload.cardId) : undefined;
    if (played) {
      // Start travel immediately, but only change the turn/hand on server confirmation.
      flyingCards.current.set(played.id, performance.now());
      animateCardTransfer(document.querySelector(".unomgb-x-hand-zone"), document.querySelector(".display-card"),
        played, 1, origin.current?.id === played.id ? origin.current.rect : undefined);
    }
    try { const next = await gameAction(matchId, type, game.round.state.version, payload); acceptSnapshot(next); }
    catch (reason) { if (played) flyingCards.current.delete(played.id); playGameSound("error"); gameVibrate(90); setError(reason instanceof Error ? reason.message : "Action was rejected."); await refresh(); }
    finally { setBusy(false); }
  }
  async function toggleSound() {
    const next = !gameSoundEnabled();
    setSoundOn(next);
    await setGameSoundEnabled(next);
    if (next && gameSoundEnabled()) playGameSound("card");
  }
  function isPlayable(card: Card) {
    if (!state || state.winnerId) return false;
    if (state.phase === "AWAITING_WILD_FOUR_RESPONSE") {
      return isMyTurn && state.rules.stacking && state.pendingWildFour?.targetPlayerId === me?.id && card.kind === "WILD_DRAW_FOUR";
    }
    if (state.phase !== "AWAITING_PLAY") return false;
    if (state.drawnCardId) return isMyTurn && card.id === state.drawnCardId;
    const top = state.topCard;
    const sameFace = card.kind === top.kind && (card.kind !== "NUMBER" || card.value === top.value);
    if (!isMyTurn) return state.rules.jumpIn && !state.pendingDrawAmount && sameFace && card.color === top.color && card.wildVariant === top.wildVariant;
    if (state.pendingDrawAmount) return state.rules.stacking && (card.kind === state.pendingDrawKind || card.kind === "WILD_DRAW_FOUR");
    return card.kind === "WILD" || card.kind === "WILD_DRAW_FOUR" || card.color === state.activeColor || sameFace;
  }
  function selectCard(card: Card) { if (!isPlayable(card) || busy) return; if (me?.cardCount !== 1 && state?.rules.sevenZero && card.kind === "NUMBER" && card.value === 7) setSwapCard(card); else if (card.kind === "WILD" || card.kind === "WILD_DRAW_FOUR") setWildCard(card); else void act("play-card", { cardId: card.id }); }
  async function restart() { setBusy(true); setError(""); try { const next = await restartMatch(matchId); navigate(`/game/${next.matchId}`, { replace: true }); } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not restart the game."); } finally { setBusy(false); } }

  if (!game || !state || !me) return <TableLoader label="Dealing the cards" error={error} />;
  // Keep special cards visible at the start of horizontally scrollable hands.
  const priority = (card: Card) => ["REVERSE", "WILD", "WILD_DRAW_FOUR"].includes(card.kind) ? 0 : 1;
  const hand = [...(me.hand ?? [])].sort((a, b) => priority(a) - priority(b));
  const ringColor = state.topCard.color ?? state.activeColor;
  const fourAmount = state.pendingWildFour?.amount ?? 4;
  const stackOptions = ["DRAW_TWO", "WILD_DRAW_FOUR"]
    .filter(kind => hand.some(card => card.kind === kind && isPlayable(card)))
    .map(kind => kind === "DRAW_TWO" ? "+2" : "+4").join(" or ");
  const podium = order.length ? order.slice(0, 3).map(id => state.players.find(p => p.id === id)!)
    : [...state.players].sort((a, b) => a.cardCount - b.cardCount).slice(0, 3);
  const standings = [...podium, ...state.players.filter(p => !podium.includes(p))
    .sort((a, b) => a.cardCount - b.cardCount)];
  const canCallUno = isMyTurn && hand.length === 2 && me.cardCount === 2 && !me.hasCalledUno && !busy;
  // Finished players keep their podium place even if they leave the table.
  const seated = state.players.filter(player => !player.left);
  const opponents = seated.filter((player) => player.id !== me.id);
  const turnPlayer = state.players.find((player) => player.id === state.currentPlayerId);

  const renderSeat = (player: typeof opponents[number]) => {
    const self = player.id === me.id;
    const active = !state.winnerId && player.id === state.currentPlayerId;
    const rank = order.indexOf(player.id) + 1;
    const status = rank ? (self ? "You" : "Winner") : self ? (active ? "Your turn" : "You")
      : !player.connected ? "Reconnecting" : active ? "Playing" : "Online";
    return (
      <article key={player.id} data-player-id={player.id} data-self={self}
        className={active ? "opponent active" : "opponent"} data-place={rank || undefined} aria-current={active || undefined}>
        <div className="opponent-avatar" aria-hidden="true"><strong>{Array.from(player.displayName)[0]?.toUpperCase()}</strong></div>
        <div className="opponent-meta">
          <strong>{player.displayName}</strong>
          <small>{rank ? <i className="ph ph-trophy" aria-hidden="true" /> : <span className="opponent-online-dot" />}{status}</small>
        </div>
        <div className="opponent-count">{rank ? <><span>#{rank}</span><small>PLACE</small></> : <><span>{player.cardCount}</span><small>CARDS</small></>}</div>
      </article>
    );
  };

  return <main className="unomgb-x-game-shell">
    <div className="unobsh-m-gboard-bg" /><div className="unobsh-m-gboard-bg-overlay" /><div className="unobsh-m-gboard-glow unobsh-m-gboard-glow-one" /><div className="unobsh-m-gboard-glow unobsh-m-gboard-glow-two" />
    {celebration > 0 && createPortal(<div className="place-toast" role="status" data-place={celebration}>
      <i className="ph ph-trophy" aria-hidden="true" />
      <div><small>YOU FINISHED</small><strong>{["", "1st", "2nd", "3rd"][celebration]} place!</strong></div>
    </div>, document.body)}
    {!state.winnerId && <div className="container-fluid unobsh-m-gboard-page">
      <header className="unomgb-x-game-header"><div className="unomgb-x-game-title-block"><button className="unomgb-x-leave-room-button" type="button" onClick={() => { setLeaveError(""); exitDialog.current?.showModal(); }}>Leave</button><p className="unomgb-x-eyebrow">Room {game.match.roomCode} · Round {game.round.number}</p><h1>{game.match.roomName}</h1></div><div className="unomgb-x-turn-summary" data-turn={turnPlayer && !state.winnerId ? (isMyTurn ? "mine" : "other") : undefined} aria-live="polite" aria-atomic="true" title={turnPlayer?.displayName}><span>{isMyTurn ? "Your turn" : "Turn"}</span><strong>{isMyTurn ? me.displayName : turnPlayer?.displayName ?? "Waiting"}</strong></div><div className="unomgb-x-header-actions"><button className="unomgb-x-icon-button unomgb-x-sound-enable-button" type="button" aria-label="Game sound" aria-pressed={soundOn} title={soundOn ? "Mute" : "Unmute"} onClick={() => void toggleSound()}>
          <i className={soundOn ? "ph ph-speaker-high" : "ph ph-speaker-slash"} aria-hidden="true" />
        </button><button className="unomgb-x-uno-head-button" type="button" disabled={!canCallUno} aria-pressed={me.hasCalledUno} onClick={() => void act("call-uno")}>{me.hasCalledUno ? "UNO!" : "UNO"}</button>{!place && state.unoCatchTargetPlayerId && state.unoCatchTargetPlayerId !== me.id && <button className="unomgb-x-danger-button" type="button" disabled={busy} onClick={() => void act("catch-uno")}><i className="ph ph-lightning" aria-hidden="true" /> Catch UNO</button>}</div></header>
      <section ref={seatRow} className="unomgb-x-opponents" aria-label="Players">
        {seated.map(renderSeat)}
      </section>
      <section className="unomgb-x-board"><div className="unomgb-x-pile-wrap"><button className="unomgb-x-draw-pile" type="button" disabled={!isMyTurn || busy || state.phase !== "AWAITING_PLAY" || Boolean(state.drawnCardId)} onClick={() => void act("draw-card")} aria-label="Draw card" /><span className="unomgb-x-pile-label">DRAW CARDS · {state.drawPileCount}</span></div><div className={`unomgb-x-center-stack ${ringColor ? "turn-" + ringColor.toLowerCase() : ""} ${state.direction === 1 ? "direction-clockwise" : "direction-counter"}`}><div className="unomgb-x-turn-direction-orbit" aria-hidden="true"><span /><span /><span /><span /></div><div className={`card ${cardColor(state.topCard)} display-card`}><CardContents card={state.topCard} selectedColor={state.activeColor} /></div>{!state.topCard.color && state.activeColor && <span className={"chosen-color " + state.activeColor.toLowerCase()}>{state.activeColor}</span>}<div className="unomgb-x-state-pills hidden"><span className={`pill ${state.activeColor?.toLowerCase()}`}>Active: {state.activeColor ?? "Choose"}</span><span>{isMyTurn ? "Your turn" : `${turnPlayer?.displayName}'s turn`}</span></div></div><aside className="unomgb-x-log-panel"><h2>Logs</h2><ul>{logs.map((log, index) => <li key={`${log}-${index}`}>{log}</li>)}</ul></aside></section>

      <section className={`unomgb-x-hand-zone ${isMyTurn ? "active-turn" : ""}`}><div className="unomgb-x-panel-heading"><h2>You <span>{me.displayName}</span></h2><div className="unomgb-x-hand-heading-actions"><span>{me.cardCount} cards</span>{state.drawnCardId && <button className="unomgb-x-icon-button unomgb-x-pass-button" onClick={() => void act("end-turn")}>Pass</button>}<button className="unomgb-x-icon-button unomgb-x-hand-view-toggle" type="button" aria-pressed={grid} onClick={() => setGrid(!grid)}>{grid ? "Fit" : "Grid"}</button></div></div>
        {place ? (
          <p className="unomgb-x-hand-status" role="status">You finished #{place}. Watching the remaining players.</p>
        ) : state.pendingWildFour?.targetPlayerId === me.id ? (
          <div className="wild-choice" role="group" aria-label="Wild Draw Four">
            <div className="wild-choice-info">
              <img src="/game-cards/black-wild-draw-4.svg" alt="" />
              <div>
                <strong>Wild Draw Four</strong>
                <small>{stackOptions && "Play a +4 to stack. "}{fourAmount === 4 ? "Lose the challenge and you draw 6." : "Drawing skips your turn."}</small>
              </div>
            </div>
            <div className="wild-choice-actions">
              <button type="button" disabled={busy} onClick={() => void act("accept-wild-four")}>
                <i className="ph ph-cards" aria-hidden="true" /> Draw {fourAmount}
              </button>
              {fourAmount === 4 && <button type="button" disabled={busy} onClick={() => void act("challenge-wild-four")}>
                <i className="ph ph-gavel" aria-hidden="true" /> Challenge
              </button>}
            </div>
          </div>
        ) : state.pendingDrawAmount > 0 && isMyTurn ? (
          <div className="wild-choice" role="group" aria-label="Draw Two">
            <div className="wild-choice-info">
              <div><strong>Draw Two</strong><small>{stackOptions ? `Stack ${stackOptions} or draw and skip your turn.` : "Draw the penalty and skip your turn."}</small></div>
            </div>
            <div className="wild-choice-actions">
              <button type="button" disabled={busy} onClick={() => void act("draw-card")}>
                <i className="ph ph-cards" aria-hidden="true" /> Draw {state.pendingDrawAmount}
              </button>
            </div>
          </div>
        ) : (
          <p className="unomgb-x-hand-status">{isMyTurn ? "Choose a matching card or draw from the pile." : state.rules.jumpIn ? `Waiting for ${turnPlayer?.displayName ?? "the next player"} — jump in with an identical card.` : `Waiting for ${turnPlayer?.displayName ?? "the next player"}.`}</p>
        )}
        <div className={`hand ${grid ? "hand-grid" : "hand-fit"}`} style={{ "--hand-card-count": Math.max(me.hand?.length ?? 0, 1) } as CSSProperties}>{hand.map((card) => <button className={`card ${cardColor(card)} hand-card ${isPlayable(card) ? "playable" : "disabled-card"}`} key={card.id} onClick={event => { origin.current = { id: card.id, rect: event.currentTarget.getBoundingClientRect() }; selectCard(card); }} disabled={!isPlayable(card) || busy}><CardContents card={card} /></button>)}</div></section>
    </div>}
    {error && !state.winnerId && <div className="unomgb-x-inline-error" role="alert">{error}</div>}
    {notice && <div className="unomgb-x-event-toast" role="status">{notice}</div>}
    <dialog ref={exitDialog} className="exit-dialog" aria-labelledby="exit-title">
      <i className="ph ph-sign-out" aria-hidden="true" />
      <h2 id="exit-title">Leave the game?</h2>
      <p>Are you sure you want to exit?</p>
      {leaveError && <p role="alert">{leaveError}</p>}
      <form method="dialog">
        <button type="submit" disabled={leaving}>No, stay</button>
        <button type="button" disabled={leaving} onClick={() => void exitMatch(game.match.roomId)}>{leaving ? "Leaving…" : "Yes, exit"}</button>
      </form>
    </dialog>
    {state.winnerId && <section className="results-page" aria-labelledby="results-title">
      <div className="results-sky" aria-hidden="true">
        {Array.from({ length: 30 }, (_, i) => <i key={i} style={{
          left: (i * 37 % 100) + "%", animationDelay: -(i * 1.73) + "s", animationDuration: (5 + i % 5) + "s"
        }} />)}
      </div>
      <div className="results-table">
        <small>FINAL STANDINGS</small>
        <h2 id="results-title">Game over</h2>
        <div className="ranking-list">
          {standings.map((player, index) =>
            <div key={player.id} data-place={index < 3 ? index + 1 : undefined} data-self={player.id === me.id}>
              {index < 3 ? <span className="rank-number">{index + 1}</span> : <i className="ph ph-user rank-icon" aria-hidden="true" />}
              <strong className="rank-player" title={player.displayName}>{player.displayName}</strong>
              <span className="rank-cards">{player.cardCount} {player.cardCount === 1 ? "card" : "cards"} left</span>
            </div>)}
        </div>
        {error && <p role="alert" className="text-white">{error}</p>}
        {game.match.hostPlayerId === me.id && <button id="restartButton" disabled={busy} onClick={() => void restart()}>{busy ? "Restarting…" : "Restart game"}</button>}
        <button className="modal-home-button" onClick={() => window.location.assign("/")}>Home</button>
      </div>
    </section>}
    {state.phase === "AWAITING_OPENING_COLOR" && isMyTurn && <ColorModal title="Choose a color" choose={(color) => void act("choose-opening-color", { color })} />}
    {wildCard && isPlayable(wildCard) && <ColorModal cancel={() => setWildCard(null)} title="Choose a color" choose={(color) => { const selected = wildCard; setWildCard(null); void act("play-card", { cardId: selected.id, chosenColor: color }); }} />}
    {swapCard && <div className="unomgb-x-modal-backdrop"><div className="modal"><h2>Swap hands with</h2><div className="winner-actions">{opponents.filter(p => !order.includes(p.id)).map((player) => <button className="primary-button" key={player.id} onClick={() => { const selected = swapCard; setSwapCard(null); void act("play-card", { cardId: selected.id, targetPlayerId: player.id }); }}>{player.displayName}</button>)}</div></div></div>}
  </main>;

  function handleEventEffect(type: string, payload: Record<string, unknown>) {
    const actorId = typeof payload.playerId === "string" ? payload.playerId : "";
    const actorName = state?.players.find((player) => player.id === actorId)?.displayName ?? "Player";
    const actor = actorId === me?.id ? document.querySelector(".unomgb-x-hand-zone") : document.querySelector(`[data-player-id="${actorId}"]`);
    if (type === "ROUND_FINISHED" && typeof payload.actionType === "string") type = payload.actionType.toUpperCase().replaceAll("-", "_");
    if (type === "PLAY_CARD") {
      const card = payload.topCard as Partial<Card> | undefined;
      playGameSound("card");
      const effect = soundForCard(card);
      const started = actorId === me?.id && card?.id ? flyingCards.current.get(card.id) : undefined;
      if (started === undefined) animateCardTransfer(actor, document.querySelector(".display-card"), card);
      else if (card?.id) flyingCards.current.delete(card.id);
      const elapsed = started === undefined ? 0 : performance.now() - started;
      window.setTimeout(() => {
        if (!actor?.isConnected) return;
        if (effect !== "card") playGameSound(effect);
        animateCardImpact(card, String(payload.activeColor), payload.direction === -1);
      }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : Math.max(0, CARD_FLIGHT_MS - elapsed));
      animateDrawResults(payload);
      if (card?.kind && card.kind !== "NUMBER") gameVibrate([35, 25, 65]);
    } else if (type === "DRAW_CARD") {
      playGameSound("draw");
      animateDrawResults(payload, actor);
    } else if (type === "CALL_UNO") {
      playGameSound("uno"); animateGameCall("UNO!"); gameVibrate([60, 30, 100]); showNotice(`${actorName} called UNO!`);
    } else if (type === "CATCH_UNO") {
      playGameSound("catch");
      animateGameCall("CATCH!");
      animateDrawResults(payload, null, true);
      gameVibrate([100, 40, 100]);
      showNotice(catchMessage(payload, state?.players ?? []));
    } else if (type === "ACCEPT_WILD_FOUR" || type === "CHALLENGE_WILD_FOUR") {
      playGameSound("wild-four"); animateDrawResults(payload); gameVibrate([45, 30, 45]);
      const amount = Array.isArray(payload.draws) ? payload.draws[0]?.count : 4;
      showNotice(type === "CHALLENGE_WILD_FOUR" ? "Wild +4 challenged!" : `Draw ${amount ?? 4}!`);
    }
  }

  function animateDrawResults(payload: Record<string, unknown>, fallbackTarget: Element | null = null, caught = false) {
    const draws = Array.isArray(payload.draws) ? payload.draws : [];
    if (draws.length === 0 && fallbackTarget) {
      animateCardTransfer(document.querySelector(".unomgb-x-draw-pile"), fallbackTarget, null);
      animatePenaltyTarget(fallbackTarget, 1);
      return;
    }
    draws.forEach((entry, drawIndex) => {
      if (!entry || typeof entry !== "object") return;
      const draw = entry as { playerId?: unknown; count?: unknown };
      if (typeof draw.playerId !== "string" || typeof draw.count !== "number") return;
      const count = draw.count;
      const target = draw.playerId === me?.id
        ? document.querySelector(".unomgb-x-hand-zone")
        : document.querySelector(`[data-player-id="${draw.playerId}"]`);
      window.setTimeout(() => {
        animateCardTransfer(document.querySelector(".unomgb-x-draw-pile"), target, null, count, undefined, caught ? 200 : 120);
        if (count > 1) animatePenaltyTarget(target, count);
      }, (fallbackTarget ? 0 : 340) + drawIndex * 120);
    });
  }

  function showNotice(message: string) { setNotice(message); window.setTimeout(() => setNotice((current) => current === message ? "" : current), 2200); }
}

function catchMessage(payload: Record<string, unknown>, players: {id: string; displayName: string}[]) {
  const draw = Array.isArray(payload.draws) ? payload.draws[0] : undefined;
  const target = players.find(p => p.id === draw?.playerId);
  return `${target?.displayName ?? "Player"} missed UNO! +${draw?.count ?? 4} cards`;
}

function ColorModal({ title, choose, cancel }: { title: string; choose: (color: CardColor) => void; cancel?: () => void }) {
  return <div id="colorModal" className="unomgb-x-modal-backdrop">
    <div className="modal color-sheet" role="dialog" aria-modal="true" aria-labelledby="colorTitle" onKeyDown={e => { if (e.key === "Escape") cancel?.(); }}>
      <h2 id="colorTitle">{title}</h2>
      <div className="color-options">{colors.map(color =>
        <button key={color} className={"color-choice " + color.toLowerCase()} type="button" onClick={() => choose(color)} aria-label={color} title={color}>{color[0]}{color.slice(1).toLowerCase()}</button>
      )}</div>
      {cancel && <button className="color-cancel" aria-label="Cancel" onClick={cancel}>&times;</button>}
    </div>
  </div>;
}
function CardContents({ card, selectedColor }: { card: Card; selectedColor?: CardColor | null }) {
  const color = card.color ?? selectedColor;
  const label = [color?.toLowerCase(), cardLabel(card)].filter(Boolean).join(" ");
  return <>
    <img className="card-art" src={cardArt(card, selectedColor)} alt={label} draggable={false} />
  </>;
}
function cardLabel(card: Card) { if (card.kind === "NUMBER") return String(card.value); if (card.kind === "DRAW_TWO") return "+2"; if (card.kind === "WILD_DRAW_FOUR") return "+4"; if (card.kind === "REVERSE") return "Reverse"; if (card.kind === "SKIP") return "Skip"; return "Wild"; }
function cardColor(card: Card) { return (card.color ?? "wild").toLowerCase(); }
