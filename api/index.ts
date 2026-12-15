import type { IncomingMessage, ServerResponse } from "node:http";
import { buildApp } from "../apps/server/src/app.js";
import { loadConfig } from "../apps/server/src/config.js";

const appPromise = buildApp(loadConfig()).then(async (app) => {
  await app.ready();
  return app;
});

export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const incoming = new URL(request.url ?? "/", "http://vercel.internal");
  const apiPath = incoming.searchParams.get("__api_path");
  const healthPath = incoming.searchParams.get("__health_path");

  incoming.searchParams.delete("__api_path");
  incoming.searchParams.delete("__health_path");

  const targetPath = apiPath !== null
    ? `/api/${apiPath}`
    : healthPath !== null
      ? `/health/${healthPath}`
      : "/api";
  const query = incoming.searchParams.toString();
  request.url = query ? `${targetPath}?${query}` : targetPath;

  const app = await appPromise;
  app.server.emit("request", request, response);
}
