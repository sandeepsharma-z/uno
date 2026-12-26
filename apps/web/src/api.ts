import type { GameSnapshot, RoomEvent, RoomSnapshot } from "./types";

interface ApiFailure { error?: { message?: string; code?: string } }

const seatKey = "uno-seat";
function seatHeaders(slot = sessionStorage.getItem(seatKey)): Record<string, string> {
  return slot ? { "x-uno-seat": slot } : {};
}

class SeatConflict extends Error {}

async function request<T>(path: string, init: RequestInit = {}, slot?: string): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: { "content-type": "application/json", ...seatHeaders(slot), ...init.headers },
  });
  const body = await response.json().catch(() => null) as (T & ApiFailure) | null;
  if (!response.ok || !body) {
    if (body?.error?.code === "SESSION_SEATED") throw new SeatConflict(body.error.message);
    const message = body?.error?.message;
    if (typeof message === "string" && message.length <= 240 && !/^\s*[[{]/.test(message)) throw new Error(message);
    throw new Error(response.status === 400 ? "Check the details and try again." : "Couldn’t complete the request. Please try again.");
  }
  return body;
}

export async function ensureSession(): Promise<void> {
  if (navigator.locks) return navigator.locks.request("uno-session", checkSession);
  return checkSession();
}

async function checkSession(): Promise<void> {
  const response = await fetch("/api/v1/session", { credentials: "include", headers: seatHeaders(), cache: "no-store" });
  if (response.ok) return;
  if (response.status !== 401) throw new Error("Could not check your session. Please retry.");
  await request("/api/v1/session/guest", { method: "POST", body: "{}" });
}

export async function createRoom(input: Record<string, unknown>): Promise<RoomSnapshot> {
  const body = await request<{ room: RoomSnapshot }>("/api/v1/rooms", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return body.room;
}

export async function joinRoom(playerName: string, roomCode: string): Promise<RoomSnapshot> {
  const join = (slot?: string) => request<{ room: RoomSnapshot }>("/api/v1/rooms/join", {
    method: "POST",
    body: JSON.stringify({ playerName, roomCode }),
  }, slot);
  try {
    return (await join()).room;
  } catch (error) {
    if (!(error instanceof SeatConflict)) throw error;
    const slot = crypto.randomUUID().replaceAll("-", "");
    await request("/api/v1/session/guest", { method: "POST", body: "{}" }, slot);
    const { room } = await join(slot);
    sessionStorage.setItem(seatKey, slot);
    return room;
  }
}

export async function getRoom(code: string): Promise<RoomSnapshot> {
  const body = await request<{ room: RoomSnapshot }>(`/api/v1/rooms/${encodeURIComponent(code)}`);
  return body.room;
}

export async function setReady(roomId: string, ready: boolean) {
  return request<{ player: { id: string; status: "READY" | "JOINED" } }>(`/api/v1/rooms/${roomId}/ready`, {
    method: "POST", body: JSON.stringify({ ready }),
  });
}

export async function startMatch(roomId: string): Promise<{ matchId: string }> {
  return request(`/api/v1/rooms/${roomId}/start`, { method: "POST", body: "{}" });
}

export async function updateRoomSettings(
  roomId: string,
  input: { roomName?: string; maxPlayers?: number; startingHandSize?: 5 | 7 | 10 },
): Promise<RoomSnapshot> {
  const body = await request<{ room: RoomSnapshot }>(`/api/v1/rooms/${roomId}/settings`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return body.room;
}

export async function removePlayer(roomId: string, playerId: string): Promise<void> {
  await request(`/api/v1/rooms/${roomId}/players/${playerId}/remove`, { method: "POST", body: "{}" });
}

export async function transferHost(roomId: string, playerId: string): Promise<void> {
  await request(`/api/v1/rooms/${roomId}/transfer-host`, {
    method: "POST",
    body: JSON.stringify({ playerId }),
  });
}

export async function leaveRoom(roomId: string): Promise<void> {
  await request(`/api/v1/rooms/${roomId}/leave`, { method: "POST", body: "{}" });
}

export async function getMatch(matchId: string): Promise<GameSnapshot> {
  return request(`/api/v1/matches/${matchId}/state`);
}

export async function gameAction(
  matchId: string,
  actionType: string,
  expectedVersion: number,
  payload: Record<string, unknown> = {},
): Promise<GameSnapshot> {
  return request(`/api/v1/matches/${matchId}/actions/${actionType}`, {
    method: "POST",
    body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), expectedVersion, payload }),
  });
}

export async function restartMatch(matchId: string): Promise<{ matchId: string }> {
  return request(`/api/v1/matches/${matchId}/restart`, { method: "POST", body: "{}" });
}

export async function waitForEvents(
  roomId: string,
  after = "0",
  signal?: AbortSignal,
): Promise<{ cursor: string; events: RoomEvent[]; snapshot?: GameSnapshot }> {
  const response = await fetch(`/api/v1/rooms/${roomId}/events?after=${after}&timeout=20`, {
    headers: seatHeaders(),
    credentials: "include",
    signal,
  });
  if (!response.ok) throw new Error("Realtime connection interrupted.");
  const body = await response.json() as { events: RoomEvent[]; snapshot?: GameSnapshot };
  return { cursor: body.events.at(-1)?.eventId ?? after, events: body.events, snapshot: body.snapshot };
}
