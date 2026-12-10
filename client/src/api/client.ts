import { getDeviceId } from '../db/db';

/**
 * Talks to the server. All calls go to `/api/v1` on the same address as the app,
 * which the host forwards to the backend (API design 2.2).
 *
 * The access token lives in memory only. When it expires, the client gets a new one
 * from the refresh-token cookie once and repeats the request.
 */

export const API_BASE = '/api/v1';

/** An error answer from the server, with its code (API design 1.3). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The server could not be reached (no internet, server asleep or down). */
export class NetworkError extends Error {
  constructor(message = 'Network unavailable') {
    super(message);
    this.name = 'NetworkError';
  }
}

let accessToken: string | null = null;
let sessionExpiredHandler: ((error: ApiError) => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function hasAccessToken(): boolean {
  return accessToken !== null;
}

/** Called when the user must log in again (refresh refused). */
export function onSessionExpired(handler: (error: ApiError) => void): void {
  sessionExpiredHandler = handler;
}

/** Codes from /auth/refresh meaning the login is over and the user must log in again. */
const LOGIN_REQUIRED = new Set(['UNAUTHENTICATED', 'ACCOUNT_INACTIVE']);

async function send(method: string, path: string, body: unknown, withToken: boolean) {
  const headers: Record<string, string> = { 'X-Device-Id': await getDeviceId() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (withToken && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new NetworkError();
  }
}

async function readError(res: Response): Promise<ApiError> {
  try {
    const json = (await res.json()) as {
      error?: { code?: string; message?: string; details?: unknown };
    };
    return new ApiError(
      res.status,
      json.error?.code ?? 'INTERNAL_ERROR',
      json.error?.message ?? res.statusText,
      json.error?.details,
    );
  } catch {
    // Not JSON: the host or a proxy answered (e.g. the free server is waking up).
    if (res.status >= 500) throw new NetworkError(`Server unavailable (${res.status})`);
    return new ApiError(res.status, 'INTERNAL_ERROR', res.statusText);
  }
}

let refreshing: Promise<boolean> | null = null;

/**
 * Gets a new access token from the refresh cookie. Several requests may need this
 * at once; they all share one refresh call. Returns false if the user must log in.
 */
export function refreshAccessToken(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await send('POST', '/auth/refresh', undefined, false);
      if (res.ok) {
        const json = (await res.json()) as { data: { accessToken: string } };
        accessToken = json.data.accessToken;
        return true;
      }
      const error = await readError(res);
      if (LOGIN_REQUIRED.has(error.code)) {
        accessToken = null;
        sessionExpiredHandler?.(error);
        return false;
      }
      throw error;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

interface RequestOptions {
  body?: unknown;
  /** Send the access token (default true). */
  auth?: boolean;
}

/** Sends a request and returns the `data` part of the answer. */
export async function api<T>(
  method: string,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const withToken = options.auth ?? true;
  if (withToken && !accessToken && !(await refreshAccessToken())) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Please log in again.');
  }

  let res = await send(method, path, options.body, withToken);
  if (res.status === 401 && withToken) {
    const error = await readError(res);
    if (error.code !== 'UNAUTHENTICATED') throw error;
    if (!(await refreshAccessToken())) throw error;
    res = await send(method, path, options.body, withToken);
  }
  if (!res.ok) throw await readError(res);
  if (res.status === 204) return undefined as T;
  const json = (await res.json()) as { data: T };
  return json.data;
}

export const http = {
  get: <T>(path: string, options?: RequestOptions) => api<T>('GET', path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    api<T>('POST', path, { ...options, body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    api<T>('PATCH', path, { ...options, body }),
  delete: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    api<T>('DELETE', path, { ...options, body }),
};
