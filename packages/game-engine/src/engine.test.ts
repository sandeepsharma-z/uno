import { describe, expect, it } from "vitest";
import {
  acceptWildDrawFour,
  callUno,
  catchUno,
  challengeWildDrawFour,
  createClassicDeck,
  createGameDeck,
  createRound,
  drawCard,
  endTurnAfterDraw,
  handPoints,
  isCardPlayable,
  playCard,
  projectRoundForPlayer,
  shuffleDeck,
} from "./index.js";
import type { CardColor, CardInstance, CardKind, RoundState } from "./types.js";

function card(id: string, color: CardColor | null, kind: CardKind, value: number | null = null): CardInstance {
  return { id, color, kind, value };
}

function fixture(overrides: Partial<RoundState> = {}): RoundState {
  return {
    players: [
      {
        id: "p1",
        hand: [card("red-3", "RED", "NUMBER", 3), card("wild", null, "WILD")],
        hasCalledUno: false,
        connected: true,
      },
      {
        id: "p2",
        hand: [card("blue-3", "BLUE", "NUMBER", 3), card("green-8", "GREEN", "NUMBER", 8)],
        hasCalledUno: false,
        connected: true,
      },
      {
        id: "p3",
        hand: [card("yellow-4", "YELLOW", "NUMBER", 4), card("blue-7", "BLUE", "NUMBER", 7)],
        hasCalledUno: false,
        connected: true,
      },
    ],
    drawPile: [
      card("draw-blue-5", "BLUE", "NUMBER", 5),
      card("draw-red-8", "RED", "NUMBER", 8),
      card("draw-yellow-1", "YELLOW", "NUMBER", 1),
      card("draw-green-1", "GREEN", "NUMBER", 1),
      card("draw-blue-1", "BLUE", "NUMBER", 1),
      card("draw-red-1", "RED", "NUMBER", 1),
    ],
    discardPile: [card("top-red-7", "RED", "NUMBER", 7)],
    dealerIndex: 2,
    currentPlayerIndex: 0,
    direction: 1,
    activeColor: "RED",
    phase: "AWAITING_PLAY",
    pendingWildFour: null,
    unoCatchWindow: null,
    drawnCardId: null,
    pendingDrawAmount: 0,
    pendingDrawKind: null,
    pendingDrawWinnerId: null,
    winnerId: null,
    version: 1,
    rules: { startingHandSize: 7, stacking: false, sevenZero: false, jumpIn: false },
    ...overrides,
  };
}

describe("classic deck", () => {
  it("creates 108 unique physical cards", () => {
    const deck = createClassicDeck();
    expect(deck).toHaveLength(108);
    expect(deck.filter(item => item.kind === "REVERSE")).toHaveLength(8);
    expect(new Set(deck.map((item) => item.id))).toHaveLength(108);
    expect(deck.filter((item) => item.kind === "WILD")).toHaveLength(4);
    expect(deck.filter((item) => item.kind === "WILD_DRAW_FOUR")).toHaveLength(4);
  });

  it("supports deterministic Fisher-Yates shuffling", () => {
    const source = createClassicDeck().slice(0, 5);
    const shuffled = shuffleDeck(source, () => 0);
    expect(shuffled.map((item) => item.id)).not.toEqual(source.map((item) => item.id));
    expect(source[0]!.id).not.toBe(shuffled[0]!.id);
  });
});

describe("112-card rounds", () => {
  it("accounts for every card at every supported player count and hand size", () => {
    const deck = createGameDeck();
    expect(deck.filter(c => c.wildVariant === "SHUFFLE")).toHaveLength(1);
    expect(deck.filter(c => c.wildVariant === "CUSTOM")).toHaveLength(3);
    for (let count = 2; count <= 10; count++) {
      for (const startingHandSize of [5, 7, 10]) {
        const ids = Array.from({ length: count }, (_, i) => String(i));
        const round = createRound(ids, { startingHandSize });
        const extra = round.discardPile[0]!.kind === "DRAW_TWO" ? 2 : 0;
        expect(round.drawPile.length).toBe(112 - count * startingHandSize - 1 - extra);
        round.players.forEach((p, i) => expect(p.hand.length).toBe(startingHandSize + (i === 1 ? extra : 0)));
        const cards = [...round.drawPile, ...round.discardPile, ...round.players.flatMap(p => p.hand)];
        expect(new Set(cards.map(c => c.id)).size).toBe(112);
      }
    }
  });

  it("redistributes existing hands starting on the left and keeps the chosen color", () => {
    const state = fixture();
    const shuffle = createGameDeck().find(c => c.wildVariant === "SHUFFLE")!;
    state.players[0]!.hand[1] = shuffle;
    const next = playCard(state, { playerId: "p1", cardId: shuffle.id, chosenColor: "BLUE" });
    expect(next.players.map(p => p.hand.length)).toEqual([1, 2, 2]);
    expect(next.players.flatMap(p => p.hand.map(c => c.id)).sort()).toEqual(
      state.players.flatMap(p => p.hand.filter(c => c !== shuffle).map(c => c.id)).sort());
    expect(next.activeColor).toBe("BLUE");
    expect(next.unoCatchWindow).toBeNull();
    expect(next.drawPile).toEqual(state.drawPile);
  });
});

