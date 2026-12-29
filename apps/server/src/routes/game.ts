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
  handPoints,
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
  targetPlayerId: z.string().uuid().optional(),
});

const colorPayloadSchema = z.object({ color: z.enum(["RED", "YELLOW", "GREEN", "BLUE"]) });

export async function gameRoutes(app: FastifyInstance, config: AppConfig): Promise<void> {
  const guard = sessionGuard(config);

  app.get<{ Params: { matchId: string } }>(
    "/api/v1/matches/:matchId/state",
    { preHandler: guard },
    async (request) => {
      await resolveExpiredTurn({ matchId: request.params.matchId });
      // Read the cursor first so a concurrent play cannot be skipped during initial load.
      const latest = await db.gameEvent.findFirst({
        where: { matchId: request.params.matchId }, orderBy: { id: "desc" }, select: { id: true },
      });
      const context = await findMatchContext(request.params.matchId, request.sessionContext!.session.id, config.RECONNECT_GRACE_SECONDS);
      return { ...stateResponse(context.match, context.round, context.playerId, context.membersById, context.room, context.playerPresence), lastEventId: latest?.id.toString() ?? "0" };
    },
  );

  app.post<{ Params: { matchId: string; actionType: string } }>(
    "/api/v1/matches/:matchId/actions/:actionType",
    { preHandler: guard },
    async (request, reply) => {
      const started = performance.now();
      const actionType = actionTypeSchema.parse(request.params.actionType);
      const action = gameActionSchema.parse(request.body);
      const sessionId = request.sessionContext!.session.id;

      let committed: RecentMove | undefined;
      const result = await db.$transaction(async (tx) => {
        // Read the locked round, rules and retry key in one database round trip.
        const [row] = await tx.$queryRaw<Array<{
          id: string; roomId: string; mode: string; status: string; stateVersion: bigint;
          code: string; name: string; hostRoomPlayerId: string | null; startingHandSize: number;
          turnTimeoutSeconds: number | null; scoreTarget: number | null; rules: string;
          roundId: string; roundNumber: number; snapshot: string; actorId: string; retry: string | null; priorId: bigint | null;
        }>>`
          SELECT m.id, m.room_id AS roomId, m.mode, m.status, m.state_version AS stateVersion,
            r.code, r.name, r.host_room_player_id AS hostRoomPlayerId, r.starting_hand_size AS startingHandSize,
            r.turn_timeout_seconds AS turnTimeoutSeconds, r.score_target AS scoreTarget,
            CAST(r.rules_json AS CHAR) AS rules, rd.id AS roundId, rd.round_number AS roundNumber,
            CAST(rd.snapshot_json AS CHAR) AS snapshot, p.id AS actorId, a.id AS retry,
            (SELECT MAX(e.id) FROM game_events e WHERE e.room_id = m.room_id) AS priorId
          FROM matches m
          JOIN rooms r ON r.id = m.room_id
          JOIN rounds rd ON rd.match_id = m.id AND rd.round_number = m.current_round_number AND rd.status = 'ACTIVE'
          JOIN room_players p ON p.room_id = m.room_id AND p.session_id = ${sessionId} AND p.status IN ('PLAYING','DISCONNECTED')
          LEFT JOIN turn_actions a ON a.room_player_id = p.id AND a.idempotency_key = ${action.idempotencyKey}
          WHERE m.id = ${request.params.matchId} FOR UPDATE
        `;
        if (!row) throw new ApiProblem(409, "ROOM_STARTED", "No active round for this player.");
        const actor = { id: row.actorId };
        const previous = row.retry;
        const match = row;
        const room = { ...row, id: row.roomId, rulesJson: JSON.parse(row.rules) as Prisma.JsonValue };
        const round = { id: row.roundId, roundNumber: row.roundNumber, snapshotJson: JSON.parse(row.snapshot) as Prisma.JsonValue };
        const currentState = parseState(round.snapshotJson);
        const members = await tx.roomPlayer.findMany({
          where: { roomId: match.roomId, status: { in: ["PLAYING", "DISCONNECTED", "LEFT"] } },
          orderBy: { seatIndex: "asc" },
          select: { id: true, displayName: true, status: true, score: true },
        });
        const roster = members.filter(member => member.status !== "LEFT");
        const membersById = Object.fromEntries(members.map(member => [member.id, member]));

        if (previous) {
          return { ...stateResponse(match, round, actor.id, membersById, room), duplicate: true };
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

        let finishMatch = Boolean(nextState.winnerId);
        let championshipComplete = false;
        if (nextState.winnerId && match.mode === "CHAMPIONSHIP") {
          const pointsAwarded = nextState.players
            .filter((player) => player.id !== nextState.winnerId)
            .reduce((total, player) => total + handPoints(nextState, player.id), 0);
          const winner = await tx.roomPlayer.update({
            where: { id: nextState.winnerId },
            data: { score: { increment: pointsAwarded } },
          });
          await tx.roundScore.createMany({
            data: nextState.players.map((player) => ({
              roundId: round.id,
              roomPlayerId: player.id,
              cardsRemaining: player.hand.length,
              handPoints: handPoints(nextState, player.id),
              roundPointsAwarded: player.id === nextState.winnerId ? pointsAwarded : 0,
              totalScoreAfter: player.id === nextState.winnerId ? winner.score : roster.find((item) => item.id === player.id)?.score ?? 0,
            })),
          });
          championshipComplete = winner.score >= (room.scoreTarget ?? 500);
          finishMatch = championshipComplete;
        }

        const currentPlayerId = nextState.players[nextState.currentPlayerIndex]!.id;
        await tx.round.updateMany({
          where: { id: round.id },
          data: {
            currentRoomPlayerId: currentPlayerId,
            direction: nextState.direction,
            activeColor: nextState.activeColor,
            phase: nextState.phase,
            stateVersion: BigInt(nextState.version),
            snapshotJson: toJson(nextState),
            ...(nextState.winnerId ? {} : { turnStartedAt: new Date() }),
            turnDeadlineAt: nextState.winnerId ? null : deadlineFrom(room.turnTimeoutSeconds),
            ...(nextState.winnerId
              ? { status: "FINISHED", winnerRoomPlayerId: nextState.winnerId, finishedAt: new Date() }
              : {}),
          },
        });
        await tx.match.updateMany({
          where: { id: match.id },
          data: {
            stateVersion: BigInt(nextState.version),
            ...(finishMatch && nextState.winnerId
              ? { status: "FINISHED", winnerRoomPlayerId: nextState.winnerId, finishedAt: new Date() }
              : {}),
          },
        });
        if (finishMatch) {
          await tx.room.update({
            where: { id: match.roomId },
            data: { status: "FINISHED", finishedAt: new Date() },
          });
        }
        let updatedMatch = { id: match.id, roomId: match.roomId, mode: match.mode,
          status: finishMatch ? "FINISHED" : match.status, stateVersion: BigInt(nextState.version) };
        let responseRound = { ...round, snapshotJson: nextState as unknown as Prisma.JsonValue };
        let roundStartedEventId: string | undefined;
        if (nextState.winnerId && match.mode === "CHAMPIONSHIP" && !championshipComplete) {
          const nextRoundNumber = round.roundNumber + 1;
          const nextEngineState = createRound(
            roster.map((player) => player.id),
            {
              startingHandSize: room.startingHandSize,
              stacking: readBooleanRule(room.rulesJson, "stacking"),
              sevenZero: readBooleanRule(room.rulesJson, "sevenZero"),
              jumpIn: readBooleanRule(room.rulesJson, "jumpIn"),
              dealerIndex: (currentState.dealerIndex + 1) % roster.length,
            },
          );
          responseRound = await tx.round.create({
            data: {
              matchId: match.id,
              roundNumber: nextRoundNumber,
              dealerRoomPlayerId: roster[nextEngineState.dealerIndex]!.id,
              currentRoomPlayerId: roster[nextEngineState.currentPlayerIndex]!.id,
              direction: nextEngineState.direction,
              activeColor: nextEngineState.activeColor,
              phase: nextEngineState.phase,
              stateVersion: BigInt(nextEngineState.version),
              snapshotJson: toJson(nextEngineState),
              turnStartedAt: new Date(),
              turnDeadlineAt: deadlineFrom(room.turnTimeoutSeconds),
            },
          });
          updatedMatch = await tx.match.update({
            where: { id: match.id },
            data: { currentRoundNumber: nextRoundNumber, stateVersion: BigInt(nextEngineState.version) },
          });
          const startedEvent = await tx.gameEvent.create({
            data: {
              roomId: match.roomId,
              matchId: match.id,
              roundId: responseRound.id,
              stateVersion: BigInt(nextEngineState.version),
              eventType: "ROUND_STARTED",
              publicPayloadJson: { roundNumber: nextRoundNumber },
            },
          });
          roundStartedEventId = startedEvent.id.toString();
        }

        await tx.turnAction.createMany({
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
            publicPayloadJson: publicEventPayload(actionType, actor.id, currentState, nextState),
            actorRoomPlayerId: actor.id,
          },
        });

        if (!roundStartedEventId && row.priorId !== null) {
          committed = {
            priorId: row.priorId, event,
            project: viewer => stateResponse(updatedMatch, responseRound, viewer, membersById, room),
          };
        }
        return {
          ...stateResponse(updatedMatch, responseRound, actor.id, membersById, room),
          lastEventId: roundStartedEventId ?? event.id.toString(),
          duplicate: false,
        };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
      reply.header("Server-Timing", `move;dur=${Math.round(performance.now() - started)}`);
      if (committed) rememberMove(result.match.roomId, committed);
      if (!result.duplicate) wakeRoom(result.match.roomId);
      return result;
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
            turnStartedAt: new Date(),
            turnDeadlineAt: deadlineFrom(room.turnTimeoutSeconds),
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
        select: { id: true, room: { select: { turnTimeoutSeconds: true } } },
      });
      if (!membership) throw new ApiProblem(404, "ROOM_NOT_FOUND", "You are not a member of this room.");

      const after = parseCursor(request.query.after);
      const timeoutSeconds = Math.min(Math.max(Number(request.query.timeout ?? 25), 0), 25);
      const deadline = Date.now() + timeoutSeconds * 1000;
      let nextDeadlineCheck = Date.now();
      const read = async () => {
        const move = recent.get(request.params.roomId);
        if (move?.priorId === after) return [move.event];
        return fetchEvents(request.params.roomId, after);
      };
      let events = await read();

      while (events.length === 0 && Date.now() < deadline && !request.raw.aborted) {
        await waitForMove(request.params.roomId, Math.min(140, Math.max(deadline - Date.now(), 0)));
        if (membership.room.turnTimeoutSeconds && Date.now() >= nextDeadlineCheck) {
          nextDeadlineCheck = Date.now() + 1000;
          await resolveExpiredTurn({ roomId: request.params.roomId });
        }
        events = await read();
      }

      const latestMatchId = [...events].reverse().find((event) => event.matchId)?.matchId;
      let snapshot: ReturnType<typeof stateResponse> | undefined;
      const move = recent.get(request.params.roomId);
      if (move && move.event.id === events.at(-1)?.id) {
        snapshot = move.project(membership.id);
      } else if (latestMatchId) {
        const context = await findMatchContext(latestMatchId, request.sessionContext!.session.id, config.RECONNECT_GRACE_SECONDS);
        snapshot = stateResponse(context.match, context.round, context.playerId, context.membersById, context.room, context.playerPresence);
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
        ...(snapshot === undefined ? {} : { snapshot }),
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
        ...(parsed.targetPlayerId === undefined ? {} : { targetPlayerId: parsed.targetPlayerId }),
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

async function findMatchContext(matchId: string, sessionId: string, reconnectGraceSeconds: number) {
  const match = await db.match.findUnique({ where: { id: matchId } });
  if (!match) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Match was not found.");
  const [player, round, roster, room] = await Promise.all([
    db.roomPlayer.findUnique({ where: { roomId_sessionId: { roomId: match.roomId, sessionId } } }),
    db.round.findFirst({ where: { matchId }, orderBy: { roundNumber: "desc" } }),
    db.roomPlayer.findMany({
      where: { roomId: match.roomId },
      select: { id: true, displayName: true, status: true, session: { select: { lastSeenAt: true } } },
    }),
    db.room.findUnique({ where: { id: match.roomId } }),
  ]);
  if (!player) throw new ApiProblem(404, "ROOM_NOT_FOUND", "You are not a match member.");
  if (!round) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Round was not found.");
  if (!room) throw new ApiProblem(404, "ROOM_NOT_FOUND", "Room was not found.");
  return {
    match,
    room,
    round,
    playerId: player.id,
    membersById: Object.fromEntries(roster.map((item) => [item.id, item])),
    playerPresence: Object.fromEntries(roster.map((item) => [
      item.id,
      item.id === player.id || Date.now() - item.session.lastSeenAt.getTime() <= reconnectGraceSeconds * 1000,
    ])),
  };
}

function stateResponse(
  match: { id: string; roomId: string; status: string; mode: string; stateVersion: bigint },
  round: { id: string; roundNumber: number; snapshotJson: Prisma.JsonValue },
  playerId: string,
  membersById: Record<string, { displayName: string; status: string }>,
  room: { code: string; name: string; hostRoomPlayerId: string | null },
  playerPresence: Record<string, boolean> = {},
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
          displayName: membersById[player.id]?.displayName ?? "Player",
          left: membersById[player.id]?.status === "LEFT",
          connected: playerPresence[player.id] ?? player.connected,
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

function publicEventPayload(actionType: string, playerId: string, previousState: RoundState, state: RoundState): Prisma.InputJsonValue {
  const player = state.players.find((item) => item.id === playerId)!;
  const playedKind = state.discardPile.at(-1)?.kind;
  const tracksDraws = (actionType === "play-card" && (playedKind === "DRAW_TWO" || playedKind === "WILD_DRAW_FOUR")) || ["draw-card", "catch-uno", "accept-wild-four", "challenge-wild-four"].includes(actionType);
  const draws = tracksDraws ? state.players.flatMap((nextPlayer) => {
    const previousPlayer = previousState.players.find((item) => item.id === nextPlayer.id);
    const count = Math.max(0, nextPlayer.hand.length - (previousPlayer?.hand.length ?? nextPlayer.hand.length));
    return count > 0 ? [{ playerId: nextPlayer.id, count }] : [];
  }) : [];
  const payload: Record<string, unknown> = {
    playerId,
    actionType,
    cardCount: player.hand.length,
    currentPlayerId: state.players[state.currentPlayerIndex]!.id,
    activeColor: state.activeColor,
    direction: state.direction,
  };
  if (draws.length > 0) payload.draws = draws;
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

// Only serve a cached move to an authenticated member at its exact predecessor.
type RecentMove = {
  priorId: bigint;
  event: Awaited<ReturnType<typeof fetchEvents>>[number];
  project: (viewer: string) => ReturnType<typeof stateResponse>;
};
const recent = new Map<string, RecentMove>();
function rememberMove(roomId: string, move: RecentMove) {
  if (recent.size >= 128) recent.delete(recent.keys().next().value!);
  recent.set(roomId, move);
  setTimeout(() => {
    if (recent.get(roomId) === move) recent.delete(roomId);
  }, 5000).unref();
}

// Local listeners wake on commit. MySQL is the durable fallback across instances.
const listeners = new Map<string, Set<() => void>>();
function wakeRoom(roomId: string) {
  listeners.get(roomId)?.forEach(wake => wake());
}
function waitForMove(roomId: string, ms: number) {
  return new Promise<void>(resolve => {
    const waiting = listeners.get(roomId) ?? new Set<() => void>();
    listeners.set(roomId, waiting);
    const timer = setTimeout(wake, ms);
    function wake() {
      clearTimeout(timer);
      waiting.delete(wake);
      if (!waiting.size) listeners.delete(roomId);
      resolve();
    }
    waiting.add(wake);
  });
}

function deadlineFrom(seconds: number | null): Date | null {
  return seconds ? new Date(Date.now() + seconds * 1000) : null;
}

async function resolveExpiredTurn(scope: { matchId?: string; roomId?: string }): Promise<void> {
  const due = await db.round.findFirst({
    where: { status: "ACTIVE", turnDeadlineAt: { lte: new Date() },
      ...(scope.matchId ? { matchId: scope.matchId } : { match: { roomId: scope.roomId! } }) },
    select: { id: true },
  });
  if (!due) return;
  await db.$transaction(async (tx) => {
    const match = scope.matchId
      ? await tx.match.findUnique({ where: { id: scope.matchId } })
      : await tx.match.findFirst({ where: { roomId: scope.roomId!, status: "ACTIVE" }, orderBy: { startedAt: "desc" } });
    if (!match || match.status !== "ACTIVE") return;
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM rounds WHERE match_id = ${match.id} AND status = 'ACTIVE' ORDER BY round_number DESC LIMIT 1 FOR UPDATE
    `;
    if (!locked[0]) return;
    const round = await tx.round.findUnique({ where: { id: locked[0].id } });
    const room = await tx.room.findUnique({ where: { id: match.roomId } });
    if (!round || !room || !round.turnDeadlineAt || round.turnDeadlineAt > new Date()) return;

    const state = parseState(round.snapshotJson);
    const currentPlayerId = state.players[state.currentPlayerIndex]!.id;
    let next: RoundState;
    if (state.phase === "AWAITING_WILD_FOUR_RESPONSE") {
      next = acceptWildDrawFour(state, currentPlayerId);
    } else if (state.phase === "AWAITING_OPENING_COLOR") {
      const preferred = state.players[state.currentPlayerIndex]!.hand.find((card) => card.color)?.color ?? "RED";
      next = chooseOpeningColor(state, currentPlayerId, preferred);
    } else if (state.phase === "AWAITING_PLAY") {
      next = drawCard(state, currentPlayerId);
      if (next.drawnCardId) next = endTurnAfterDraw(next, currentPlayerId);
    } else return;

    await tx.round.update({
      where: { id: round.id },
      data: {
        currentRoomPlayerId: next.players[next.currentPlayerIndex]!.id,
        direction: next.direction,
        activeColor: next.activeColor,
        phase: next.phase,
        stateVersion: BigInt(next.version),
        snapshotJson: toJson(next),
        turnStartedAt: new Date(),
        turnDeadlineAt: deadlineFrom(room.turnTimeoutSeconds),
        ...(next.winnerId ? { status: "FINISHED", winnerRoomPlayerId: next.winnerId, finishedAt: new Date() } : {}),
      },
    });
    await tx.match.update({
      where: { id: match.id },
      data: {
        stateVersion: BigInt(next.version),
        ...(next.winnerId ? { status: "FINISHED", winnerRoomPlayerId: next.winnerId, finishedAt: new Date() } : {}),
      },
    });
    if (next.winnerId) {
      await tx.room.update({ where: { id: room.id }, data: { status: "FINISHED", finishedAt: new Date() } });
    }
    await tx.gameEvent.create({
      data: {
        roomId: room.id,
        matchId: match.id,
        roundId: round.id,
        stateVersion: BigInt(next.version),
        eventType: "TURN_TIMED_OUT",
        publicPayloadJson: { playerId: currentPlayerId, currentPlayerId: next.players[next.currentPlayerIndex]!.id },
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
