import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  {
    // lib/domain reste pur (testable sans réseau) et hooks/ est côté navigateur :
    // aucun accès au code serveur. Pour les composants clients, c'est
    // « import "server-only" » dans lib/server qui bloque la compilation.
    files: ["lib/domain/**/*.ts", "lib/env/**/*.ts", "hooks/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/server/*", "**/lib/server/*"],
              message: "Code serveur uniquement : à appeler depuis une Server Action ou une route.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "legacy/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
