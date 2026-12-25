import { GameRuleError } from "./errors.js";
import { createGameDeck, shuffleDeck } from "./deck.js";
import type {
  CardColor,
  CardInstance,
  EngineRules,
  PlayCardInput,
  RandomIndex,
  RoundProjection,
  RoundState,
} from "./types.js";

const DEFAULT_RULES: EngineRules = {
  startingHandSize: 7,
  stacking: true,
  sevenZero: false,
  jumpIn: false,
};

function cloneState(state: RoundState): RoundState {
  return structuredClone(state);
}

function topCard(state: RoundState): CardInstance {
  const card = state.discardPile.at(-1);
  if (!card) throw new Error("Round has no discard card.");
  return card;
}

function exactCardMatch(left: CardInstance, right: CardInstance): boolean {
  return left.color === right.color && left.kind === right.kind && left.value === right.value
    && left.wildVariant === right.wildVariant;
}

function playerIndexById(state: RoundState, playerId: string): number {
  const index = state.players.findIndex((player) => player.id === playerId);
  if (index === -1) throw new GameRuleError("OUT_OF_TURN", "Player is not active in this round.");
  return index;
}

function activeSeats(state: RoundState) {
  return state.players.flatMap((p, i) => state.finishOrder?.includes(p.id) ? [] : [i]);
}

function moveIndex(state: RoundState, start: number, steps = 1): number {
  const n = state.players.length;
  let seat = start;
  for (let left = Math.abs(steps); left > 0; left--) {
    do {
      seat = (seat + state.direction * Math.sign(steps) + n) % n;
    } while (state.finishOrder?.includes(state.players[seat]!.id));
  }
  return seat;
}

function drawOne(state: RoundState): CardInstance {
  if (state.drawPile.length === 0) recycleDiscardPile(state);
  const card = state.drawPile.pop();
  if (!card) throw new Error("No cards remain to draw.");
  return card;
}

function drawMany(state: RoundState, playerIndex: number, amount: number): void {
  const player = state.players[playerIndex]!;
  for (let index = 0; index < amount; index += 1) player.hand.push(drawOne(state));
  player.hasCalledUno = false;
  if (state.unoCatchWindow?.targetPlayerId === player.id) state.unoCatchWindow = null;
}

function recycleDiscardPile(state: RoundState): void {
  if (state.discardPile.length <= 1) throw new Error("Cannot recycle an empty discard pile.");
  const retained = state.discardPile.pop()!;
  state.drawPile = state.discardPile.reverse();
  state.discardPile = [retained];
}

function closeExpiredUnoWindow(state: RoundState): void {
  state.unoCatchWindow = null;
}

function assertCanAct(state: RoundState, playerId: string): number {
  if (state.phase === "FINISHED") throw new GameRuleError("ROUND_FINISHED", "The round is finished.");
  if (state.phase !== "AWAITING_PLAY") {
    throw new GameRuleError("INVALID_PHASE", "The round is waiting for another decision.");
  }

  const index = playerIndexById(state, playerId);
  if (index !== state.currentPlayerIndex) {
    throw new GameRuleError("OUT_OF_TURN", "It is not this player's turn.");
  }
  return index;
}

function finishIfWinner(state: RoundState, playerId: string): boolean {
  const player = state.players.find((candidate) => candidate.id === playerId)!;
  if (player.hand.length > 0) return false;
  const order = state.finishOrder ??= [];
  if (!order.includes(playerId)) order.push(playerId);
  const remaining = activeSeats(state);
  if (remaining.length === 1 && order.length < 3) order.push(state.players[remaining[0]!]!.id);
  if (order.length >= Math.min(3, state.players.length)) {
    state.winnerId = order[0]!;
    state.phase = "FINISHED";
    state.unoCatchWindow = null;
  } else if (!remaining.includes(state.currentPlayerIndex)) {
    state.currentPlayerIndex = moveIndex(state, state.currentPlayerIndex);
  }
  return true;
}

function finishAfterPenalty(state: RoundState, firstOut: string | null): void {
  if (!firstOut || finishIfWinner(state, firstOut)) return;
  // A stack can come back around to the first player who emptied their hand.
  const other = state.players.find(p => !p.hand.length && !state.finishOrder?.includes(p.id));
  if (other) finishIfWinner(state, other.id);
}

export function isCardPlayable(
  card: CardInstance,
  discard: CardInstance,
  activeColor: CardColor | null,
): boolean {
  if (card.kind === "WILD" || card.kind === "WILD_DRAW_FOUR") return true;
  if (card.color === activeColor) return true;
  if (card.kind === "NUMBER" && discard.kind === "NUMBER") return card.value === discard.value;
  return card.kind !== "NUMBER" && card.kind === discard.kind;
}

