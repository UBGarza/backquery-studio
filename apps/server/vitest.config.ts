import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "server",
    // Repo tests share one test database, so run test files one at a time.
    fileParallelism: false,
    globalSetup: ["./test/db-setup.ts"],
  },
});
