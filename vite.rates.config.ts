import { defineConfig } from 'vite';

// The native worker loads this standalone bundle from the APK's assets.
export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: false,
    lib: {
      entry: 'src/services/androidRateWorker.ts',
      formats: ['es'],
      fileName: () => 'rate-worker.js',
    },
  },
});