function hasMatchingColor(hand: readonly CardInstance[], activeColor: CardColor | null, excludingId: string): boolean {
  return hand.some((card) => card.id !== excludingId && card.color === activeColor);
}

export function createRound(
  playerIds: readonly string[],
  options: Partial<EngineRules> & { dealerIndex?: number } = {},
  randomIndex?: RandomIndex,
): RoundState {
  if (playerIds.length < 2 || playerIds.length > 10 || new Set(playerIds).size !== playerIds.length) {
    throw new GameRuleError("INVALID_PLAYER_COUNT", "A round requires 2-10 unique players.");
  }

  const rules: EngineRules = { ...DEFAULT_RULES, ...options };
  if (![5, 7, 10].includes(rules.startingHandSize)) {
    throw new GameRuleError("INVALID_HAND_SIZE", "Starting hand must contain 5, 7 or 10 cards.");
  }

  const dealerIndex = options.dealerIndex ?? 0;
  if (!Number.isInteger(dealerIndex) || dealerIndex < 0 || dealerIndex >= playerIds.length) {
    throw new RangeError("Dealer index is outside the player list.");
  }

  const drawPile = shuffleDeck(createGameDeck(), randomIndex);
  const players = playerIds.map((id) => ({ id, hand: [] as CardInstance[], hasCalledUno: false, connected: true }));

  for (let cardIndex = 0; cardIndex < rules.startingHandSize; cardIndex += 1) {
    for (let offset = 1; offset <= players.length; offset += 1) {
      const index = (dealerIndex + offset) % players.length;
      players[index]!.hand.push(drawPile.pop()!);
    }
  }

  let opening = drawPile.pop()!;
  while (opening.kind === "WILD_DRAW_FOUR") {
    drawPile.unshift(opening);
    opening = drawPile.pop()!;
  }

  const state: RoundState = {
    players,
    drawPile,
    discardPile: [opening],
    dealerIndex,
    currentPlayerIndex: (dealerIndex + 1) % players.length,
    direction: 1,
    activeColor: opening.color,
    phase: "AWAITING_PLAY",
    pendingWildFour: null,
    unoCatchWindow: null,
    drawnCardId: null,
    pendingDrawAmount: 0,
    pendingDrawKind: null,
    pendingDrawWinnerId: null,
    finishOrder: [],
    winnerId: null,
    version: 1,
    rules,
  };

  if (opening.kind === "SKIP") state.currentPlayerIndex = moveIndex(state, state.currentPlayerIndex);
  if (opening.kind === "DRAW_TWO") {
    drawMany(state, state.currentPlayerIndex, 2);
    state.currentPlayerIndex = moveIndex(state, state.currentPlayerIndex);
  }
  if (opening.kind === "REVERSE") {
    state.direction = -1;
    state.currentPlayerIndex = dealerIndex;
  }
  if (opening.kind === "WILD") {
    state.activeColor = null;
    state.phase = "AWAITING_OPENING_COLOR";
  }

  return state;
}

export function chooseOpeningColor(state: RoundState, playerId: string, color: CardColor): RoundState {
  const next = cloneState(state);
  if (next.phase !== "AWAITING_OPENING_COLOR") {
    throw new GameRuleError("INVALID_PHASE", "The opening card does not require a color.");
  }
  if (next.players[next.currentPlayerIndex]!.id !== playerId) {
    throw new GameRuleError("OUT_OF_TURN", "Only the opening player may choose the color.");
  }
  next.activeColor = color;
  next.phase = "AWAITING_PLAY";
  next.version += 1;
  return next;
}

