import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests: `npm test`. Unit tests need nothing; database tests use a separate
// database (`<your db>_test`, created and migrated automatically) and never touch dev data.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    setupFiles: ["tests/setup-env.ts"],
    // The database tests share one database, so files run one after another.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
