import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  // Reads the repository's .env. Neither value has a VITE_ prefix, so neither can be
  // bundled into browser code.
  const env = loadEnv(mode, '..', ['BACKEND_URL', 'VIBRIQ_DASHBOARD_KEY']);
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 3000,
      proxy: {
        '/api': {
          target: env.BACKEND_URL ?? 'http://localhost:8000',
          rewrite: (path) => path.replace(/^\/api/, ''),
          headers: { 'X-API-Key': env.VIBRIQ_DASHBOARD_KEY ?? '' },
        },
      },
    },
    test: { environment: 'jsdom', testTimeout: 15_000, include: ['test/**/*.test.{ts,tsx}'] },
  };
});
