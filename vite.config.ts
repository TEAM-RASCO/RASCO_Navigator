/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Static-first build. The SPA fallback for deep links is handled by the dev/preview server here and by
// dist/404.html (written by scripts/postbuild.mjs) on static hosts.
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE || '/',
  build: {
    outDir: 'dist', emptyOutDir: true, target: 'es2022', sourcemap: false,
    // the single-file build must be one JS module, so lazy chunks (admin mode) are inlined there
    rollupOptions: process.env.VITE_SINGLE === '1' ? { output: { inlineDynamicImports: true } } : {},
  },
  test: { environment: 'jsdom', include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'] },
});
