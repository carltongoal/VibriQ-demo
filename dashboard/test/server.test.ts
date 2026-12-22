// @vitest-environment node
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createApp } from '../server.js';

const KEY = 'dashboard-key-for-tests';
const servers: Server[] = [];
let received: IncomingMessage[];
let dashboardUrl: string;
let backend: Server;

async function listen(server: Server) {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

beforeEach(async () => {
  received = [];
  backend = createServer((req, res) => {
    received.push(req);
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"bridges":[]}');
  });
  const backendUrl = await listen(backend);
  const app = createApp({ backendUrl, dashboardKey: KEY, distDir: 'dist' });
  dashboardUrl = await listen(createServer(app));
});

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

test('adds the key to forwarded requests without revealing it', async () => {
  const response = await fetch(`${dashboardUrl}/api/dashboard`);
  expect(await response.json()).toEqual({ bridges: [] });
  expect(received[0]?.url).toBe('/dashboard');
  expect(received[0]?.headers['x-api-key']).toBe(KEY);
  expect(JSON.stringify([...response.headers])).not.toContain(KEY);
});

test('does not forward other paths or methods', async () => {
  expect((await fetch(`${dashboardUrl}/api/upload`, { method: 'POST' })).status).toBe(404);
  expect((await fetch(`${dashboardUrl}/api/results/abc`)).status).toBe(404);
  expect((await fetch(`${dashboardUrl}/api/dashboard`, { method: 'POST' })).status).toBe(404);
  expect(received).toHaveLength(0);
});

test('sends security headers and does not follow redirects with the key', async () => {
  const page = await fetch(`${dashboardUrl}/healthz`);
  expect(page.headers.get('content-security-policy')).toContain("default-src 'self'");
  expect(page.headers.get('x-content-type-options')).toBe('nosniff');

  backend.removeAllListeners('request');
  backend.on('request', (req, res) => {
    received.push(req);
    res.writeHead(302, { Location: '/elsewhere' }).end();
  });
  expect((await fetch(`${dashboardUrl}/api/dashboard`)).status).toBe(502);
  expect(received.map((req) => req.url)).toEqual(['/dashboard']);
});

test('reports an unreachable backend as 502', async () => {
  backend.closeAllConnections();
  backend.close();
  const response = await fetch(`${dashboardUrl}/api/dashboard`);
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ detail: 'Backend is unavailable' });
});
