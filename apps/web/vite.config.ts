import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { buildInfoDefine } from "./build-info.ts";

const inRepo = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

// The API server's port, from the settings file at the repo root (.env). Read here, in the dev server's own
// config, only: nothing from .env reaches the web page.
const repoSettings = loadEnv("development", inRepo(""), "");
const apiPort = Number(process.env.PORT ?? repoSettings.PORT) || 3001;

export default defineConfig({
  plugins: [react()],
  // The version and commit shown in Settings › About.
  define: buildInfoDefine(),
  server: {
    port: 5173,
    // Browser calls to /api/... are forwarded to the Express server, so there's no CORS to configure.
    // 127.0.0.1, not "localhost": the API listens on IPv4 loopback only, and on Windows
    // "localhost" can resolve to the IPv6 address ::1 first.
    proxy: { "/api": `http://127.0.0.1:${apiPort}` },
    // Only these folders may be served. Vite's default is the whole repo, so with `--host` anyone on the
    // network could fetch /@fs/<path>/ for any file in it: logs, git-ignored notes, source.
    fs: {
      allow: [inRepo("apps/web"), inRepo("packages/shared"), inRepo("node_modules")],
    },
  },
});
