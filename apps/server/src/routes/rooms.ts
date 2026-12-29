import { Prisma, PlayerStatus, RoomStatus } from "../generated/prisma/client.js";
import { createRoomSchema, joinRoomSchema, roomCodeSchema } from "@unobash/contracts";
import { createRound, drawCard, acceptWildDrawFour, challengeWildDrawFour, type RoundState } from "@unobash/game-engine";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { db } from "../db.js";
import { ApiProblem } from "../errors.js";
import { generateRoomCode, normalizeDisplayName } from "../room-code.js";
import { sessionGuard } from "../session.js";

const activeStatuses: PlayerStatus[] = ["JOINED", "READY", "PLAYING", "DISCONNECTED"];

const updateSettingsSchema = createRoomSchema
  .omit({ playerName: true, roomName: true })
  .partial()
  .extend({ roomName: z.string().trim().min(2).max(32).optional() });

export async function roomRoutes(app: FastifyInstance, config: AppConfig): Promise<void> {
  const guard = sessionGuard(config);

  app.post("/api/v1/rooms", { preHandler: guard }, async (request, reply) => {
    const input = createRoomSchema.parse(request.body);
    const sessionId = request.sessionContext!.session.id;
    const expiresAt = new Date(Date.now() + config.ROOM_IDLE_EXPIRY_MINUTES * 60_000);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const result = await db.$transaction(async (tx) => {
          const room = await tx.room.create({
            data: {
              code: generateRoomCode(),
              name: input.roomName,
              maxPlayers: input.maxPlayers,
              startingHandSize: input.startingHandSize,
              gameMode: input.gameMode,
              scoreTarget: input.gameMode === "CHAMPIONSHIP" ? input.scoreTarget : null,
              turnTimeoutSeconds: input.turnTimeoutSeconds,
              rulesJson: input.rules,
              expiresAt,
            },
          });
          const host = await tx.roomPlayer.create({
            data: {
              roomId: room.id,
              sessionId,
              displayName: input.playerName,
              normalizedName: normalizeDisplayName(input.playerName),
              seatIndex: 0,
              isHost: true,
            },
          });
          const updatedRoom = await tx.room.update({
            where: { id: room.id },
            data: { hostRoomPlayerId: host.id },
          });
          await tx.gameEvent.create({
            data: {
              roomId: room.id,
              stateVersion: BigInt(1),
              eventType: "ROOM_CREATED",
              publicPayloadJson: { hostPlayerId: host.id, displayName: host.displayName },
              actorRoomPlayerId: host.id,
            },
          });
          return { room: updatedRoom, player: host };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

        return reply.code(201).send(serializeRoom(result.room, [result.player], result.player.id));
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2002" || error.code === "P2034" || error.code === "P2039")
        ) continue;
        throw error;
      }
    }

    throw new ApiProblem(503, "INTERNAL_ERROR", "Could not allocate a unique room code. Please retry.", true);
  });

  app.post("/api/v1/rooms/join", { preHandler: guard }, async (request, reply) => {
    const input = joinRoomSchema.parse(request.body);
    const sessionId = request.sessionContext!.session.id;

    const result = await db.$transaction(async (tx) => {
      const rooms = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM rooms WHERE code = ${input.roomCode} FOR UPDATE
      `;
      const locked = rooms[0];
      if (!locked) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room code was not found.");

      const room = await tx.room.findUnique({
        where: { id: locked.id },
        include: { players: { orderBy: { seatIndex: "asc" } } },
      });
      if (!room) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room code was not found.");
      if (room.status !== RoomStatus.WAITING) {
        throw new ApiProblem(409, "ROOM_STARTED", "This room has already started.");
      }

      const existingMembership = room.players.find((player) => player.sessionId === sessionId);
      const players = room.players.filter((player) => activeStatuses.includes(player.status));
      if (existingMembership && activeStatuses.includes(existingMembership.status)) {
        if (existingMembership.normalizedName !== normalizeDisplayName(input.playerName)) {
          throw new ApiProblem(409, "SESSION_SEATED", "This session already has a player in the room.");
        }
        return { room, players, playerId: existingMembership.id };
      }
      if (players.length >= room.maxPlayers) throw new ApiProblem(409, "ROOM_FULL", "This room is full.");

      const normalizedName = normalizeDisplayName(input.playerName);
      if (players.some((player) => player.normalizedName === normalizedName)) {
        throw new ApiProblem(409, "NAME_TAKEN", "That player name is already used in this room.");
      }

      const usedSeats = new Set(players.map((player) => player.seatIndex));
      let seatIndex = 0;
      while (usedSeats.has(seatIndex)) seatIndex += 1;

      const player = existingMembership
        ? await tx.roomPlayer.update({
            where: { id: existingMembership.id },
            data: {
              displayName: input.playerName,
              normalizedName,
              seatIndex,
              status: "JOINED",
              leftAt: null,
              disconnectedAt: null,
              connectionVersion: { increment: 1 },
            },
          })
        : await tx.roomPlayer.create({
            data: {
              roomId: room.id,
              sessionId,
              displayName: input.playerName,
              normalizedName,
              seatIndex,
            },
          });

      await tx.gameEvent.create({
        data: {
          roomId: room.id,
          stateVersion: BigInt(room.settingsVersion),
          eventType: "PLAYER_JOINED",
          publicPayloadJson: { playerId: player.id, displayName: player.displayName, seatIndex },
          actorRoomPlayerId: player.id,
        },
      });

      return { room, players: [...players, player].sort((a, b) => a.seatIndex - b.seatIndex), playerId: player.id };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

    return reply.code(200).send(serializeRoom(result.room, result.players, result.playerId));
  });

  app.patch<{ Params: { roomId: string } }>(
    "/api/v1/rooms/:roomId/settings",
    { preHandler: guard },
    async (request) => {
      const input = updateSettingsSchema.parse(request.body);
      const sessionId = request.sessionContext!.session.id;
      return db.$transaction(async (tx) => {
        const room = await tx.room.findUnique({ where: { id: request.params.roomId } });
        if (!room) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room was not found.");
        const actor = await tx.roomPlayer.findUnique({
          where: { roomId_sessionId: { roomId: room.id, sessionId } },
        });
        if (!actor?.isHost) throw new ApiProblem(403, "NOT_HOST", "Only the host can change room settings.");
        if (room.status !== "WAITING") throw new ApiProblem(409, "ROOM_STARTED", "Settings are locked after start.");

        const updated = await tx.room.update({
          where: { id: room.id },
          data: {
            ...(input.roomName === undefined ? {} : { name: input.roomName }),
            ...(input.maxPlayers === undefined ? {} : { maxPlayers: input.maxPlayers }),
            ...(input.startingHandSize === undefined ? {} : { startingHandSize: input.startingHandSize }),
            ...(input.gameMode === undefined ? {} : { gameMode: input.gameMode }),
            ...(input.scoreTarget === undefined ? {} : { scoreTarget: input.scoreTarget }),
            ...(input.turnTimeoutSeconds === undefined ? {} : { turnTimeoutSeconds: input.turnTimeoutSeconds }),
            ...(input.rules === undefined ? {} : { rulesJson: input.rules }),
            settingsVersion: { increment: 1 },
          },
        });
        await tx.gameEvent.create({
          data: {
            roomId: room.id,
            stateVersion: BigInt(updated.settingsVersion),
            eventType: "ROOM_SETTINGS_UPDATED",
            publicPayloadJson: { settingsVersion: updated.settingsVersion },
            actorRoomPlayerId: actor.id,
          },
        });
        const players = await tx.roomPlayer.findMany({
          where: { roomId: room.id, status: { in: activeStatuses } },
          orderBy: { seatIndex: "asc" },
        });
        return serializeRoom(updated, players, actor.id);
      });
    },
  );

  app.post<{ Params: { roomId: string } }>(
    "/api/v1/rooms/:roomId/ready",
    { preHandler: guard },
    async (request) => {
      const sessionId = request.sessionContext!.session.id;
      const { ready } = z.object({ ready: z.boolean().optional() }).parse(request.body ?? {});
      const roomId = request.params.roomId;
      return db.$transaction(async tx => {
        // Serialize changes with Start so a late cancel cannot overwrite PLAYING.
        const [room] = await tx.$queryRaw<Array<{ status: string; settings_version: number }>>`
          SELECT status, settings_version FROM rooms WHERE id = ${roomId} FOR UPDATE
        `;
        const player = await tx.roomPlayer.findUnique({
          where: { roomId_sessionId: { roomId, sessionId } },
        });
        if (!room || !player || !activeStatuses.includes(player.status)) {
          throw new ApiProblem(404, "ROOM_NOT_FOUND", "You are not an active room member.");
        }
        if (room.status !== "WAITING") throw new ApiProblem(409, "ROOM_STARTED", "The match has already started.");
        // Legacy clients sent an empty object to toggle.
        const status = !player.isHost && (ready ?? (player.status !== "READY")) ? "READY" : "JOINED";
        if (player.status !== status) {
          await tx.roomPlayer.update({ where: { id: player.id }, data: { status } });
          await tx.gameEvent.create({ data: {
            roomId, stateVersion: BigInt(room.settings_version), eventType: "PLAYER_READY_CHANGED",
            publicPayloadJson: { playerId: player.id, status }, actorRoomPlayerId: player.id,
          } });
        }
        return { player: { id: player.id, status } };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
    },
  );

  app.post<{ Params: { roomId: string } }>(
    "/api/v1/rooms/:roomId/start",
    { preHandler: guard },
    async (request, reply) => {
      const sessionId = request.sessionContext!.session.id;
      const result = await db.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM rooms WHERE id = ${request.params.roomId} FOR UPDATE
        `;
        if (!locked[0]) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room was not found.");
        const room = await tx.room.findUnique({ where: { id: request.params.roomId } });
        if (!room) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room was not found.");
        if (room.status === "PLAYING") {
          const host = await tx.roomPlayer.findUnique({ where: { roomId_sessionId: { roomId: room.id, sessionId } } });
          if (!host?.isHost) throw new ApiProblem(403, "NOT_HOST", "Only the host can start the match.");
          const active = await tx.match.findFirst({ where: { roomId: room.id, status: "ACTIVE" } });
          if (active) return { matchId: active.id };
        }
        if (room.status !== "WAITING") throw new ApiProblem(409, "ROOM_STARTED", "The match has already started.");
        const players = await tx.roomPlayer.findMany({
          where: { roomId: room.id, status: { in: ["JOINED", "READY"] }, role: "PLAYER" },
          orderBy: { seatIndex: "asc" },
        });
        const actor = players.find((player) => player.sessionId === sessionId);
        if (!actor?.isHost) throw new ApiProblem(403, "NOT_HOST", "Only the host can start the match.");
        if (players.length < 2) throw new ApiProblem(409, "NOT_READY", "At least two players are required.", true);
        const unready = players.filter((player) => !player.isHost && player.status !== "READY");
        if (unready.length > 0) throw new ApiProblem(409, "NOT_READY", "Every player must be ready.", true);

        const engineState = createRound(
          players.map((player) => player.id),
          {
            startingHandSize: room.startingHandSize,
            stacking: readBooleanRule(room.rulesJson, "stacking"),
            sevenZero: readBooleanRule(room.rulesJson, "sevenZero"),
            jumpIn: readBooleanRule(room.rulesJson, "jumpIn"),
          },
        );
        const match = await tx.match.create({
          data: {
            roomId: room.id,
            mode: room.gameMode,
            rulesSnapshotJson: toJson(room.rulesJson),
          },
        });
        const round = await tx.round.create({
          data: {
            matchId: match.id,
            roundNumber: 1,
            dealerRoomPlayerId: players[engineState.dealerIndex]!.id,
            currentRoomPlayerId: players[engineState.currentPlayerIndex]!.id,
            direction: engineState.direction,
            activeColor: engineState.activeColor,
            phase: engineState.phase,
            stateVersion: BigInt(engineState.version),
            snapshotJson: toJson(engineState),
            turnStartedAt: new Date(),
            turnDeadlineAt: room.turnTimeoutSeconds
              ? new Date(Date.now() + room.turnTimeoutSeconds * 1000)
              : null,
          },
        });
        await tx.room.update({ where: { id: room.id }, data: { status: "PLAYING", startedAt: new Date() } });
        await tx.roomPlayer.updateMany({ where: { roomId: room.id, id: { in: players.map((p) => p.id) } }, data: { status: "PLAYING" } });
        const event = await tx.gameEvent.create({
          data: {
            roomId: room.id,
            matchId: match.id,
            roundId: round.id,
            stateVersion: BigInt(engineState.version),
            eventType: "MATCH_STARTED",
            publicPayloadJson: { matchId: match.id, roundId: round.id },
            actorRoomPlayerId: actor.id,
          },
        });
        return { matchId: match.id, roundId: round.id, eventId: event.id.toString() };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
      return reply.code(201).send(result);
    },
  );

  app.post<{ Params: { roomId: string; playerId: string } }>(
    "/api/v1/rooms/:roomId/players/:playerId/remove",
    { preHandler: guard },
    async (request) => {
      const sessionId = request.sessionContext!.session.id;
      return db.$transaction(async (tx) => {
        const room = await tx.room.findUnique({ where: { id: request.params.roomId } });
        if (!room) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room was not found.");
        if (room.status !== "WAITING") throw new ApiProblem(409, "ROOM_STARTED", "Players cannot be removed after start.");
        const actor = await tx.roomPlayer.findUnique({ where: { roomId_sessionId: { roomId: room.id, sessionId } } });
        if (!actor?.isHost) throw new ApiProblem(403, "NOT_HOST", "Only the host can remove a player.");
        if (actor.id === request.params.playerId) throw new ApiProblem(409, "NOT_HOST", "Use leave room to exit as host.");
        const target = await tx.roomPlayer.findFirst({ where: { id: request.params.playerId, roomId: room.id } });
        if (!target || !activeStatuses.includes(target.status)) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Player was not found.");
        await tx.roomPlayer.update({ where: { id: target.id }, data: { status: "KICKED", leftAt: new Date() } });
        await tx.gameEvent.create({
          data: {
            roomId: room.id,
            stateVersion: BigInt(room.settingsVersion),
            eventType: "PLAYER_REMOVED",
            publicPayloadJson: { playerId: target.id },
            actorRoomPlayerId: actor.id,
          },
        });
        return { removedPlayerId: target.id };
      });
    },
  );

  app.post<{ Params: { roomId: string } }>(
    "/api/v1/rooms/:roomId/transfer-host",
    { preHandler: guard },
    async (request) => {
      const input = z.object({ playerId: z.string().uuid() }).parse(request.body);
      const sessionId = request.sessionContext!.session.id;
      return db.$transaction(async (tx) => {
        const room = await tx.room.findUnique({ where: { id: request.params.roomId } });
        if (!room) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room was not found.");
        const actor = await tx.roomPlayer.findUnique({ where: { roomId_sessionId: { roomId: room.id, sessionId } } });
        if (!actor?.isHost) throw new ApiProblem(403, "NOT_HOST", "Only the host can transfer ownership.");
        const target = await tx.roomPlayer.findFirst({ where: { id: input.playerId, roomId: room.id, status: { in: activeStatuses } } });
        if (!target) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Target player was not found.");
        await tx.roomPlayer.update({ where: { id: actor.id }, data: { isHost: false } });
        await tx.roomPlayer.update({ where: { id: target.id }, data: { isHost: true } });
        await tx.room.update({ where: { id: room.id }, data: { hostRoomPlayerId: target.id } });
        await tx.gameEvent.create({
          data: {
            roomId: room.id,
            stateVersion: BigInt(room.settingsVersion),
            eventType: "HOST_TRANSFERRED",
            publicPayloadJson: { previousHostId: actor.id, hostPlayerId: target.id },
            actorRoomPlayerId: actor.id,
          },
        });
        return { hostPlayerId: target.id };
      });
    },
  );

  app.post<{ Params: { roomId: string } }>(
    "/api/v1/rooms/:roomId/leave",
    { preHandler: guard },
    async (request) => {
      const sessionId = request.sessionContext!.session.id;
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${request.params.roomId} FOR UPDATE`;
        const room = await tx.room.findUnique({ where: { id: request.params.roomId } });
        if (!room) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room was not found.");
        const actor = await tx.roomPlayer.findUnique({ where: { roomId_sessionId: { roomId: room.id, sessionId } } });
        if (!actor || !activeStatuses.includes(actor.status)) return { left: true, hostPlayerId: room.hostRoomPlayerId };
        let move;
        if (room.status === "PLAYING") {
          const match = await tx.match.findFirst({ where: { roomId: room.id, status: "ACTIVE" } });
          if (match) {
            const round = await tx.round.findFirstOrThrow({ where: { matchId: match.id, status: "ACTIVE" } });
            const before = round.snapshotJson as unknown as RoundState;
            const passed = before.players[before.currentPlayerIndex]?.id === actor.id;
            const state = withdrawPlayer(before, actor.id);
            const stateVersion = BigInt(state.version);
            const end = state.winnerId ? {
              status: "FINISHED" as const, winnerRoomPlayerId: state.winnerId, finishedAt: new Date()
            } : {};
            await tx.round.update({ where: { id: round.id }, data: {
              stateVersion, phase: state.phase, currentRoomPlayerId: state.players[state.currentPlayerIndex]!.id,
              ...(passed ? { turnStartedAt: new Date(), turnDeadlineAt: room.turnTimeoutSeconds && !state.winnerId
                ? new Date(Date.now() + room.turnTimeoutSeconds * 1000) : null } : {}),
              snapshotJson: state as unknown as Prisma.InputJsonValue, ...end
            } });
            await tx.match.update({ where: { id: match.id }, data: { stateVersion, ...end } });
            if (state.winnerId) await tx.room.update({ where: { id: room.id }, data: { status: "FINISHED", finishedAt: new Date() } });
            move = { matchId: match.id, roundId: round.id, stateVersion };
          }
        }
        await tx.roomPlayer.update({ where: { id: actor.id }, data: { status: "LEFT", leftAt: new Date(), isHost: false } });
        const remaining = await tx.roomPlayer.findMany({
          where: { roomId: room.id, status: { in: activeStatuses }, id: { not: actor.id } },
          orderBy: { joinedAt: "asc" },
        });
        const nextHost = actor.isHost ? remaining[0] : undefined;
        if (nextHost) await tx.roomPlayer.update({ where: { id: nextHost.id }, data: { isHost: true } });
        await tx.room.update({
          where: { id: room.id },
          data: {
            hostRoomPlayerId: nextHost?.id ?? (actor.isHost ? null : room.hostRoomPlayerId),
            ...(remaining.length === 0 ? { status: "ABANDONED", finishedAt: new Date() } : {}),
          },
        });
        await tx.gameEvent.create({
          data: {
            roomId: room.id,
            stateVersion: BigInt(room.settingsVersion),
            ...move,
            eventType: "PLAYER_LEFT",
            publicPayloadJson: { playerId: actor.id, hostPlayerId: nextHost?.id ?? (actor.isHost ? null : room.hostRoomPlayerId) },
            actorRoomPlayerId: actor.id,
          },
        });
        return { left: true, hostPlayerId: nextHost?.id ?? room.hostRoomPlayerId };
      });
    },
  );

  app.get<{ Params: { code: string } }>(
    "/api/v1/rooms/:code",
    { preHandler: guard },
    async (request) => {
      const code = roomCodeSchema.parse(request.params.code);
      const room = await db.room.findUnique({
        where: { code },
        include: {
          players: { where: { status: { in: activeStatuses } }, orderBy: { seatIndex: "asc" } },
          matches: { where: { status: "ACTIVE" }, orderBy: { startedAt: "desc" }, take: 1 },
        },
      });
      if (!room) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room code was not found.");
      const viewer = room.players.find((player) => player.sessionId === request.sessionContext!.session.id);
      if (!viewer) throw new ApiProblem(404, "ROOM_NOT_FOUND", "You are not a member of this room.");
      return serializeRoom(room, room.players, viewer.id, room.matches[0]?.id);
    },
  );
}

function readBooleanRule(value: Prisma.JsonValue, key: string): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) && value[key] === true;
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function serializeRoom(
  room: {
    id: string;
    code: string;
    name: string;
    status: RoomStatus;
    hostRoomPlayerId: string | null;
    maxPlayers: number;
    startingHandSize: number;
    gameMode: string;
    scoreTarget: number | null;
    turnTimeoutSeconds: number | null;
    rulesJson: Prisma.JsonValue;
    settingsVersion: number;
  },
  players: Array<{
    id: string;
    displayName: string;
    seatIndex: number;
    status: PlayerStatus;
    isHost: boolean;
    score: number;
  }>,
  viewerPlayerId: string,
  activeMatchId?: string,
) {
  return {
    room: {
      id: room.id,
      code: room.code,
      name: room.name,
      status: room.status,
      hostPlayerId: room.hostRoomPlayerId,
      maxPlayers: room.maxPlayers,
      startingHandSize: room.startingHandSize,
      gameMode: room.gameMode,
      scoreTarget: room.scoreTarget,
      turnTimeoutSeconds: room.turnTimeoutSeconds,
      rules: room.rulesJson,
      settingsVersion: room.settingsVersion,
      viewerPlayerId,
      ...(activeMatchId === undefined ? {} : { activeMatchId }),
      players: players.map((player) => ({
        id: player.id,
        displayName: player.displayName,
        seatIndex: player.seatIndex,
        status: player.status,
        isHost: player.isHost,
        score: player.score,
      })),
    },
  };
}

// Keep completed places, but never leave an empty seat in the turn rotation.
export function withdrawPlayer(state: RoundState, id: string): RoundState {
  const order = state.finishOrder ??= [];
  const seat = state.players.findIndex(p => p.id === id);
  if (seat < 0 || order.includes(id)) {
    state.version++;
    return state;
  }
  const onTurn = state.currentPlayerIndex === seat;
  if (onTurn && state.pendingWildFour) state = acceptWildDrawFour(state, id);
  else if (onTurn && state.pendingDrawAmount) state = drawCard(state, id);
  else if (state.pendingWildFour?.playedByPlayerId === id && !state.pendingWildFour.wasLegal && state.pendingWildFour.amount === 4) {
    // Resolve an illegal +4 while the offender still has a seat.
    state = challengeWildDrawFour(state, state.pendingWildFour.targetPlayerId);
  } else state.version++;
  if (onTurn) state.drawnCardId = null;
  if (state.unoCatchWindow?.targetPlayerId === id) state.unoCatchWindow = null;
  if (state.pendingDrawWinnerId === id) state.pendingDrawWinnerId = null;
  if (state.pendingWildFour?.pendingWinnerId === id) state.pendingWildFour.pendingWinnerId = null;
  const current = state.players[state.currentPlayerIndex]!;
  const [removed] = state.players.splice(seat, 1);
  state.drawPile.unshift(...removed!.hand);
  const count = state.players.length;
  state.dealerIndex = (state.dealerIndex - Number(seat <= state.dealerIndex) + count) % count;
  const places = state.finishOrder ??= [];
  const active = state.players.filter(p => !places.includes(p.id));
  if (active.length <= 1) {
    if (active.length && places.length < 3) places.push(active[0]!.id);
    state.winnerId = places[0]!;
    state.phase = "FINISHED";
    state.pendingWildFour = null;
    state.pendingDrawAmount = 0;
    state.pendingDrawKind = null;
    state.pendingDrawWinnerId = null;
    state.unoCatchWindow = null;
  }
  let next = state.players.indexOf(current);
  if (next < 0) {
    next = (seat + (state.direction === 1 ? 0 : -1) + count) % count;
    while (!state.winnerId && places.includes(state.players[next]!.id)) {
      next = (next + state.direction + count) % count;
    }
  }
  state.currentPlayerIndex = next;
  return state;
}