describe("playability", () => {
  const top = card("top", "RED", "NUMBER", 7);

  it("matches by color, number or wild", () => {
    expect(isCardPlayable(card("a", "RED", "NUMBER", 2), top, "RED")).toBe(true);
    expect(isCardPlayable(card("b", "BLUE", "NUMBER", 7), top, "RED")).toBe(true);
    expect(isCardPlayable(card("c", null, "WILD"), top, "RED")).toBe(true);
    expect(isCardPlayable(card("d", "BLUE", "NUMBER", 2), top, "RED")).toBe(false);
  });
});

describe("podium", () => {
  function race(n: number) {
    const state = createRound(Array.from({length: n}, (_, i) => String(i)));
    Object.assign(state, { phase: "AWAITING_PLAY", currentPlayerIndex: 0, activeColor: "RED", direction: 1,
      discardPile: [card("top", "RED", "NUMBER", 0)] });
    state.players.forEach(p => p.hand = [card(p.id, "RED", "NUMBER", 1)]);
    return state;
  }
  for (let n = 2; n <= 10; n++) {
    it(`locks the podium in play order for ${n} seats`, () => {
      let state = race(n);
      state.currentPlayerIndex = n - 1;
      for (let i = 0; i < Math.min(3, n - 1); i++) {
        expect(state.winnerId).toBeNull();
        const id = String((n - 1 + i) % n);
        state = playCard(state, {playerId: id, cardId: id});
      }
      expect(state.phase).toBe("FINISHED");
      expect(state.winnerId).toBe(String(n - 1));
      expect(projectRoundForPlayer(state, "0").finishOrder).toEqual([String(n - 1), "0", "1"].slice(0, n));
    });
  }
  it("ends immediately when third place goes out with a +4", () => {
    let state = race(5);
    state.players[2]!.hand = [card("four", null, "WILD_DRAW_FOUR")];
    state = playCard(state, { playerId: "0", cardId: "0" });
    state = playCard(state, { playerId: "1", cardId: "1" });
    state = playCard(state, { playerId: "2", cardId: "four", chosenColor: "BLUE" });
    expect(state.phase).toBe("FINISHED");
    expect(state.finishOrder).toEqual(["0", "1", "2"]);
    expect(state.pendingWildFour).toBeNull();
    expect(state.players[3]!.hand).toHaveLength(5);
  });

  it("keeps finishers out of the shuffle and two-player reverse", () => {
    let state = race(3);
    state.players[1]!.hand.push({...card("s", null, "WILD"), wildVariant: "SHUFFLE"});
    state.players[2]!.hand.push(card("extra", "RED", "SKIP"));
    state = playCard(state, {playerId:"0", cardId:"0"});
    const shuffled = playCard(state, {playerId:"1", cardId:"s", chosenColor:"GREEN"});
    expect(shuffled.players.map(p => p.hand.length)).toEqual([0,1,2]);
    state.players[1]!.hand[0] = card("r","RED","REVERSE");
    expect(playCard(state, {playerId:"1",cardId:"r"}).currentPlayerIndex).toBe(1);
  });
  it("skips a finisher after a penalty and settles the final penalty automatically", () => {
    let state = race(5);
    state.players[0]!.hand = [card("two","RED","DRAW_TWO")];
    state.players[3]!.hand = [card("four",null,"WILD_DRAW_FOUR")];
    state = playCard(state, {playerId:"0",cardId:"two"});
    state = drawCard(state, "1");
    state = playCard(state, {playerId:"2",cardId:"2"});
    state = playCard(state, {playerId:"3",cardId:"four",chosenColor:"BLUE"});
    expect(state.players[4]!.hand).toHaveLength(5);
    expect(state.phase).toBe("FINISHED");
    expect(state.finishOrder).toEqual(["0","2","3"]);
    expect(state.winnerId).toBe("0");
  });
});

