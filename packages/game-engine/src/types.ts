export const CARD_COLORS = ["RED", "YELLOW", "GREEN", "BLUE"] as const;
export type CardColor = (typeof CARD_COLORS)[number];

export type CardKind =
  | "NUMBER"
  | "SKIP"
  | "REVERSE"
  | "DRAW_TWO"
  | "WILD"
  | "WILD_DRAW_FOUR";

export interface CardInstance {
  wildVariant?: "SHUFFLE" | "CUSTOM";
  id: string;
  color: CardColor | null;
  kind: CardKind;
  value: number | null;
}

export interface EngineRules {
  startingHandSize: number;
  stacking: boolean;
  sevenZero: boolean;
  jumpIn: boolean;
}

export interface PlayerState {
  id: string;
  hand: CardInstance[];
  hasCalledUno: boolean;
  connected: boolean;
}

export type RoundPhase =
  | "AWAITING_PLAY"
  | "AWAITING_OPENING_COLOR"
  | "AWAITING_WILD_FOUR_RESPONSE"
  | "FINISHED";

export interface PendingWildFour {
  amount: number;
  playedByPlayerId: string;
  targetPlayerId: string;
  wasLegal: boolean;
  chosenColor: CardColor;
  pendingWinnerId: string | null;
}

export interface UnoCatchWindow {
  targetPlayerId: string;
}

export interface RoundState {
  players: PlayerState[];
  drawPile: CardInstance[];
  discardPile: CardInstance[];
  dealerIndex: number;
  currentPlayerIndex: number;
  direction: 1 | -1;
  activeColor: CardColor | null;
  phase: RoundPhase;
  pendingWildFour: PendingWildFour | null;
  unoCatchWindow: UnoCatchWindow | null;
  drawnCardId: string | null;
  pendingDrawAmount: number;
  pendingDrawKind: "DRAW_TWO" | null;
  pendingDrawWinnerId: string | null;
  finishOrder?: string[];
  winnerId: string | null;
  version: number;
  rules: EngineRules;
}

export interface PlayCardInput {
  playerId: string;
  cardId: string;
  chosenColor?: CardColor;
  callUno?: boolean;
  targetPlayerId?: string;
}

export type RandomIndex = (maxExclusive: number) => number;

export interface PlayerProjection {
  id: string;
  cardCount: number;
  hand?: CardInstance[];
  connected: boolean;
  hasCalledUno: boolean;
}

export interface RoundProjection {
  players: PlayerProjection[];
  topCard: CardInstance;
  drawPileCount: number;
  currentPlayerId: string;
  direction: 1 | -1;
  activeColor: CardColor | null;
  phase: RoundPhase;
  pendingWildFour: Omit<PendingWildFour, "wasLegal"> | null;
  unoCatchTargetPlayerId: string | null;
  drawnCardId: string | null;
  pendingDrawAmount: number;
  pendingDrawKind: "DRAW_TWO" | null;
  finishOrder: string[];
  winnerId: string | null;
  version: number;
  rules: EngineRules;
}