export function playCard(state: RoundState, input: PlayCardInput): RoundState {
  const next = cloneState(state);
  if (next.phase === "FINISHED") throw new GameRuleError("ROUND_FINISHED", "The round is finished.");
  const four = next.phase === "AWAITING_WILD_FOUR_RESPONSE" && next.rules.stacking
    ? assertWildFourTarget(next, input.playerId) : null;
  if (next.phase !== "AWAITING_PLAY" && !four) throw new GameRuleError("INVALID_PHASE", "The round is waiting for another decision.");
  const playerIndex = playerIndexById(next, input.playerId);
  const isJumpIn = playerIndex !== next.currentPlayerIndex;
  if (input.callUno) assertUnoCall(next, playerIndex);
  if (isJumpIn && (!next.rules.jumpIn || next.pendingDrawAmount > 0)) {
    throw new GameRuleError("OUT_OF_TURN", "It is not this player's turn.");
  }
  closeExpiredUnoWindow(next);
  const player = next.players[playerIndex]!;
  const handIndex = player.hand.findIndex((card) => card.id === input.cardId);
  if (handIndex === -1) throw new GameRuleError("CARD_NOT_OWNED", "The card is not in this player's hand.");

  const card = player.hand[handIndex]!;
  if (four && card.kind !== "WILD_DRAW_FOUR") {
    throw new GameRuleError("STACK_REQUIRED", "Stack another +4 or respond to the penalty.");
  }
  if (isJumpIn && !exactCardMatch(card, topCard(next))) {
    throw new GameRuleError("OUT_OF_TURN", "Jump-In requires an identical card.");
  }
  if (next.pendingDrawAmount > 0 && card.kind !== next.pendingDrawKind
    && !(next.rules.stacking && card.kind === "WILD_DRAW_FOUR")) {
    throw new GameRuleError("STACK_REQUIRED", "Stack +2 or +4, or take the accumulated penalty.");
  }
  if (next.drawnCardId && card.id !== next.drawnCardId) {
    throw new GameRuleError("MUST_PLAY_DRAWN_CARD", "Only the card drawn this turn may be played.");
  }
  if (!isCardPlayable(card, topCard(next), next.activeColor)) {
    throw new GameRuleError("CARD_NOT_PLAYABLE", "The card does not match color, number or action.");
  }
  if ((card.kind === "WILD" || card.kind === "WILD_DRAW_FOUR") && !input.chosenColor) {
    throw new GameRuleError("COLOR_REQUIRED", "A color is required for a wild card.");
  }

  const wildFourWasLegal = card.kind !== "WILD_DRAW_FOUR"
    ? true
    : !hasMatchingColor(player.hand, next.activeColor, card.id);

  player.hand.splice(handIndex, 1);
  next.discardPile.push(card);
  next.drawnCardId = null;
  player.hasCalledUno = player.hand.length === 1 && (player.hasCalledUno || input.callUno === true);

  if (player.hand.length === 1 && !player.hasCalledUno) {
    next.unoCatchWindow = { targetPlayerId: player.id };
  }

  if (card.kind === "WILD" || card.kind === "WILD_DRAW_FOUR") {
    next.activeColor = input.chosenColor!;
  } else {
    next.activeColor = card.color;
  }

  if (player.hand.length && next.rules.sevenZero && card.kind === "NUMBER" && card.value === 7) {
    if (!input.targetPlayerId) throw new GameRuleError("SWAP_TARGET_REQUIRED", "Choose a player for the seven-card swap.");
    const targetIndex = playerIndexById(next, input.targetPlayerId);
    if (targetIndex === playerIndex || next.finishOrder?.includes(input.targetPlayerId)) throw new GameRuleError("INVALID_SWAP_TARGET", "Choose another active player.");
    [player.hand, next.players[targetIndex]!.hand] = [next.players[targetIndex]!.hand, player.hand];
    next.players[targetIndex]!.hasCalledUno = false;
    if (player.hand.length !== 1) player.hasCalledUno = false;
  }
  if (player.hand.length && next.rules.sevenZero && card.kind === "NUMBER" && card.value === 0) {
    const hands = next.players.map((item) => item.hand);
    for (const i of activeSeats(next)) {
      const recipient = next.players[i]!;
      recipient.hand = hands[moveIndex(next, i, -1)]!;
      if (i !== playerIndex || recipient.hand.length !== 1) recipient.hasCalledUno = false;
    }
  }

  const out = player.hand.length === 0;
  const seats = activeSeats(next);
  // Only the final podium place needs to wait for a draw penalty to resolve.
  const defer = seats.length === 2 || (next.finishOrder?.length ?? 0) >= 2;
  const pendingWinnerId = out && defer ? player.id : null;

  if (card.wildVariant === "SHUFFLE" && !out) {
    const cards = shuffleDeck(next.players.flatMap(p => p.hand));
    next.unoCatchWindow = null;
    for (const p of next.players) {
      p.hand = [];
      p.hasCalledUno = false;
    }
    // Deal to the left first, then resume play in the current direction.
    const first = seats.indexOf(playerIndex) + 1;
    cards.forEach((item, i) => next.players[seats[(first + i) % seats.length]!]!.hand.push(item));
  }

  switch (card.kind) {
    case "SKIP":
      next.currentPlayerIndex = moveIndex(next, playerIndex, 2);
      break;
    case "REVERSE":
      next.direction = next.direction === 1 ? -1 : 1;
      next.currentPlayerIndex = seats.length === 2
        ? playerIndex
        : moveIndex(next, playerIndex);
      break;
    case "DRAW_TWO": {
      const targetIndex = moveIndex(next, playerIndex);
      if (next.rules.stacking) {
        next.pendingDrawAmount = (next.pendingDrawAmount ?? 0) + 2;
        next.pendingDrawKind = "DRAW_TWO";
        next.pendingDrawWinnerId ??= pendingWinnerId;
        next.currentPlayerIndex = targetIndex;
      } else {
        drawMany(next, targetIndex, 2);
        next.currentPlayerIndex = moveIndex(next, targetIndex);
      }
      break;
    }
    case "WILD_DRAW_FOUR": {
      const targetIndex = moveIndex(next, playerIndex);
      next.currentPlayerIndex = targetIndex;
      next.pendingWildFour = {
        amount: (four ? four.amount ?? 4 : next.pendingDrawAmount ?? 0) + 4,
        playedByPlayerId: player.id,
        targetPlayerId: next.players[targetIndex]!.id,
        wasLegal: wildFourWasLegal,
        chosenColor: input.chosenColor!,
        pendingWinnerId: four?.pendingWinnerId ?? next.pendingDrawWinnerId ?? pendingWinnerId,
      };
      next.pendingDrawAmount = 0;
      next.pendingDrawWinnerId = null;
      next.pendingDrawKind = null;
      next.phase = "AWAITING_WILD_FOUR_RESPONSE";
      break;
    }
    default:
      next.currentPlayerIndex = moveIndex(next, playerIndex);
  }

  next.version += 1;
  const penalty = card.kind === "WILD_DRAW_FOUR" || (card.kind === "DRAW_TWO" && next.rules.stacking);
  // Third place closes the table immediately, including a final draw card.
  if (out && penalty && next.finishOrder?.length === 2) {
    drawMany(next, next.currentPlayerIndex, next.pendingWildFour?.amount ?? next.pendingDrawAmount);
    next.pendingWildFour = null;
    next.pendingDrawAmount = 0;
    next.pendingDrawWinnerId = null;
    next.pendingDrawKind = null;
    finishIfWinner(next, player.id);
  } else if (out && !(penalty && defer)) finishIfWinner(next, player.id);
  return next;
}

