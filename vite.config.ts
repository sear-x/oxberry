import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages serves the studio from /oxberry/; everywhere else it sits at the root.
  base: process.env.GITHUB_PAGES === 'true' ? '/oxberry/' : '/',
  build: {
    target: 'es2022',
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
