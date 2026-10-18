/** Customer pages (storefront, order form, order status) + PWA assets: no login needed. The rest is admin. */
export const isPublicPath = (pathname: string) =>
    pathname === '/' || pathname === '/login' || pathname === '/pesan'
    || pathname.startsWith('/status/') || pathname.startsWith('/bukti-transfer/')
    || pathname === '/sw.js' || pathname.startsWith('/js/') || pathname.startsWith('/json/')
    || /^\/(workbox|swe-worker|worker)-/.test(pathname);

/** Session cookie set by the backend (POST /api/auth/login); its content is checked there. */
export const SESSION_COOKIE = 'rpn_session';