export function drawCard(state: RoundState, playerId: string): RoundState {
  const next = cloneState(state);
  const playerIndex = assertCanAct(next, playerId);
  closeExpiredUnoWindow(next);
  if (next.drawnCardId) throw new GameRuleError("ALREADY_DREW", "A card was already drawn this turn.");

  if ((next.pendingDrawAmount ?? 0) > 0) {
    drawMany(next, playerIndex, next.pendingDrawAmount);
    const pendingWinnerId = next.pendingDrawWinnerId;
    next.pendingDrawAmount = 0;
    next.pendingDrawKind = null;
    next.pendingDrawWinnerId = null;
    next.currentPlayerIndex = moveIndex(next, playerIndex);
    next.version += 1;
    finishAfterPenalty(next, pendingWinnerId);
    return next;
  }

  const card = drawOne(next);
  const player = next.players[playerIndex]!;
  player.hand.push(card);
  player.hasCalledUno = false;

  if (isCardPlayable(card, topCard(next), next.activeColor)) {
    next.drawnCardId = card.id;
  } else {
    next.currentPlayerIndex = moveIndex(next, playerIndex);
  }

  next.version += 1;
  return next;
}

export function endTurnAfterDraw(state: RoundState, playerId: string): RoundState {
  const next = cloneState(state);
  const playerIndex = assertCanAct(next, playerId);
  if (!next.drawnCardId) throw new GameRuleError("NO_DRAWN_CARD", "No playable drawn card is pending.");
  next.drawnCardId = null;
  next.currentPlayerIndex = moveIndex(next, playerIndex);
  next.version += 1;
  return next;
}

function assertUnoCall(state: RoundState, index: number): void {
  const player = state.players[index]!;
  if (index !== state.currentPlayerIndex || player.hand.length !== 2 || player.hasCalledUno || state.phase === "FINISHED") {
    throw new GameRuleError("UNO_NOT_AVAILABLE", "Call UNO once on your turn with exactly two cards.");
  }
}

export function callUno(state: RoundState, playerId: string): RoundState {
  const next = cloneState(state);
  const index = playerIndexById(next, playerId);
  assertUnoCall(next, index);
  next.players[index]!.hasCalledUno = true;
  next.version += 1;
  return next;
}

