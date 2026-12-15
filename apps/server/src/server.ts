import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { db } from "./db.js";
import { enableStaticFrontend } from "./static-frontend.js";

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

try {
  await app.listen({ port: config.PORT, host: "0.0.0.0" });
} catch (error) {
  app.log.fatal({ err: error }, "Server failed to start");
  await db.$disconnect();
  process.exit(1);
}
