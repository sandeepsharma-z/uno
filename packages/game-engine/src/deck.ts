import { randomInt } from "node:crypto";
import type { CardColor, CardInstance, CardKind, RandomIndex } from "./types.js";
import { CARD_COLORS } from "./types.js";

function cardId(color: CardColor | null, kind: CardKind, value: number | null, copy: number): string {
  return [color ?? "WILD", kind, value ?? "X", copy].join("_");
}

export function createClassicDeck(): CardInstance[] {
  const deck: CardInstance[] = [];

  for (const color of CARD_COLORS) {
    deck.push({ id: cardId(color, "NUMBER", 0, 1), color, kind: "NUMBER", value: 0 });

    for (let value = 1; value <= 9; value += 1) {
      for (let copy = 1; copy <= 2; copy += 1) {
        deck.push({ id: cardId(color, "NUMBER", value, copy), color, kind: "NUMBER", value });
      }
    }

    for (const kind of ["SKIP", "REVERSE", "DRAW_TWO"] as const) {
      for (let copy = 1; copy <= 2; copy += 1) {
        deck.push({ id: cardId(color, kind, null, copy), color, kind, value: null });
      }
    }
  }

  for (let copy = 1; copy <= 4; copy += 1) {
    deck.push({ id: cardId(null, "WILD", null, copy), color: null, kind: "WILD", value: null });
    deck.push({
      id: cardId(null, "WILD_DRAW_FOUR", null, copy),
      color: null,
      kind: "WILD_DRAW_FOUR",
      value: null,
    });
  }

  return deck;
}

export function createGameDeck(): CardInstance[] {
  const deck = createClassicDeck();
  // The three customizable cards use the standard color-change house rule.
  for (let copy = 5; copy <= 8; copy++) {
    deck.push({ id: cardId(null, "WILD", null, copy), kind: "WILD", color: null,
      value: null, wildVariant: copy === 5 ? "SHUFFLE" : "CUSTOM" });
  }
  return deck;
}

export const cryptoRandomIndex: RandomIndex = (maxExclusive) => randomInt(maxExclusive);

export function shuffleDeck(
  cards: readonly CardInstance[],
  randomIndex: RandomIndex = cryptoRandomIndex,
): CardInstance[] {
  const shuffled = cards.map((card) => ({ ...card }));

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1);
    if (!Number.isInteger(swapIndex) || swapIndex < 0 || swapIndex > index) {
      throw new RangeError(`Random index ${swapIndex} is invalid for maximum ${index + 1}.`);
    }

    const current = shuffled[index];
    shuffled[index] = shuffled[swapIndex]!;
    shuffled[swapIndex] = current!;
  }

  return shuffled;
}
