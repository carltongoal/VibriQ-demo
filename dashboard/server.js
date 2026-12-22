import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

/** @import { RequestHandler } from 'express' */

const BACKEND_TIMEOUT_MS = 10_000;

const SECURITY_HEADERS = {
  // Charts set inline style attributes, so styles need 'unsafe-inline'. Scripts do not.
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
    "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

/** @type {['get' | 'post' | 'delete', string][]} */
const ROUTES = [
  ['get', '/api/auth/session'],
  ['post', '/api/auth/session'],
  ['delete', '/api/auth/session'],
  ['get', '/api/dashboard'],
  ['get', '/api/results'],
];
const FORWARDED_HEADERS = ['content-type', 'cookie', 'x-csrf-token'];

/**
 * Serves the built dashboard and forwards the API calls that it makes, so that the browser
 * sees one origin. It holds no credentials: the backend checks the session on every request.
 *
 * @param {{ backendUrl: string, distDir: string }} options
 */
export function createApp({ backendUrl, distDir }) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set(SECURITY_HEADERS);
    next();
  });

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  /**
   * @param {Parameters<RequestHandler>[0]} req
   * @param {Parameters<RequestHandler>[1]} res
   */
  const forward = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const headers = new Headers();
    for (const name of FORWARDED_HEADERS) {
      const value = req.get(name);
      if (value !== undefined) headers.set(name, value);
    }
    try {
      const response = await fetch(new URL(req.path, backendUrl), {
        method: req.method,
        headers,
        body: typeof req.body === 'string' ? req.body : null,
        redirect: 'error', // never send the cookie on to another address
        signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
      });
      const body = Buffer.from(await response.arrayBuffer());
      for (const cookie of response.headers.getSetCookie()) res.append('Set-Cookie', cookie);
      const retryAfter = response.headers.get('retry-after');
      if (retryAfter) res.set('Retry-After', retryAfter);
      res.status(response.status).type('application/json').send(body);
    } catch (error) {
      console.error('Backend request failed:', error);
      res.status(502).json({ detail: 'Backend is unavailable' });
    }
  };
  const body = express.text({ type: () => true, limit: '4kb' });
  for (const [method, path] of ROUTES) app[method](path, body, forward);

  app.use(express.static(distDir));
  return app;
}

if (import.meta.main) {
  const backendUrl = process.env.BACKEND_URL;
  if (!backendUrl) throw new Error('Set BACKEND_URL');
  const port = Number(process.env.PORT ?? 8080);
  const distDir = join(dirname(fileURLToPath(import.meta.url)), 'dist');
  const server = createApp({ backendUrl, distDir }).listen(port, () => {
    console.log(`Dashboard listening on port ${port}`);
  });
  process.on('SIGTERM', () => server.close());
}
