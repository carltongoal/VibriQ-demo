import type { DashboardData, DashboardResponse, ProcessingResult } from '../types';

// Requests go to the server that delivered this page, which adds the API key.
async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, { signal });
  if (!response.ok) {
    throw new Error(`Backend returned ${response.status} for ${path}`);
  }
  return (await response.json()) as T;
}

export async function fetchDashboardData(signal: AbortSignal): Promise<DashboardData> {
  const [dashboard, results] = await Promise.all([
    getJson<DashboardResponse>('/dashboard', signal),
    getJson<ProcessingResult[]>('/dashboard/stats', signal),
  ]);
  return { ...dashboard, results };
}
