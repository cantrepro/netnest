import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'distribution-licenses',
      generateBundle() {
        // The Ionic and Ionicons component entry points have their own
        // package metadata without a copy of their root license.
        const licenses = {
          netnest: 'LICENSE',
          ionic: 'node_modules/@ionic/core/LICENSE',
          ionicons: 'node_modules/ionicons/LICENSE',
        };
        for (const [name, path] of Object.entries(licenses)) {
          this.emitFile({ type: 'asset', fileName: `licenses/${name}.txt`, source: readFileSync(path) });
        }
      },
    },
  ],
  build: {
    license: { fileName: 'licenses/dependencies.md' },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'decimal', test: /node_modules[\\/]decimal\.js[\\/]/ },
            {
              name: 'fab',
              test: /@ionic[\\/]core[\\/]components[\\/]ion-fab(-button)?\.js$/,
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
      treeshake: {
        // Ionic React registers components through defineCustomElement when used.
        // Allow unused component entry points to drop out of the production bundle.
        moduleSideEffects(id) {
          if (/\/@ionic\/core\/components\/ion-[^/]+\.js$/.test(id)) return false;
        },
      },
    },
  },
  server: {
    port: 5173,
  },
});
