import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const racine = fileURLToPath(new URL("./", import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": racine },
  },
  test: {
    projects: [
      {
        // npm test : règles pures, aucun réseau, aucune base.
        extends: true,
        test: {
          name: "unit",
          include: ["lib/**/*.test.ts", "tests/unit/**/*.test.ts", "scripts/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        // npm test (aussi) : fonctions SQL exécutées dans PGlite, un Postgres
        // embarqué en mémoire. Aucun réseau, aucun projet Supabase touché.
        extends: true,
        test: {
          name: "sql",
          include: ["tests/sql/**/*.test.ts"],
          globalSetup: ["tests/sql/global-setup.ts"],
          environment: "node",
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        // npm run test:db : projet Supabase de TEST en ligne (.env.test).
        extends: true,
        test: {
          name: "db",
          include: ["tests/db/**/*.test.ts"],
          environment: "node",
          setupFiles: ["tests/db/setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
          fileParallelism: false,
        },
      },
    ],
  },
});
