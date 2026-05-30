import { defineConfig } from "vite";

export default defineConfig({
  // expose env variables prefixed with VITE_ to the frontend
  envPrefix: "VITE_",
  build: {
    target: "es2020",
    outDir: "dist",
  },
  server: {
    port: 5173,
  },
});
