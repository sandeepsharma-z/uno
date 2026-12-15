import { buildApp } from "./apps/server/src/app.js";
import { loadConfig } from "./apps/server/src/config.js";
import { db } from "./apps/server/src/db.js";
import { enableStaticFrontend } from "./apps/server/src/static-frontend.js";

// Vercel recognizes a root server.ts as a Fastify application entrypoint. The
// same file also works as an ordinary Node server outside Vercel.
const config = loadConfig();
const app = await buildApp(config, { apiNotFoundHandler: false });
await enableStaticFrontend(app);

const shutdown = async (signal: string) => {
  app.log.info({ signal }, "Shutting down UnoBash server");
  await app.close();
  await db.$disconnect();
  process.exit(0);
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

await app.listen({ port: config.PORT, host: "0.0.0.0" });

export default app;
