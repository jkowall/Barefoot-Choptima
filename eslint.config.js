import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // private/ is git-ignored working material (plans, drafts, one-off tools). It is never part of the repository.
  { ignores: ["dist/", "node_modules/", "android/", "ios/", "private/", "documentation/.vitepress/dist/", "documentation/.vitepress/cache/", "documentation/.vitepress/.temp/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2023,
      globals: { ...globals.browser, ...globals.es2023 },
      parserOptions: { project: "./tsconfig.json", tsconfigRootDir: import.meta.dirname }
    },
    plugins: { "react-hooks": reactHooks },
    rules: { ...reactHooks.configs.recommended.rules, "@typescript-eslint/explicit-function-return-type": "off" }
  },
  {
    files: ["vite.config.ts", "capacitor.config.ts"],
    languageOptions: { globals: { ...globals.node, ...globals.es2023 } }
  },
  {
    // The Cloudflare Worker (worker/); its tests and test helpers run in Node.
    files: ["worker/**/*.ts"],
    languageOptions: { globals: { ...globals.serviceworker, ...globals.es2023 } }
  },
  {
    files: ["worker/**/*.test.ts", "worker/testing/**/*.ts"],
    languageOptions: { globals: { ...globals.node } }
  },
  {
    // Node scripts. Browser globals too: derive-icons.mjs runs canvas code inside a headless page.
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser, ...globals.es2023 } }
  }
);
