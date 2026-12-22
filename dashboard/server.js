import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const BACKEND_TIMEOUT_MS = 10_000;

const SECURITY_HEADERS = {
  // Charts set inline style attributes, so styles need 'unsafe-inline'. Scripts do not.
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
    "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const ROUTES = { '/api/dashboard': '/dashboard', '/api/dashboard/stats': '/dashboard/stats' };

/**
 * Serves the built dashboard and forwards its two read-only API calls. The API key is
 * added here so that it never reaches the browser. This server does not identify users:
 * anyone who can reach it can read the dashboard data.
 *
 * @param {{ backendUrl: string, dashboardKey: string, distDir: string }} options
 */
export function createApp({ backendUrl, dashboardKey, distDir }) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set(SECURITY_HEADERS);
    next();
  });

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  for (const [route, backendPath] of Object.entries(ROUTES)) {
    app.get(route, async (_req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        const response = await fetch(new URL(backendPath, backendUrl), {
          headers: { 'X-API-Key': dashboardKey },
          redirect: 'error', // never send the key on to another address
          signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
        });
        const body = await response.text();
        res.status(response.status).type('application/json').send(body);
      } catch (error) {
        console.error('Backend request failed:', error);
        res.status(502).json({ detail: 'Backend is unavailable' });
      }
    });
  }

  app.use(express.static(distDir));
  return app;
}

if (import.meta.main) {
  const { BACKEND_URL: backendUrl, VIBRIQ_DASHBOARD_KEY: dashboardKey } = process.env;
  if (!backendUrl || !dashboardKey) {
    throw new Error('Set BACKEND_URL and VIBRIQ_DASHBOARD_KEY');
  }
  const port = Number(process.env.PORT ?? 8080);
  const distDir = join(dirname(fileURLToPath(import.meta.url)), 'dist');
  const server = createApp({ backendUrl, dashboardKey, distDir }).listen(port, () => {
    console.log(`Dashboard listening on port ${port}`);
  });
  process.on('SIGTERM', () => server.close());
}