describe("turn actions", () => {
  it("plays a matching card and opens an UNO catch window", () => {
    const next = playCard(fixture(), { playerId: "p1", cardId: "red-3" });
    expect(next.players[0]!.hand).toHaveLength(1);
    expect(next.currentPlayerIndex).toBe(1);
    expect(next.unoCatchWindow?.targetPlayerId).toBe("p1");
    expect(next.activeColor).toBe("RED");
  });

  it("rejects standalone and inline UNO calls off turn or with three cards", () => {
    const state = fixture();
    state.rules.jumpIn = true;
    state.players[1]!.hand[0] = { ...state.discardPile.at(-1)!, id: "jump" };
    expect(() => callUno(state, "p2")).toThrow(/on your turn/);
    expect(() => playCard(state, { playerId: "p2", cardId: "jump", callUno: true })).toThrow(/on your turn/);
    state.players[0]!.hand.push(card("third", "RED", "NUMBER", 1));
    expect(() => callUno(state, "p1")).toThrow(/exactly two/);
    expect(() => playCard(state, { playerId: "p1", cardId: "red-3", callUno: true })).toThrow(/exactly two/);
  });

  it("allows UNO to be declared as part of the play", () => {
    const next = playCard(fixture(), { playerId: "p1", cardId: "red-3", callUno: true });
    expect(next.players[0]!.hasCalledUno).toBe(true);
    expect(next.unoCatchWindow).toBeNull();
  });

  it("adds four cards once for a missed UNO without changing the turn", () => {
    const played = playCard(fixture(), { playerId: "p1", cardId: "red-3" });
    const caught = catchUno(played, "p2");
    expect(caught.players[0]!.hand).toHaveLength(5);
    expect(caught.drawPile.length).toBe(played.drawPile.length - 4);
    expect(caught.currentPlayerIndex).toBe(played.currentPlayerIndex);
    expect(() => catchUno(caught, "p3")).toThrow();
    expect(caught.unoCatchWindow).toBeNull();
  });

  it("requires a two-card call before playing and rejects duplicate or late calls", () => {
    const called = callUno(fixture(), "p1");
    expect(() => callUno(called, "p1")).toThrow();
    const played = playCard(called, { playerId: "p1", cardId: "red-3" });
    expect(played.players[0]!.hasCalledUno).toBe(true);
    expect(() => catchUno(played, "p2")).toThrow();
    const missed = playCard(fixture(), { playerId: "p1", cardId: "red-3" });
    expect(() => callUno(missed, "p1")).toThrow();
    expect(() => catchUno(drawCard(missed, "p2"), "p3")).toThrow();
    const drawn = drawCard(called, "p1");
    expect(drawn.players[0]!.hasCalledUno).toBe(false);
    expect(() => callUno(drawn, "p1")).toThrow();
  });

  it("keeps a playable drawn card pending and permits ending the turn", () => {
    const state = fixture({
      drawPile: [card("draw-red-9", "RED", "NUMBER", 9)],
    });
    const drawn = drawCard(state, "p1");
    expect(drawn.drawnCardId).toBe("draw-red-9");
    expect(drawn.currentPlayerIndex).toBe(0);
    const ended = endTurnAfterDraw(drawn, "p1");
    expect(ended.currentPlayerIndex).toBe(1);
    expect(ended.drawnCardId).toBeNull();
  });

  it("automatically advances after drawing an unplayable card", () => {
    const state = fixture({
      drawPile: [card("draw-blue-9", "BLUE", "NUMBER", 9)],
    });
    const next = drawCard(state, "p1");
    expect(next.currentPlayerIndex).toBe(1);
    expect(next.drawnCardId).toBeNull();
  });

  it("applies skip", () => {
    const state = fixture();
    state.players[0]!.hand = [card("red-skip", "RED", "SKIP"), card("spare", "BLUE", "NUMBER", 1)];
    const next = playCard(state, { playerId: "p1", cardId: "red-skip" });
    expect(next.currentPlayerIndex).toBe(2);
  });

  it("reverses direction", () => {
    const state = fixture();
    state.players[0]!.hand = [card("red-reverse", "RED", "REVERSE"), card("spare", "BLUE", "NUMBER", 1)];
    const next = playCard(state, { playerId: "p1", cardId: "red-reverse" });
    expect(next.direction).toBe(-1);
    expect(next.currentPlayerIndex).toBe(2);
  });

  it("makes reverse act like skip in a two-player round", () => {
    const state = fixture({ players: fixture().players.slice(0, 2) });
    state.players[0]!.hand = [card("red-reverse", "RED", "REVERSE"), card("spare", "BLUE", "NUMBER", 1)];
    const next = playCard(state, { playerId: "p1", cardId: "red-reverse" });
    expect(next.currentPlayerIndex).toBe(0);
  });

  it("stacks draw twos and applies the accumulated penalty", () => {
    const state = fixture({ rules: { startingHandSize: 7, stacking: true, sevenZero: false, jumpIn: false } });
    state.players[0]!.hand = [card("red-d2", "RED", "DRAW_TWO"), card("spare-a", "BLUE", "NUMBER", 1)];
    state.players[1]!.hand = [card("blue-d2", "BLUE", "DRAW_TWO"), card("spare-b", "GREEN", "NUMBER", 1)];
    const first = playCard(state, { playerId: "p1", cardId: "red-d2" });
    const second = playCard(first, { playerId: "p2", cardId: "blue-d2" });
    const resolved = drawCard(second, "p3");
    expect(resolved.players[2]!.hand).toHaveLength(6);
    expect(resolved.pendingDrawAmount).toBe(0);
    expect(resolved.currentPlayerIndex).toBe(0);
    first.players[1]!.hand.push(card("four", null, "WILD_DRAW_FOUR"));
    expect(() => playCard(first, { playerId: "p2", cardId: "four" })).toThrow();
    const mixed = playCard(first, { playerId: "p2", cardId: "four", chosenColor: "GREEN" });
    expect(mixed.pendingDrawAmount).toBe(0);
    expect(mixed.pendingWildFour?.amount).toBe(6);
    expect(mixed.activeColor).toBe("GREEN");
    expect(() => challengeWildDrawFour(mixed, "p3")).toThrow();
    const accepted = acceptWildDrawFour(mixed, "p3");
    expect(accepted.players[2]!.hand).toHaveLength(8);
    expect(accepted.currentPlayerIndex).toBe(0);
  });

  it("stacks only +4, requires a color each time and skips the player drawing eight", () => {
    const state = fixture();
    state.rules.stacking = true;
    state.players[0]!.hand[0] = card("a", null, "WILD_DRAW_FOUR");
    state.players[1]!.hand = [card("b", null, "WILD_DRAW_FOUR"), card("two", "BLUE", "DRAW_TWO")];
    state.drawPile.push(card("d7", "RED", "SKIP"), card("d8", "RED", "SKIP"));
    const first = playCard(state, { playerId: "p1", cardId: "a", chosenColor: "BLUE" });
    expect(() => playCard(first, { playerId: "p2", cardId: "two" })).toThrow();
    expect(() => playCard(first, { playerId: "p2", cardId: "b" })).toThrow();
    const second = playCard(callUno(first, "p2"), { playerId: "p2", cardId: "b", chosenColor: "GREEN" });
    expect(second.unoCatchWindow).toBeNull();
    expect(second.activeColor).toBe("GREEN");
    expect(projectRoundForPlayer(second, "p3").pendingWildFour?.amount).toBe(8);
    expect(() => challengeWildDrawFour(second, "p3")).toThrow();
    expect(() => drawCard(second, "p3")).toThrow();
    const resolved = acceptWildDrawFour(second, "p3");
    expect(resolved.players[2]!.hand).toHaveLength(10);
    expect(resolved.currentPlayerIndex).toBe(0);
    expect(resolved.pendingWildFour).toBeNull();
    expect(resolved.phase).toBe("AWAITING_PLAY");
  });

  it("resolves the full penalty before a last-card stack declares a winner", () => {
    const state = fixture();
    state.rules.stacking = true;
    state.players.pop();
    state.players[0]!.hand = [card("a", "RED", "DRAW_TWO")];
    state.players[1]!.hand = [card("b", "BLUE", "DRAW_TWO")];
    const first = playCard(state, { playerId: "p1", cardId: "a" });
    const second = playCard(first, { playerId: "p2", cardId: "b" });
    expect(second.winnerId).toBeNull();
    const resolved = drawCard(second, "p1");
    expect(resolved.players[0]!.hand).toHaveLength(4);
    expect(resolved.winnerId).toBe("p2");
  });

  it("supports an identical out-of-turn jump-in", () => {
    const state = fixture({ rules: { startingHandSize: 7, stacking: false, sevenZero: false, jumpIn: true } });
    state.discardPile = [card("top", "BLUE", "NUMBER", 3)];
    state.activeColor = "BLUE";
    const next = playCard(state, { playerId: "p2", cardId: "blue-3" });
    expect(next.discardPile.at(-1)?.id).toBe("blue-3");
    expect(next.currentPlayerIndex).toBe(2);
  });

  it("swaps hands on seven and rotates hands on zero", () => {
    const seven = fixture({ rules: { startingHandSize: 7, stacking: false, sevenZero: true, jumpIn: false } });
    seven.players[0]!.hand = [card("red-7", "RED", "NUMBER", 7), card("own", "RED", "NUMBER", 1)];
    const swapped = playCard(seven, { playerId: "p1", cardId: "red-7", targetPlayerId: "p2" });
    expect(swapped.players[0]!.hand.map((item) => item.id)).toEqual(["blue-3", "green-8"]);
    expect(swapped.players[1]!.hand.map((item) => item.id)).toEqual(["own"]);

    const zero = fixture({ rules: { startingHandSize: 7, stacking: false, sevenZero: true, jumpIn: false } });
    zero.players[0]!.hand = [card("red-0", "RED", "NUMBER", 0), card("p1-card", "RED", "NUMBER", 1)];
    const rotated = playCard(zero, { playerId: "p1", cardId: "red-0" });
    expect(rotated.players[1]!.hand.map((item) => item.id)).toEqual(["p1-card"]);
  });
});

