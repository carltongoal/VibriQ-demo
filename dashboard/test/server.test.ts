// @vitest-environment node
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createApp } from '../server.js';

const servers: Server[] = [];
let received: IncomingMessage[];
let bodies: string[];
let dashboardUrl: string;
let backend: Server;

async function listen(server: Server) {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

beforeEach(async () => {
  received = [];
  bodies = [];
  backend = createServer((req, res) => {
    received.push(req);
    req.setEncoding('utf8').on('data', (chunk: string) => bodies.push(chunk));
    res
      .writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': 'vibriq_session=new; HttpOnly',
        'X-Internal': 'hidden',
      })
      .end('{"sites":[]}');
  });
  const backendUrl = await listen(backend);
  const app = createApp({ backendUrl, distDir: 'dist' });
  dashboardUrl = await listen(createServer(app));
});

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

test('forwards the session cookie and CSRF token, and nothing else from the browser', async () => {
  const response = await fetch(`${dashboardUrl}/api/auth/session`, {
    method: 'DELETE',
    headers: { Cookie: 'vibriq_session=old', 'X-CSRF-Token': 'token', Authorization: 'Bearer x' },
  });
  expect(await response.json()).toEqual({ sites: [] });
  expect(response.headers.getSetCookie()).toEqual(['vibriq_session=new; HttpOnly']);
  expect(response.headers.get('x-internal')).toBeNull();
  expect(received[0]?.method).toBe('DELETE');
  expect(received[0]?.headers.cookie).toBe('vibriq_session=old');
  expect(received[0]?.headers['x-csrf-token']).toBe('token');
  expect(received[0]?.headers.authorization).toBeUndefined();
});

test('adds no credentials of its own', async () => {
  await fetch(`${dashboardUrl}/api/dashboard`);
  const sent = Object.keys(received[0]?.headers ?? {});
  expect(sent.filter((name) => /auth|cookie|key|token/.test(name))).toEqual([]);
});

test('forwards the credentials entered at sign-in, up to a small limit', async () => {
  const send = (body: string) =>
    fetch(`${dashboardUrl}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  expect((await send('{"email":"a"}')).status).toBe(200);
  expect(bodies).toEqual(['{"email":"a"}']);
  expect((await send('x'.repeat(5000))).status).toBe(413);
  expect(received).toHaveLength(1);
});

test('does not forward other paths or methods', async () => {
  const cases = [
    ['POST', '/api/sites/a/recordings'],
    ['POST', '/api/auth/token'],
    ['GET', '/api/results/abc'],
    ['POST', '/api/dashboard'],
  ] as const;
  for (const [method, path] of cases) {
    expect((await fetch(`${dashboardUrl}${path}`, { method })).status).toBe(404);
  }
  expect(received).toHaveLength(0);
});

test('sends security headers and does not follow redirects with the cookie', async () => {
  const page = await fetch(`${dashboardUrl}/healthz`);
  expect(page.headers.get('content-security-policy')).toContain("default-src 'self'");
  expect(page.headers.get('x-content-type-options')).toBe('nosniff');

  backend.removeAllListeners('request');
  backend.on('request', (req, res) => {
    received.push(req);
    req.setEncoding('utf8').on('data', (chunk: string) => bodies.push(chunk));
    res.writeHead(302, { Location: '/elsewhere' }).end();
  });
  expect((await fetch(`${dashboardUrl}/api/dashboard`)).status).toBe(502);
  expect(received.map((req) => req.url)).toEqual(['/api/dashboard']);
});

test('reports an unreachable backend as 502', async () => {
  backend.closeAllConnections();
  backend.close();
  const response = await fetch(`${dashboardUrl}/api/dashboard`);
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ detail: 'Backend is unavailable' });
});
