import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // hmr is off on purpose: several people edit at once and pages must not reload mid-capture.
  server: { port: 5173, strictPort: true, hmr: false, host: '127.0.0.1' },
  test: { testTimeout: 60000 }, // whole simulated days run in one test
  build: { target: 'es2022', chunkSizeWarningLimit: 6000 },
});
