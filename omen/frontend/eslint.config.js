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
      ...reactHooks.configs.recommended.rules,
      // Known pre-existing sites carry a described eslint-disable; new code uses a key prop or derived state.
      "react-hooks/set-state-in-effect": "error",
      "react-hooks/immutability": "error",
    },
  },
);