export function catchUno(state: RoundState, catchingPlayerId: string): RoundState {
  const next = cloneState(state);
  if (next.finishOrder?.includes(catchingPlayerId)) throw new GameRuleError("UNO_CATCH_NOT_AVAILABLE", "Finished players are spectating.");
  const targetId = next.unoCatchWindow?.targetPlayerId;
  if (!targetId) throw new GameRuleError("UNO_CATCH_NOT_AVAILABLE", "There is no player to catch.");
  if (targetId === catchingPlayerId) throw new GameRuleError("CANNOT_CATCH_SELF", "A player cannot catch themselves.");
  playerIndexById(next, catchingPlayerId);
  const targetIndex = playerIndexById(next, targetId);
  drawMany(next, targetIndex, 4);
  next.unoCatchWindow = null;
  next.version += 1;
  return next;
}

function assertWildFourTarget(state: RoundState, playerId: string): NonNullable<RoundState["pendingWildFour"]> {
  if (state.phase !== "AWAITING_WILD_FOUR_RESPONSE" || !state.pendingWildFour) {
    throw new GameRuleError("INVALID_PHASE", "No Wild Draw Four response is pending.");
  }
  if (state.pendingWildFour.targetPlayerId !== playerId) {
    throw new GameRuleError("NOT_WILD_FOUR_TARGET", "Only the affected player may respond.");
  }
  return state.pendingWildFour;
}

function completeWildFour(state: RoundState, pendingWinnerId: string | null): void {
  closeExpiredUnoWindow(state);
  const targetIndex = state.currentPlayerIndex;
  state.currentPlayerIndex = moveIndex(state, targetIndex);
  state.pendingWildFour = null;
  state.phase = "AWAITING_PLAY";
  finishAfterPenalty(state, pendingWinnerId);
}

export function acceptWildDrawFour(state: RoundState, playerId: string): RoundState {
  const next = cloneState(state);
  const pending = assertWildFourTarget(next, playerId);
  drawMany(next, next.currentPlayerIndex, pending.amount ?? 4);
  completeWildFour(next, pending.pendingWinnerId);
  next.version += 1;
  return next;
}

export function challengeWildDrawFour(state: RoundState, playerId: string): RoundState {
  const next = cloneState(state);
  const pending = assertWildFourTarget(next, playerId);

  if (pending.amount > 4) throw new GameRuleError("INVALID_PHASE", "A stacked +4 cannot be challenged.");
  if (pending.wasLegal) {
    drawMany(next, next.currentPlayerIndex, 6);
  } else {
    const offenderIndex = playerIndexById(next, pending.playedByPlayerId);
    drawMany(next, offenderIndex, 4);
  }

  completeWildFour(next, pending.pendingWinnerId);
  next.version += 1;
  return next;
}

export function projectRoundForPlayer(state: RoundState, viewerId: string): RoundProjection {
  playerIndexById(state, viewerId);
  const pending = state.pendingWildFour
    ? {
        playedByPlayerId: state.pendingWildFour.playedByPlayerId,
        amount: state.pendingWildFour.amount ?? 4,
        targetPlayerId: state.pendingWildFour.targetPlayerId,
        chosenColor: state.pendingWildFour.chosenColor,
        pendingWinnerId: state.pendingWildFour.pendingWinnerId,
      }
    : null;

  return {
    players: state.players.map((player) => ({
      id: player.id,
      cardCount: player.hand.length,
      ...(player.id === viewerId ? { hand: player.hand.map((card) => ({ ...card })) } : {}),
      connected: player.connected,
      hasCalledUno: player.hasCalledUno,
    })),
    topCard: { ...topCard(state) },
    drawPileCount: state.drawPile.length,
    currentPlayerId: state.players[state.currentPlayerIndex]!.id,
    direction: state.direction,
    activeColor: state.activeColor,
    phase: state.phase,
    pendingWildFour: pending,
    unoCatchTargetPlayerId: state.unoCatchWindow?.targetPlayerId ?? null,
    drawnCardId: state.drawnCardId,
    pendingDrawAmount: state.pendingDrawAmount ?? 0,
    pendingDrawKind: state.pendingDrawKind ?? null,
    finishOrder: [...(state.finishOrder ?? [])],
    winnerId: state.winnerId,
    version: state.version,
    rules: state.rules,
  };
}

export function cardPoints(card: CardInstance): number {
  if (card.wildVariant) return 40;
  if (card.kind === "NUMBER") return card.value ?? 0;
  if (card.kind === "WILD" || card.kind === "WILD_DRAW_FOUR") return 50;
  return 20;
}

export function handPoints(state: RoundState, playerId: string): number {
  return state.players.find((player) => player.id === playerId)?.hand.reduce((sum, card) => sum + cardPoints(card), 0) ?? 0;
}
