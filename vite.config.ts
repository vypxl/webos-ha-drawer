import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import solid from '@solidjs/vite-plugin';
import { devServicePlugin } from './scripts/dev-service-plugin.ts';

// Ship the TV bridge unchanged and include the project's distribution notices.
function tvAssets(): Plugin {
  return {
    name: 'webos-tv-assets',
    apply: 'build',
    buildStart() {
      this.emitFile({ type: 'asset', fileName: 'LICENSE.txt', source: readFileSync('LICENSE') });
      this.emitFile({
        type: 'asset',
        fileName: 'NOTICE.txt',
        source: readFileSync('THIRD_PARTY_NOTICES.md'),
      });
      const template =
        'node_modules/@webos-tools/cli/files/templates/tv-sdk-templates/bootplate-web';
      const sdk = readdirSync(template).find((name) => name.startsWith('webOSTVjs-'));
      if (!sdk) throw new Error('LG TV SDK missing from @webos-tools/cli');
      for (const name of ['webOSTV.js', 'LICENSE-2.0.txt']) {
        this.emitFile({
          type: 'asset',
          fileName: 'sdk/' + name,
          source: readFileSync(join(template, sdk, name)),
        });
      }
    },
    transformIndexHtml() {
      return [{ tag: 'script', attrs: { src: './sdk/webOSTV.js' }, injectTo: 'head-prepend' }];
    },
  };
}

export default defineConfig({
  test: { environment: 'jsdom' },
  base: './',
  plugins: [solid(), devServicePlugin(), tvAssets()],
  build: {
    outDir: 'dist/app',
    emptyOutDir: true,
    license: { fileName: 'dependencies.txt' },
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
