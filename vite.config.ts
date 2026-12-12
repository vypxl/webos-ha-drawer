import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';
import { devServicePlugin } from './scripts/dev-service-plugin.ts';

export default defineConfig({
  base: './',
  plugins: [solid(), devServicePlugin()],
  build: {
    outDir: 'dist/app',
    emptyOutDir: true,
    target: 'chrome79',
    cssTarget: 'chrome79',
    sourcemap: false,
    minify: 'oxc',
    rolldownOptions: {
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
