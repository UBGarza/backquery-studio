import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { buildInfoDefine } from "./build-info.ts";

export default defineConfig({
  plugins: [react()],
  define: buildInfoDefine(),
  test: {
    name: "web",
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
  },
});
