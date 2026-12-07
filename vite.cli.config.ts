import { defineConfig } from 'vite';

/**
 * Bundles the headless renderer (src/cli + src/core) into one plain Node file,
 * dist-cli/oxberry.js. The canvas library stays an ordinary npm dependency.
 */
export default defineConfig({
  build: {
    ssr: 'src/cli/main.ts',
    outDir: 'dist-cli',
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    rollupOptions: {
      output: { entryFileNames: 'oxberry.js' },
    },
  },
});
