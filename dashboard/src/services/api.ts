import type { DashboardData, DashboardResponse, ProcessingResult, Session } from '../types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// Requests go to the server that delivered this page, with the session in a cookie that
// scripts cannot read.
async function request(path: string, init: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, init);
  if (!response.ok) {
    throw new ApiError(`Backend returned ${response.status} for ${path}`, response.status);
  }
  return response;
}

async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  return (await (await request(path, { signal })).json()) as T;
}

export async function fetchDashboardData(signal: AbortSignal): Promise<DashboardData> {
  const [dashboard, results] = await Promise.all([
    getJson<DashboardResponse>('/dashboard', signal),
    getJson<ProcessingResult[]>('/results', signal),
  ]);
  return { ...dashboard, results };
}

export const fetchSession = (signal: AbortSignal) => getJson<Session>('/auth/session', signal);

export async function signIn(email: string, password: string): Promise<Session> {
  const response = await request('/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return (await response.json()) as Session;
}

export async function signOut(session: Session): Promise<void> {
  await request('/auth/session', {
    method: 'DELETE',
    headers: { 'X-CSRF-Token': session.csrfToken },
  });
}
