import { z } from "zod";

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z2-9]{6}$/, "Room code must contain six letters or digits.");

export const displayNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(24)
  .regex(/^[\p{L}\p{N} ._'-]+$/u, "Display name contains unsupported characters.");

export const createRoomSchema = z.object({
  playerName: displayNameSchema,
  roomName: z.string().trim().min(2).max(32),
  maxPlayers: z.number().int().min(2).max(10).default(4),
  startingHandSize: z.union([z.literal(5), z.literal(7), z.literal(10)]).default(7),
  gameMode: z.enum(["QUICK", "CHAMPIONSHIP"]).default("QUICK"),
  scoreTarget: z.union([z.literal(200), z.literal(300), z.literal(500)]).default(500),
  turnTimeoutSeconds: z.union([
    z.null(),
    z.literal(15),
    z.literal(30),
    z.literal(45),
    z.literal(60),
  ]).default(null),
  rules: z.object({
    stacking: z.boolean().default(false),
    sevenZero: z.boolean().default(false),
    jumpIn: z.boolean().default(false),
  }).default({ stacking: false, sevenZero: false, jumpIn: false }),
});

export const joinRoomSchema = z.object({
  playerName: displayNameSchema,
  roomCode: roomCodeSchema,
});

export const gameActionSchema = z.object({
  idempotencyKey: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
  payload: z.record(z.string(), z.unknown()).default({}),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type JoinRoomInput = z.infer<typeof joinRoomSchema>;
export type GameActionInput = z.infer<typeof gameActionSchema>;

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "ROOM_NOT_FOUND"
  | "ROOM_FULL"
  | "ROOM_STARTED"
  | "NAME_TAKEN"
  | "NOT_HOST"
  | "NOT_READY"
  | "OUT_OF_TURN"
  | "CARD_NOT_OWNED"
  | "CARD_NOT_PLAYABLE"
  | "STATE_VERSION_CONFLICT"
  | "ACTION_ALREADY_RESOLVED"
  | "SESSION_EXPIRED"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    requestId: string;
    currentVersion?: number;
    recoverable: boolean;
  };
}

export interface GameEvent<TPayload = Record<string, unknown>> {
  eventId: number;
  roomId: string;
  stateVersion: number;
  type: string;
  occurredAt: string;
  payload: TPayload;
}
