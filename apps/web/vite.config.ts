import { defineConfig, type Connect } from "vite";
import react from "@vitejs/plugin-react";

const gameRoutes: Connect.NextHandleFunction = (req, _res, next) => {
  if (/^\/(play(?:[/?]|$)|lobby\/|game\/)/.test(req.url ?? "")) req.url = "/play.html";
  next();
};

export default defineConfig({
  plugins: [react(), {
    name: "game-routes",
    configureServer(server) { server.middlewares.use(gameRoutes); },
    configurePreviewServer(server) { server.middlewares.use(gameRoutes); },
  }],
  publicDir: "../../assets",
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:3000",
      "/health": "http://127.0.0.1:3000",
    },
  },
  build: {
    rollupOptions: { input: ["index.html", "play.html"] },
    outDir: "dist",
    emptyOutDir: true,
  },
});