describe("Wild Draw Four", () => {
  it("penalizes the challenger with six when the play was legal", () => {
    const state = fixture();
    state.players[0]!.hand = [card("plus-four", null, "WILD_DRAW_FOUR"), card("blue-2", "BLUE", "NUMBER", 2)];
    const played = playCard(state, {
      playerId: "p1",
      cardId: "plus-four",
      chosenColor: "GREEN",
    });
    expect(played.phase).toBe("AWAITING_WILD_FOUR_RESPONSE");
    const resolved = challengeWildDrawFour(played, "p2");
    expect(resolved.players[1]!.hand).toHaveLength(8);
    expect(resolved.currentPlayerIndex).toBe(2);
    expect(resolved.activeColor).toBe("GREEN");
  });

  it("penalizes the offender with four when the play was illegal", () => {
    const state = fixture();
    state.players[0]!.hand = [card("plus-four", null, "WILD_DRAW_FOUR"), card("red-2", "RED", "NUMBER", 2)];
    const played = playCard(state, {
      playerId: "p1",
      cardId: "plus-four",
      chosenColor: "BLUE",
    });
    const resolved = challengeWildDrawFour(played, "p2");
    expect(resolved.players[0]!.hand).toHaveLength(5);
    expect(resolved.players[1]!.hand).toHaveLength(2);
  });

  it("draws four when accepted", () => {
    const state = fixture();
    state.players[0]!.hand = [card("plus-four", null, "WILD_DRAW_FOUR"), card("blue-2", "BLUE", "NUMBER", 2)];
    const played = playCard(state, {
      playerId: "p1",
      cardId: "plus-four",
      chosenColor: "YELLOW",
    });
    const resolved = acceptWildDrawFour(played, "p2");
    expect(resolved.players[1]!.hand).toHaveLength(6);
    expect(resolved.currentPlayerIndex).toBe(2);
  });
});

describe("private projections", () => {
  it("includes only the viewer's hand", () => {
    const projected = projectRoundForPlayer(fixture(), "p1");
    expect(projected.players[0]!.hand).toHaveLength(2);
    expect(projected.players[1]!.hand).toBeUndefined();
    expect(projected.players[1]!.cardCount).toBe(2);
  });
});

describe("championship scoring", () => {
  it("uses official number, action and wild card values", () => {
    const state = fixture();
    state.players[0]!.hand = [
      card("number", "RED", "NUMBER", 8),
      card("skip", "BLUE", "SKIP"),
      card("wild-score", null, "WILD"),
    ];
    expect(handPoints(state, "p1")).toBe(78);
  });
});
