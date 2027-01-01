/** ==============================================================
 * 🧹 ESLint config
 * ---------------------------------------------------------------
 * Flat config for TypeScript, JavaScript, and Prettier.
 *
 * HOW TO RUN:
 *   npm run eslint:lint
 *
 * ---------------------------------------------------------------
 * Copyright 2025-2026 © Astitv Singh <https://github.com/astitvsingh>.
 * Author: Astitv Singh <https://github.com/astitvsingh>
 * SPDX-License-Identifier: Apache-2.0
 * ============================================================== */

import { fileURLToPath } from "node:url";
import eslint from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import tseslint from "typescript-eslint";
import prettier from "eslint-plugin-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import prettierConfig from "./.prettierrc.json" with { type: "json" };

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: ["tsconfig.eslint.json", "dashboard/tsconfig.json"],
        tsconfigRootDir: fileURLToPath(new URL("..", import.meta.url)),
      },
    },
    plugins: { prettier },
    rules: {
      "prettier/prettier": ["error", prettierConfig],
    },
  },
  {
    files: ["dashboard/**/*.{ts,tsx}"],
    extends: [nextPlugin.configs["core-web-vitals"], reactHooks.configs.flat.recommended],
    settings: { next: { rootDir: "dashboard" } },
  },
  {
    files: ["**/*.js", "**/*.mjs"],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: {
      globals: {
        URL: "readonly",
        console: "readonly",
        fetch: "readonly",
        process: "readonly",
      },
    },
  },
  {
    ignores: [
      "dist/**",
      "coverage/**",
      "node_modules/**",
      "dashboard/out/**",
      "dashboard/.next/**",
      "dashboard/next-env.d.ts",
    ],
  },
);
