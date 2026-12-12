import type { ApiError } from '@trip-planner/shared';

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

// Called when the server says we're not logged in (e.g. the session expired), so the app
// can send the user back to the login page. Set by App.tsx.
let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

/** Error thrown by api(): the server's message plus the HTTP status (e.g. 409 = edit conflict). */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

/** Small wrapper around fetch for the JSON API. Throws an ApiRequestError with the server's message. */
export async function api<T>(path: string, options: { method?: Method; body?: unknown } = {}): Promise<T> {
  const { method = 'GET', body } = options;
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data: unknown = await res.json().catch(() => null);
  if (res.status === 401 && !path.startsWith('/auth/')) onUnauthorized();
  if (!res.ok) {
    const message = (data as ApiError | null)?.error ?? `Request failed (${res.status})`;
    throw new ApiRequestError(message, res.status);
  }
  return data as T;
}

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

export const money = (n: number | null) =>
  n == null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export const isOverBudget = (t: { actual_cost: number | null; budget: number }) =>
  t.actual_cost !== null && t.actual_cost > t.budget;
