export const deckSize = 112;

export function deckAfterDeal(players: number, cardsEach: number) {
  return deckSize - players * cardsEach;
}
