import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cspMeta } from "./vite-plugins/csp-meta";
import { daySurfaces } from "./vite-plugins/day-surfaces";
import { fontPreload } from "./vite-plugins/font-preload";
import { serviceWorker } from "./vite-plugins/service-worker";

// In dev, Vite serves the SPA and proxies /api to the Express server (tsx watch).
// In production, Express serves the built dist/ folder itself.
// API_PORT, not PORT: tools that set PORT for the dev command would otherwise
// point the proxy back at Vite itself.
const apiPort = process.env.API_PORT ?? "3000";

export default defineConfig({
  // The browser code takes nothing from .env. Reading it would let its NODE_ENV=development turn
  // a build into a development one, without the service worker.
  envDir: false,
  plugins: [react(), cspMeta(), fontPreload(), serviceWorker()],
  // Night paper: coloured surfaces keep day ink (vite-plugins/day-surfaces.ts).
  css: { postcss: { plugins: [daySurfaces()] } },
  resolve: {
    alias: {
      "@shared": fileURLToPath(new URL("./shared", import.meta.url)),
    },
  },
  server: {
    proxy: {
      "/api": `http://localhost:${apiPort}`,
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
