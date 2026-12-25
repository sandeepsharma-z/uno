import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import { ZodError } from "zod";
import { Prisma } from "./generated/prisma/client.js";
import type { ApiErrorBody } from "@unobash/contracts";
import type { AppConfig } from "./config.js";
import { ApiProblem } from "./errors.js";
import { healthRoutes } from "./routes/health.js";
import { roomRoutes } from "./routes/rooms.js";
import { sessionRoutes } from "./routes/session.js";
import { gameRoutes } from "./routes/game.js";

export async function buildApp(config: AppConfig, options: { apiNotFoundHandler?: boolean } = {}) {
  const allowedOrigins = new Set([new URL(config.APP_ORIGIN).origin]);
  if (config.SECONDARY_APP_ORIGIN) allowedOrigins.add(new URL(config.SECONDARY_APP_ORIGIN).origin);
  const app = Fastify({
    logger: { level: config.LOG_LEVEL, redact: ["req.headers.cookie", "req.headers.authorization"] },
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 32 * 1024,
    requestIdHeader: "x-request-id",
  });

  await app.register(cookie);
  await app.register(rateLimit, {
    global: true,
    max: 180,
    timeWindow: "1 minute",
    errorResponseBuilder: (_request, context) => ({
      error: {
        code: "RATE_LIMITED",
        message: `Too many requests. Retry in ${Math.ceil(context.ttl / 1000)} seconds.`,
        requestId: "rate-limit",
        recoverable: true,
      },
    }),
  });
  app.addHook("onRequest", async (request) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return;
    const origin = request.headers.origin;
    if (origin && !allowedOrigins.has(origin)) {
      throw new ApiProblem(403, "VALIDATION_ERROR", "Request origin is not allowed.");
    }
  });
  app.setErrorHandler(async (error, request, reply) => {
    if (error instanceof ZodError) {
      const first = error.issues[0];
      const field = first?.path[0];
      const message = first && first.code !== "invalid_type" && ["playerName", "roomName", "roomCode"].includes(String(field))
        ? first.message : "Check the details and try again.";
      return reply.code(400).send(errorBody("VALIDATION_ERROR", message, request.id, true));
    }
    if (error instanceof ApiProblem) {
      return reply.code(error.statusCode).send(
        errorBody(error.code, error.message, request.id, error.recoverable, error.currentVersion),
      );
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return reply.code(409).send(errorBody("NAME_TAKEN", "A unique value is already in use.", request.id, true));
    }
    if (
      typeof error === "object" && error !== null && "statusCode" in error &&
      typeof error.statusCode === "number" && error.statusCode < 500
    ) {
      const message = "message" in error && typeof error.message === "string" ? error.message : "Request failed.";
      return reply.code(error.statusCode).send(
        errorBody("VALIDATION_ERROR", message, request.id, true),
      );
    }

    request.log.error({ err: error }, "Unhandled request error");
    return reply.code(500).send(errorBody("INTERNAL_ERROR", "Unexpected server error.", request.id, false));
  });

  await app.register(healthRoutes);
  await app.register(sessionRoutes, config);
  await app.register(roomRoutes, config);
  await app.register(gameRoutes, config);

  if (options.apiNotFoundHandler !== false) {
    app.setNotFoundHandler(async (request, reply) => {
      return reply.code(404).send(errorBody("ROOM_NOT_FOUND", "Route was not found.", request.id, false));
    });
  }

  return app;
}

function errorBody(
  code: ApiErrorBody["error"]["code"],
  message: string,
  requestId: string,
  recoverable: boolean,
  currentVersion?: number,
): ApiErrorBody {
  return {
    error: {
      code,
      message,
      requestId,
      recoverable,
      ...(currentVersion === undefined ? {} : { currentVersion }),
    },
  };
}
