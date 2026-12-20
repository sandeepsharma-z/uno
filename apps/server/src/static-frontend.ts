import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/** Serve the built SPA when running the standalone local Node server. */
export async function enableStaticFrontend(app: FastifyInstance) {
  const webRoot = resolve(process.cwd(), "apps/web/dist");
  if (!existsSync(webRoot)) return;

  await app.register(fastifyStatic, { root: webRoot, wildcard: false });
  app.setNotFoundHandler(async (request, reply) => {
    if (request.method === "GET" && !request.url.startsWith("/api/")) {
      const path = request.url.split("?")[0]!;
      return reply.sendFile(/^\/(play\/?$|lobby\/|game\/)/.test(path) ? "play.html" : "index.html");
    }
    return reply.code(404).send({
      error: {
        code: "ROOM_NOT_FOUND",
        message: "Route was not found.",
        requestId: request.id,
        recoverable: false,
      },
    });
  });
}
