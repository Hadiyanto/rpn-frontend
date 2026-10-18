import { API_URL } from './config';
import { isPublicPath } from './publicPaths';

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
        try {
            const body = await res.json();
            if (body?.message) message = body.message;
        } catch { /* response body wasn't JSON */ }
        throw new Error(message);
    }
    return res.json();
}
