import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/** Lets the picture model use several processor cores. On GitHub Pages public/sw.js adds the same headers. */
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  // Relative, so the same build works on its own domain and under github.io/<repository>/.
  base: './',
  plugins: [react()],
  server: { headers },
  preview: { headers },
  // The 3D checks take a while on a slow computer.
  test: { testTimeout: 60_000 },
});
