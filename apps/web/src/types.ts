export interface RoomPlayer {
  id: string;
  displayName: string;
  seatIndex: number;
  status: "JOINED" | "READY" | "PLAYING" | "DISCONNECTED";
  isHost: boolean;
  score: number;
}

export interface RoomSnapshot {
  id: string;
  code: string;
  name: string;
  status: "WAITING" | "PLAYING" | "FINISHED" | "ABANDONED";
  hostPlayerId: string;
  maxPlayers: number;
  startingHandSize: number;
  gameMode: "QUICK" | "CHAMPIONSHIP";
  scoreTarget: number | null;
  turnTimeoutSeconds: number | null;
  settingsVersion: number;
  viewerPlayerId: string;
  activeMatchId?: string;
  players: RoomPlayer[];
}

export type CardColor = "RED" | "YELLOW" | "GREEN" | "BLUE";
export type CardKind = "NUMBER" | "SKIP" | "REVERSE" | "DRAW_TWO" | "WILD" | "WILD_DRAW_FOUR";

export interface Card {
  wildVariant?: "CUSTOM";
  id: string;
  color: CardColor | null;
  kind: CardKind;
  value: number | null;
}

export interface GamePlayer {
  id: string;
  displayName: string;
  cardCount: number;
  hand?: Card[];
  left?: boolean;
  connected: boolean;
  hasCalledUno: boolean;
}

export interface GameSnapshot {
  match: {
    id: string;
    roomId: string;
    roomCode: string;
    roomName: string;
    hostPlayerId: string | null;
    status: string;
    mode: string;
    stateVersion: string;
  };
  round: {
    id: string;
    number: number;
    state: {
      players: GamePlayer[];
      topCard: Card;
      drawPileCount: number;
      currentPlayerId: string;
      direction: 1 | -1;
      activeColor: CardColor | null;
      phase: string;
      pendingWildFour: { playedByPlayerId: string; targetPlayerId: string; chosenColor: CardColor; amount: number } | null;
      unoCatchTargetPlayerId: string | null;
      drawnCardId: string | null;
      pendingDrawAmount: number;
      pendingDrawKind: "DRAW_TWO" | null;
      finishOrder?: string[];
      winnerId: string | null;
      version: number;
      rules: { startingHandSize: number; stacking: boolean; sevenZero: boolean; jumpIn: boolean };
    };
  };
  lastEventId?: string;
}

export interface RoomEvent {
  eventId: string;
  type: string;
  payload: Record<string, unknown>;
}
