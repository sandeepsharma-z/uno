import {
  acceptWildDrawFour,
  callUno,
  catchUno,
  challengeWildDrawFour,
  chooseOpeningColor,
  createRound,
  drawCard,
  endTurnAfterDraw,
  GameRuleError,
  playCard,
  projectRoundForPlayer,
  type CardColor,
  type RoundState,
} from "@unobash/game-engine";
import { gameActionSchema } from "@unobash/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { db } from "../db.js";
import { ApiProblem } from "../errors.js";
import { Prisma } from "../generated/prisma/client.js";
import { sessionGuard } from "../session.js";

const actionTypeSchema = z.enum([
  "play-card",
  "draw-card",
  "end-turn",
  "choose-opening-color",
  "call-uno",
  "catch-uno",
  "accept-wild-four",
  "challenge-wild-four",
]);

const playPayloadSchema = z.object({
  cardId: z.string().min(1).max(80),
  chosenColor: z.enum(["RED", "YELLOW", "GREEN", "BLUE"]).optional(),
  callUno: z.boolean().optional(),
});

const colorPayloadSchema = z.object({ color: z.enum(["RED", "YELLOW", "GREEN", "BLUE"]) });

export async function gameRoutes(app: FastifyInstance, config: AppConfig): Promise<void> {
  const guard = sessionGuard(config);

  app.get<{ Params: { matchId: string } }>(
    "/api/v1/matches/:matchId/state",
    { preHandler: guard },
    async (request) => {
      const context = await findMatchContext(request.params.matchId, request.sessionContext!.session.id);
      return stateResponse(context.match, context.round, context.playerId, context.playerNames, context.room);
    },
  );

  app.post<{ Params: { matchId: string; actionType: string } }>(
    "/api/v1/matches/:matchId/actions/:actionType",
    { preHandler: guard },
    async (request) => {
      const actionType = actionTypeSchema.parse(request.params.actionType);
      const action = gameActionSchema.parse(request.body);
      const sessionId = request.sessionContext!.session.id;

      return db.$transaction(async (tx) => {
        const matches = await tx.$queryRaw<Array<{ id: string; room_id: string }>>`
          SELECT id, room_id FROM matches WHERE id = ${request.params.matchId} FOR UPDATE
        `;
        const lockedMatch = matches[0];
        if (!lockedMatch) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Match was not found.");

        const actor = await tx.roomPlayer.findUnique({
          where: { roomId_sessionId: { roomId: lockedMatch.room_id, sessionId } },
        });
        if (!actor || !["PLAYING", "DISCONNECTED"].includes(actor.status)) {
          throw new ApiProblem(404, "ROOM_NOT_FOUND", "You are not an active match player.");
        }

        const previous = await tx.turnAction.findUnique({
          where: { roomPlayerId_idempotencyKey: { roomPlayerId: actor.id, idempotencyKey: action.idempotencyKey } },
        });
        const match = await tx.match.findUnique({ where: { id: lockedMatch.id } });
        const room = await tx.room.findUnique({ where: { id: lockedMatch.room_id } });
        const round = await tx.round.findFirst({
          where: { matchId: lockedMatch.id, status: "ACTIVE" },
          orderBy: { roundNumber: "desc" },
        });
        if (!match || !room || !round) throw new ApiProblem(409, "ROOM_STARTED", "No active round exists.");
        const currentState = parseState(round.snapshotJson);
        const roster = await tx.roomPlayer.findMany({
          where: { roomId: match.roomId },
          select: { id: true, displayName: true },
        });
        const playerNames = Object.fromEntries(roster.map((player) => [player.id, player.displayName]));

        if (previous) {
          return { ...stateResponse(match, round, actor.id, playerNames, room), duplicate: true };
        }
        if (action.expectedVersion !== currentState.version) {
          throw new ApiProblem(
            409,
            "STATE_VERSION_CONFLICT",
            "Game state changed. Refreshing to the latest turn.",
            true,
            currentState.version,
          );
        }

        let nextState: RoundState;
        try {
          nextState = applyAction(currentState, actionType, actor.id, action.payload);
        } catch (error) {
          if (error instanceof GameRuleError) {
            const code = ["OUT_OF_TURN", "CARD_NOT_OWNED", "CARD_NOT_PLAYABLE"].includes(error.code)
              ? error.code as "OUT_OF_TURN" | "CARD_NOT_OWNED" | "CARD_NOT_PLAYABLE"
              : "ACTION_ALREADY_RESOLVED";
            throw new ApiProblem(409, code, error.message, true, currentState.version);
          }
          throw error;
        }

        const currentPlayerId = nextState.players[nextState.currentPlayerIndex]!.id;
        const updatedRound = await tx.round.update({
          where: { id: round.id },
          data: {
            currentRoomPlayerId: currentPlayerId,
            direction: nextState.direction,
            activeColor: nextState.activeColor,
            phase: nextState.phase,
            stateVersion: BigInt(nextState.version),
            snapshotJson: toJson(nextState),
            ...(nextState.winnerId
              ? { status: "FINISHED", winnerRoomPlayerId: nextState.winnerId, finishedAt: new Date() }
              : {}),
          },
        });
        const updatedMatch = await tx.match.update({
          where: { id: match.id },
          data: {
            stateVersion: BigInt(nextState.version),
            ...(nextState.winnerId
              ? { status: "FINISHED", winnerRoomPlayerId: nextState.winnerId, finishedAt: new Date() }
              : {}),
          },
        });
        if (nextState.winnerId) {
          await tx.room.update({
            where: { id: match.roomId },
            data: { status: "FINISHED", finishedAt: new Date() },
          });
        }

        await tx.turnAction.create({
          data: {
            matchId: match.id,
            roundId: round.id,
            roomPlayerId: actor.id,
            idempotencyKey: action.idempotencyKey,
            actionType,
            requestPayloadJson: toJson(action.payload),
            resultStatus: "ACCEPTED",
            resultCode: "OK",
            stateVersionBefore: BigInt(currentState.version),
            stateVersionAfter: BigInt(nextState.version),
          },
        });
        const event = await tx.gameEvent.create({
          data: {
            roomId: match.roomId,
            matchId: match.id,
            roundId: round.id,
            stateVersion: BigInt(nextState.version),
            eventType: eventTypeFor(actionType, nextState),
            publicPayloadJson: publicEventPayload(actionType, actor.id, nextState),
            actorRoomPlayerId: actor.id,
          },
        });

        return {
          ...stateResponse(updatedMatch, updatedRound, actor.id, playerNames, room),
          lastEventId: event.id.toString(),
          duplicate: false,
        };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
    },
  );

  app.post<{ Params: { matchId: string } }>(
    "/api/v1/matches/:matchId/restart",
    { preHandler: guard },
    async (request, reply) => {
      const sessionId = request.sessionContext!.session.id;
      const result = await db.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string; room_id: string }>>`
          SELECT id, room_id FROM matches WHERE id = ${request.params.matchId} FOR UPDATE
        `;
        if (!locked[0]) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Match was not found.");

        const match = await tx.match.findUnique({ where: { id: locked[0].id } });
        const room = await tx.room.findUnique({ where: { id: locked[0].room_id } });
        if (!match || !room) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Match was not found.");
        if (match.status !== "FINISHED") {
          throw new ApiProblem(409, "ROOM_STARTED", "The current match is still active.", true);
        }
        const actor = await tx.roomPlayer.findUnique({
          where: { roomId_sessionId: { roomId: room.id, sessionId } },
        });
        if (!actor?.isHost) throw new ApiProblem(403, "NOT_HOST", "Only the host can restart the game.");

        const players = await tx.roomPlayer.findMany({
          where: { roomId: room.id, status: { in: ["PLAYING", "DISCONNECTED"] }, role: "PLAYER" },
          orderBy: { seatIndex: "asc" },
        });
        if (players.length < 2) throw new ApiProblem(409, "NOT_READY", "At least two players are required.", true);

        const engineState = createRound(
          players.map((player) => player.id),
          {
            startingHandSize: room.startingHandSize,
            stacking: readBooleanRule(room.rulesJson, "stacking"),
            sevenZero: readBooleanRule(room.rulesJson, "sevenZero"),
            jumpIn: readBooleanRule(room.rulesJson, "jumpIn"),
          },
        );
        const nextMatch = await tx.match.create({
          data: { roomId: room.id, mode: room.gameMode, rulesSnapshotJson: toJson(room.rulesJson) },
        });
        const nextRound = await tx.round.create({
          data: {
            matchId: nextMatch.id,
            roundNumber: 1,
            dealerRoomPlayerId: players[engineState.dealerIndex]!.id,
            currentRoomPlayerId: players[engineState.currentPlayerIndex]!.id,
            direction: engineState.direction,
            activeColor: engineState.activeColor,
            phase: engineState.phase,
            stateVersion: BigInt(engineState.version),
            snapshotJson: toJson(engineState),
          },
        });
        await tx.room.update({ where: { id: room.id }, data: { status: "PLAYING", finishedAt: null } });
        await tx.roomPlayer.updateMany({
          where: { roomId: room.id, id: { in: players.map((player) => player.id) } },
          data: { status: "PLAYING" },
        });
        const event = await tx.gameEvent.create({
          data: {
            roomId: room.id,
            matchId: nextMatch.id,
            roundId: nextRound.id,
            stateVersion: BigInt(engineState.version),
            eventType: "MATCH_RESTARTED",
            publicPayloadJson: { matchId: nextMatch.id, roundId: nextRound.id },
            actorRoomPlayerId: actor.id,
          },
        });
        return { matchId: nextMatch.id, eventId: event.id.toString() };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
      return reply.code(201).send(result);
    },
  );

  app.get<{ Params: { roomId: string }; Querystring: { after?: string; timeout?: string } }>(
    "/api/v1/rooms/:roomId/events",
    { preHandler: guard },
    async (request) => {
      const membership = await db.roomPlayer.findUnique({
        where: {
          roomId_sessionId: {
            roomId: request.params.roomId,
            sessionId: request.sessionContext!.session.id,
          },
        },
      });
      if (!membership) throw new ApiProblem(404, "ROOM_NOT_FOUND", "You are not a member of this room.");

      const after = parseCursor(request.query.after);
      const timeoutSeconds = Math.min(Math.max(Number(request.query.timeout ?? 25), 0), 25);
      const deadline = Date.now() + timeoutSeconds * 1000;
      let events = await fetchEvents(request.params.roomId, after);

      while (events.length === 0 && Date.now() < deadline && !request.raw.aborted) {
        await delay(Math.min(800, Math.max(deadline - Date.now(), 0)));
        events = await fetchEvents(request.params.roomId, after);
      }

      return {
        events: events.map((event) => ({
          eventId: event.id.toString(),
          roomId: event.roomId,
          stateVersion: event.stateVersion.toString(),
          type: event.eventType,
          occurredAt: event.createdAt.toISOString(),
          payload: event.publicPayloadJson,
        })),
      };
    },
  );
}

function applyAction(
  state: RoundState,
  actionType: z.infer<typeof actionTypeSchema>,
  playerId: string,
  payload: Record<string, unknown>,
): RoundState {
  switch (actionType) {
    case "play-card": {
      const parsed = playPayloadSchema.parse(payload);
      return playCard(state, {
        playerId,
        cardId: parsed.cardId,
        ...(parsed.chosenColor === undefined ? {} : { chosenColor: parsed.chosenColor }),
        ...(parsed.callUno === undefined ? {} : { callUno: parsed.callUno }),
      });
    }
    case "draw-card": return drawCard(state, playerId);
    case "end-turn": return endTurnAfterDraw(state, playerId);
    case "choose-opening-color": {
      const parsed = colorPayloadSchema.parse(payload);
      return chooseOpeningColor(state, playerId, parsed.color as CardColor);
    }
    case "call-uno": return callUno(state, playerId);
    case "catch-uno": return catchUno(state, playerId);
    case "accept-wild-four": return acceptWildDrawFour(state, playerId);
    case "challenge-wild-four": return challengeWildDrawFour(state, playerId);
  }
}

async function findMatchContext(matchId: string, sessionId: string) {
  const match = await db.match.findUnique({ where: { id: matchId } });
  if (!match) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Match was not found.");
  const player = await db.roomPlayer.findUnique({
    where: { roomId_sessionId: { roomId: match.roomId, sessionId } },
  });
  if (!player) throw new ApiProblem(404, "ROOM_NOT_FOUND", "You are not a match member.");
  const round = await db.round.findFirst({ where: { matchId }, orderBy: { roundNumber: "desc" } });
  if (!round) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Round was not found.");
  const roster = await db.roomPlayer.findMany({
    where: { roomId: match.roomId },
    select: { id: true, displayName: true },
  });
  const room = await db.room.findUnique({ where: { id: match.roomId } });
  if (!room) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room was not found.");
  return {
    match,
    room,
    round,
    playerId: player.id,
    playerNames: Object.fromEntries(roster.map((item) => [item.id, item.displayName])),
  };
}

function stateResponse(
  match: { id: string; roomId: string; status: string; mode: string; stateVersion: bigint },
  round: { id: string; roundNumber: number; snapshotJson: Prisma.JsonValue },
  playerId: string,
  playerNames: Record<string, string>,
  room: { code: string; name: string; hostRoomPlayerId: string | null },
) {
  const state = parseState(round.snapshotJson);
  const projection = projectRoundForPlayer(state, playerId);
  return {
    match: {
      id: match.id,
      roomId: match.roomId,
      status: match.status,
      mode: match.mode,
      stateVersion: match.stateVersion.toString(),
      roomCode: room.code,
      roomName: room.name,
      hostPlayerId: room.hostRoomPlayerId,
    },
    round: {
      id: round.id,
      number: round.roundNumber,
      state: {
        ...projection,
        players: projection.players.map((player) => ({
          ...player,
          displayName: playerNames[player.id] ?? "Player",
        })),
      },
    },
  };
}

function readBooleanRule(value: Prisma.JsonValue, key: string): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) && value[key] === true;
}

