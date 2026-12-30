import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // Workers stay up and each file gets a fresh context of its own: half the time of a process per file.
    pool: 'vmThreads',
    // The signal tests take seconds; on a busy computer the default of 5 s fails them for no fault.
    testTimeout: 20_000,
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // Tests read index.css as text (design token checks): do not blank it.
    css: { include: [/index\.css/] },
  },
});
