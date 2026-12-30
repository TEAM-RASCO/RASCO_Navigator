/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Date-based internal version (REV.07 Q290/Q293): JST date + build identifier, e.g. "2026.12.06+build.042".
// CI passes BUILD_SEQ (GitHub run number); local builds are marked "local" so they are never mistaken for a release.
function buildVersion(now = new Date()): string {
  const jst = new Date(now.getTime() + 9 * 3600_000);
  const d = `${jst.getUTCFullYear()}.${String(jst.getUTCMonth() + 1).padStart(2, '0')}.${String(jst.getUTCDate()).padStart(2, '0')}`;
  const seq = process.env.BUILD_SEQ ? `build.${process.env.BUILD_SEQ.padStart(3, '0')}` : 'local';
  return `${d}+${seq}`;
}
const BUILD_VERSION = process.env.VITE_BUILD_VERSION || buildVersion();

// Static-first build. The SPA fallback for deep links is handled by the dev/preview server here and by
// dist/404.html (written by scripts/postbuild.mjs) on static hosts.
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE || '/',
  define: { __BUILD_VERSION__: JSON.stringify(BUILD_VERSION), __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  build: {
    outDir: 'dist', emptyOutDir: true, target: 'es2022', sourcemap: false,
    // fonts live in the CSS of the single-file build
    ...(process.env.VITE_SINGLE === '1' ? { assetsInlineLimit: 100_000 } : {}),
    // the single-file build must be one JS module, so lazy chunks (admin mode) are inlined there
    rollupOptions: process.env.VITE_SINGLE === '1' ? { output: { inlineDynamicImports: true } } : {},
  },
  test: { environment: 'jsdom', include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'] },
});
