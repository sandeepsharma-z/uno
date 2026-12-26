import { z } from "zod";

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z2-9]{6}$/, "Enter the 6-character room code using A–Z and 2–9.");

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Enter your name.")
  .min(2, "Use at least 2 characters for your name.")
  .max(24, "Keep your name within 24 characters.")
  .regex(/^[\p{L}\p{N} ._'-]+$/u, "Use letters, numbers, spaces, dots, underscores, apostrophes or hyphens.");

export const createRoomSchema = z.object({
  playerName: displayNameSchema,
  roomName: z.string().trim().min(1, "Enter a room name.").min(2, "Use at least 2 characters for the room name.").max(32, "Keep the room name within 32 characters."),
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
    stacking: z.boolean().default(true),
    sevenZero: z.boolean().default(false),
    jumpIn: z.boolean().default(false),
  }).default({ stacking: true, sevenZero: false, jumpIn: false }),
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
  | "SESSION_SEATED"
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
