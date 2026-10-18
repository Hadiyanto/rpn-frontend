import { apiFetch } from './fetchJson';

/** Admin-only backend calls; the session cookie is the credential (see apiFetch). */
export async function adminFetchJson(url: string, init: RequestInit = {}) {
    return apiFetch(url, init);
}
