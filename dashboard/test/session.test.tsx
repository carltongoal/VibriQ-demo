import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from '../src/App';
import type { DashboardResponse, Session } from '../src/types';

const session: Session = {
  user: { id: 'u1', email: 'operator@example.com' },
  csrfToken: 'csrf-token',
  expiresAt: '2026-12-23T10:00:00Z',
};
const empty: DashboardResponse = {
  generatedAt: '2026-12-22T10:00:00Z',
  sites: [],
  summaries: {},
  measurements: {},
  alerts: {},
  systemStatus: { processingCount: 0, scoringEnabled: false, anomalyThreshold: null },
};

/** Stands in for the backend's session cookie, which scripts cannot see. */
let signedIn: boolean;
let passwordStatus: number;
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  signedIn = false;
  passwordStatus = 200;
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation((url, init) => {
    if (url === '/api/auth/session' && init?.method === 'POST') {
      signedIn = passwordStatus === 200;
      return Promise.resolve(Response.json(session, { status: passwordStatus }));
    }
    if (!signedIn) return Promise.resolve(new Response(null, { status: 401 }));
    if (init?.method === 'DELETE') {
      signedIn = false;
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    const body = url === '/api/auth/session' ? session : url === '/api/results' ? [] : empty;
    return Promise.resolve(Response.json(body));
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

async function submit(password: string) {
  const field = await vi.waitFor(() => screen.getByLabelText('Password'));
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: session.user.email } });
  fireEvent.change(field, { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

const requested = () => fetchMock.mock.calls.map(([url]) => url);

test('no data is requested before signing in', async () => {
  render(<App />);
  await submit('correct');
  expect(requested()).not.toContain('/api/dashboard');
  expect(await screen.findByText('Connected')).toBeTruthy();
  expect(screen.getByText(session.user.email)).toBeTruthy();
});

test.each([
  [401, 'incorrect'],
  [429, 'Too many attempts'],
  [502, 'unavailable'],
])('explains a sign-in refused with %i and clears the password', async (status, message) => {
  passwordStatus = status;
  render(<App />);
  await submit('wrong');
  await vi.waitFor(() => {
    expect(screen.getByRole('alert').textContent).toContain(message);
  });
  expect(screen.getByLabelText('Password')).toHaveProperty('value', '');
});

test('a reload resumes the session', async () => {
  signedIn = true;
  render(<App />);
  expect(await screen.findByText('Connected')).toBeTruthy();
});

test('signing out sends the CSRF token and returns to the sign-in page', async () => {
  signedIn = true;
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
  expect(await screen.findByLabelText('Password')).toBeTruthy();
  const signOut = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE');
  expect(new Headers(signOut?.[1]?.headers).get('X-CSRF-Token')).toBe(session.csrfToken);
});

test('a failed sign-out is reported, because the session is still open', async () => {
  signedIn = true;
  render(<App />);
  const button = await screen.findByRole('button', { name: 'Sign out' });
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  fireEvent.click(button);
  expect(await screen.findByText('You are still signed in.')).toBeTruthy();
});

test('an expired session returns to the sign-in page with the reason', async () => {
  vi.useFakeTimers();
  signedIn = true;
  render(<App />);
  await vi.waitFor(() => screen.getByText('Connected'));
  signedIn = false;
  await vi.advanceTimersByTimeAsync(5000);
  await vi.waitFor(() => {
    expect(screen.getByRole('alert').textContent).toContain('session has ended');
  });
});
