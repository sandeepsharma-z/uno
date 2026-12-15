export type GameRuleErrorCode =
  | "INVALID_PLAYER_COUNT"
  | "INVALID_HAND_SIZE"
  | "ROUND_FINISHED"
  | "OUT_OF_TURN"
  | "CARD_NOT_OWNED"
  | "CARD_NOT_PLAYABLE"
  | "COLOR_REQUIRED"
  | "INVALID_PHASE"
  | "ALREADY_DREW"
  | "MUST_PLAY_DRAWN_CARD"
  | "NO_DRAWN_CARD"
  | "UNO_NOT_AVAILABLE"
  | "UNO_CATCH_NOT_AVAILABLE"
  | "CANNOT_CATCH_SELF"
  | "NOT_WILD_FOUR_TARGET"
  | "STACK_REQUIRED"
  | "SWAP_TARGET_REQUIRED"
  | "INVALID_SWAP_TARGET";

export class GameRuleError extends Error {
  constructor(
    public readonly code: GameRuleErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "GameRuleError";
  }
}
