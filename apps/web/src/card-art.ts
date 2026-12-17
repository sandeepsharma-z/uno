import type { Card, CardColor } from "./types";

export function cardArt(card: Partial<Card>, selectedColor?: CardColor | null) {
  const color = (card.color ?? selectedColor ?? "black").toLowerCase();
  let face: string;
  switch (card.kind) {
    case "NUMBER":
      if (card.value == null) return;
      face = String(card.value);
      break;
    case "DRAW_TWO": face = "draw-2"; break;
    case "REVERSE": face = "reverse"; break;
    case "SKIP": face = "skip"; break;
    case "WILD": face = "wild-card"; break;
    case "WILD_DRAW_FOUR": face = "wild-draw-4"; break;
    default: return;
  }
  return `/game-cards/${color}-${face}.svg`;
}
