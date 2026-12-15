import { createHash, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Session } from "./generated/prisma/client.js";
import { db } from "./db.js";
import type { AppConfig } from "./config.js";
import { ApiProblem } from "./errors.js";

export interface SessionContext {
  session: Session;
}

declare module "fastify" {
  interface FastifyRequest {
    sessionContext?: SessionContext;
  }
}

export function tokenHash(token: string, pepper: string): string {
  return createHash("sha256").update(`${pepper}:${token}`).digest("hex");
}

export async function createGuestSession(config: AppConfig): Promise<{ session: Session; token: string }> {
  const token = randomBytes(32).toString("base64url");
  const csrfSecret = randomBytes(32).toString("base64url");
  const session = await db.session.create({
    data: {
      tokenHash: tokenHash(token, config.SESSION_TOKEN_PEPPER),
      csrfSecretHash: tokenHash(csrfSecret, config.CSRF_SECRET),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  });
  return { session, token };
}

export function setSessionCookie(reply: FastifyReply, config: AppConfig, token: string): void {
  reply.setCookie(config.SESSION_COOKIE_NAME, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.NODE_ENV === "production",
    maxAge: 30 * 24 * 60 * 60,
  });
}

export function sessionGuard(config: AppConfig) {
  return async function guard(request: FastifyRequest): Promise<void> {
    const token = request.cookies[config.SESSION_COOKIE_NAME];
    if (!token) throw new ApiProblem(401, "SESSION_EXPIRED", "Create a player session first.", true);

    const session = await db.session.findUnique({
      where: { tokenHash: tokenHash(token, config.SESSION_TOKEN_PEPPER) },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new ApiProblem(401, "SESSION_EXPIRED", "The player session has expired.", true);
    }

    request.sessionContext = { session };
    void db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  };
}
