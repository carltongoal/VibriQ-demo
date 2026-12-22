import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    // The proxy adds no credentials, so signing in is required here as in production.
    proxy: { '/api': process.env.BACKEND_URL ?? 'http://localhost:8000' },
  },
  test: { environment: 'jsdom', testTimeout: 15_000, include: ['test/**/*.test.{ts,tsx}'] },
});
