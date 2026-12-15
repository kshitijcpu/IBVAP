import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev proxy to the FastAPI backend (default localhost:8000).
const apiTarget = process.env.IBVAP_BACKEND || "http://127.0.0.1:8000";
const base = process.env.VITE_BASE_PATH || "/";

export default defineConfig({
  base,
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,   // sandbox preview host
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
        ws: false,
      },
      "/ws": {
        target: apiTarget,
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: {
    outDir: "dist",
    chunkSizeWarningLimit: 1500,
  },
});