function parseState(value: Prisma.JsonValue): RoundState {
  return value as unknown as RoundState;
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function eventTypeFor(actionType: string, state: RoundState): string {
  if (state.winnerId) return "ROUND_FINISHED";
  return actionType.replaceAll("-", "_").toUpperCase();
}

function publicEventPayload(actionType: string, playerId: string, state: RoundState): Prisma.InputJsonValue {
  const player = state.players.find((item) => item.id === playerId)!;
  const payload: Record<string, unknown> = {
    playerId,
    actionType,
    cardCount: player.hand.length,
    currentPlayerId: state.players[state.currentPlayerIndex]!.id,
    activeColor: state.activeColor,
  };
  if (actionType === "play-card") payload.topCard = state.discardPile.at(-1);
  if (state.winnerId) payload.winnerId = state.winnerId;
  return toJson(payload);
}

function parseCursor(value: string | undefined): bigint {
  if (!value) return BigInt(0);
  try {
    const cursor = BigInt(value);
    return cursor >= 0 ? cursor : BigInt(0);
  } catch {
    return BigInt(0);
  }
}

async function fetchEvents(roomId: string, after: bigint) {
  return db.gameEvent.findMany({
    where: { roomId, id: { gt: after } },
    orderBy: { id: "asc" },
    take: 100,
  });
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
