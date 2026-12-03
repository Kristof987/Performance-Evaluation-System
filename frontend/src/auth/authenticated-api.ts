import { API_BASE_URL } from '../config';

export type AccessTokenGetter = () => Promise<string>;

export class ApiAccessError extends Error {
  readonly status: 401 | 403;

  constructor(status: 401 | 403, detail?: string) {
    super(status === 401 ? 'Your session could not be verified. Sign in again.' : detail ?? 'You do not have permission to perform this action.');
    this.status = status;
  }
}

async function authenticatedApiFetch(
  getAccessToken: AccessTokenGetter,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  let token: string;
  try {
    token = await getAccessToken();
  } catch {
    throw new Error('Could not acquire an access token. Please try again.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  if (response.status === 401 || response.status === 403) {
    const body: unknown = response.status === 403 ? await response.json().catch(() => null) : null;
    const detail = body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string'
      ? body.detail : undefined;
    throw new ApiAccessError(response.status, detail);
  }
  return response;
}

/** A failed API call; the message is the server's `detail` (or `detail.message`) when it sent one. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly detail: string | null;

  constructor(status: number, detail: string | null, fallback: string) {
    super(detail ?? fallback);
    this.status = status;
    this.detail = detail;
  }
}

function errorDetail(body: unknown): string | null {
  const detail = body && typeof body === 'object' && 'detail' in body ? body.detail : null;
  if (typeof detail === 'string') return detail;
  const message = detail && typeof detail === 'object' && 'message' in detail ? detail.message : null;
  return typeof message === 'string' ? message : null;
}

/**
 * Authenticated JSON request. `json` becomes the request body; a non-2xx answer throws
 * ApiRequestError with the server's message, or `fallback` when it sent none.
 */
export async function apiRequest<T>(getAccessToken: AccessTokenGetter, path: string,
  { json, fallback = 'The request failed. Try again.', ...init }: RequestInit & { json?: unknown; fallback?: string } = {}): Promise<T> {
  if (json !== undefined) {
    init.body = JSON.stringify(json);
    init.headers = { 'Content-Type': 'application/json', ...init.headers };
  }
  const response = await authenticatedApiFetch(getAccessToken, path, init);
  const text = await response.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!response.ok) throw new ApiRequestError(response.status, errorDetail(body), fallback);
  return body as T;
}
