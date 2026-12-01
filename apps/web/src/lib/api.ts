import { useAppStore } from '../store/useAppStore';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { activeUserId, isCookieAuthenticated } = useAppStore.getState();
  const headers = new Headers(init?.headers);
  // Only send dev header when explicitly testing via dev switcher without an active HttpOnly session cookie
  if (!isCookieAuthenticated && activeUserId) {
    headers.set('x-kulo-demo-user', activeUserId);
  }
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (!res.ok) {
    let errData: { error?: string; message?: string } = {};
    try {
      errData = (await res.json()) as { error?: string; message?: string };
    } catch {
      // ignore parse failure
    }
    throw new ApiError(res.status, errData.error ?? 'API_ERROR', errData.message ?? `Request failed (${res.status})`);
  }

  return (await res.json()) as T;
}

export function getExportUrl(path: string): string {
  return `${API_BASE}${path}`;
}
