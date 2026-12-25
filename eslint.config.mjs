import js from "@eslint/js";
import query from "@tanstack/eslint-plugin-query";
import prettier from "eslint-config-prettier/flat";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import ts from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    "dist/**",
    "android/**",
    "legacy/**",
    "supabase/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
  ]),
  js.configs.recommended,
  ts.configs.recommended,
  query.configs["flat/recommended"],
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: { globals: globals.browser },
  },
  {
    // Un composant shadcn/ui exporte aussi ses variantes (buttonVariants…).
    files: ["src/components/ui/**/*.tsx"],
    rules: { "react-refresh/only-export-components": "off" },
  },
  {
    // src/lib/domain reste pur : ni React, ni Supabase, ni réseau. Il se teste seul.
    files: ["src/lib/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "react",
            "react-*",
            "@supabase/*",
            "@capacitor/*",
            "@/lib/supabase",
            "@/lib/rpc",
          ],
        },
      ],
    },
  },
  {
    files: ["public/sw.js"],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    files: ["scripts/**", "tests/**", "*.{ts,mjs}"],
    languageOptions: { globals: globals.node },
  },
  prettier,
]);
