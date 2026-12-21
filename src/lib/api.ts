export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const RAW_API_BASE_URL = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

function isCoHostedPreview(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app');
}

export function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  if (!RAW_API_BASE_URL || isCoHostedPreview()) return url;
  return `${RAW_API_BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

export async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(resolveApiUrl(url), {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  const contentType = res.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    if (isJson) {
      try {
        const body = (await res.json()) as { error?: string };
        if (body?.error) msg = body.error;
      } catch {
        // ignore invalid json error body
      }
    }
    throw new ApiError(res.status, msg);
  }

  if (!isJson) {
    throw new ApiError(
      res.status,
      'Received non-JSON response from API. Verify VITE_API_URL points to your deployed backend.',
    );
  }

  return (await res.json()) as T;
}
