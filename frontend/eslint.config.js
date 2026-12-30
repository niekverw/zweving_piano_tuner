import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import { readdirSync } from 'node:fs';

/**
 * Features do not import each other, and nothing shared imports a feature: what two need lives outside src/features.
 * App.tsx is the router and names every page.
 */
const features = readdirSync(`${import.meta.dirname}/src/features`, { withFileTypes: true })
  .filter((entry) => entry.isDirectory()).map((entry) => entry.name);
const noImport = (regex, message) => ({ 'no-restricted-imports': ['error', { patterns: [{ regex, message }] }] });
const boundaries = [
  ...features.map((feature) => ({
    files: [`src/features/${feature}/**`],
    rules: noImport(
      `^(\\.\\./)+(features/)?(${features.filter((other) => other !== feature).join('|')})(/|$)`,
      'A feature does not import another feature: move what both need to src/shared.',
    ),
  })),
  {
    files: ['src/**'],
    ignores: ['src/features/**', 'src/App.tsx', 'src/prerender.tsx'],
    rules: noImport('(^|/)features/', 'Shared code does not import a feature.'),
  },
];

export default defineConfig(
  { ignores: ['dist', 'dist-ssr', 'node_modules', 'playwright-report', 'test-results'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Off: the effects it flags follow something outside React (an audio node, a detector, a request to scroll).
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/exhaustive-deps': 'warn',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    // The live meter steps its state machines (guidance, held verdict, fresh string) with the newest reading while it
    // renders, so that no frame shows a verdict on an older one. The same input twice gives the same step.
    files: ['src/features/tune/**'],
    rules: { 'react-hooks/refs': 'off', 'react-hooks/purity': 'off' },
  },
  ...boundaries,
);
