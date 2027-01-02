import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";
import eslintComments from "@eslint-community/eslint-plugin-eslint-comments";

export default tseslint.config(
  { ignores: ["dist", "node_modules"] },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks, "eslint-comments": eslintComments },
    rules: {
      // Every suppression states why (CODING_STANDARDS.md reviewer checks the reason is true).
      "eslint-comments/require-description": "error",
      "eslint-comments/no-unlimited-disable": "error",
      // Catch duplicate TypeScript interface/type declarations that tsc silently merges.
      "no-redeclare": "off",
      "@typescript-eslint/no-redeclare": "error",
      ...reactHooks.configs.recommended.rules,
      // Known pre-existing sites carry a described eslint-disable; new code uses a key prop or derived state.
      "react-hooks/set-state-in-effect": "error",
      "react-hooks/immutability": "error",
      // All HTTP calls go through src/api.ts (which owns status handling, including 204).
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Route HTTP calls through src/api.ts." },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "MemberExpression[object.name=/^(window|globalThis|self)$/][property.name='fetch']",
          message: "Route HTTP calls through src/api.ts.",
        },
      ],
    },
  },
  {
    files: ["src/api.ts", "src/api/**/*.ts", "src/**/api.ts", "src/__tests__/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-globals": "off",
      "no-restricted-syntax": "off",
    },
  },
);
