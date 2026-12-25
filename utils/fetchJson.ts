import { API_URL } from './config';
import { isPublicPath } from './publicPaths';

/** A refused request: the backend's message, plus its `code` when it sends one (e.g. ORDER_KEY_REUSED). */
export class ApiError extends Error {
    constructor(message: string, readonly status: number, readonly body: Record<string, unknown> | null) {
        super(message);
        this.name = 'ApiError';
    }
    get code() {
        return typeof this.body?.code === 'string' ? this.body.code : null;
    }
}

/**
 * fetch() for the backend: sends the session cookie (the API is on another subdomain, so it needs
 * credentials: 'include'). A 401 on an admin page means the session is gone → back to /login.
 */
export async function apiFetch(input: string, init?: RequestInit) {
    const res = await fetch(input, input.startsWith(API_URL) ? { credentials: 'include', ...init } : init);
    if (res.status === 401 && typeof window !== 'undefined' && !isPublicPath(window.location.pathname)) {
        window.location.assign('/login');
    }
    return res;
}

export async function fetchJson(input: string, init?: RequestInit) {
    const res = await apiFetch(input, init);
    if (!res.ok) {
        let message = `Request failed (${res.status}): ${input}`;
        let body: Record<string, unknown> | null = null;
        try {
            body = await res.json();
            if (typeof body?.message === 'string' && body.message) message = body.message;
        } catch { /* response body wasn't JSON */ }
        throw new ApiError(message, res.status, body);
    }
    return res.json();
}
