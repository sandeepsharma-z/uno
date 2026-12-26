import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import { createGuestSession, sessionCookieName, sessionGuard, setSessionCookie } from "../session.js";
import { db } from "../db.js";

export async function sessionRoutes(app: FastifyInstance, config: AppConfig): Promise<void> {
  app.post("/api/v1/session/guest", async (_request, reply) => {
    const { session, token } = await createGuestSession(config);
    setSessionCookie(reply, config, token);
    return reply.code(201).send({
      session: { id: session.id, expiresAt: session.expiresAt.toISOString(), kind: "guest" },
    });
  });

  app.get(
    "/api/v1/session",
    { preHandler: sessionGuard(config) },
    async (request) => ({
      session: {
        id: request.sessionContext!.session.id,
        expiresAt: request.sessionContext!.session.expiresAt.toISOString(),
        kind: request.sessionContext!.session.userId ? "registered" : "guest",
      },
    }),
  );

  app.delete(
    "/api/v1/session",
    { preHandler: sessionGuard(config) },
    async (request, reply) => {
      await db.session.update({
        where: { id: request.sessionContext!.session.id },
        data: { revokedAt: new Date() },
      });
      reply.clearCookie(sessionCookieName(request, config), { path: "/" });
      return reply.code(204).send();
    },
  );
}
