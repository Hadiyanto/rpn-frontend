import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE, isPublicPath } from '@/utils/publicPaths'

// Only checks that a session cookie exists (no network call per request). The backend validates
// it on every API call; a stale cookie gets a 401, apiFetch sends the user to /login and the
// backend clears the cookie.
export function middleware(request: NextRequest) {
    const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value)
    const { pathname } = request.nextUrl

    // Sudah login + akses halaman login → ke /orders
    if (hasSession && pathname === '/login') {
        return NextResponse.redirect(new URL('/orders', request.url))
    }

    // Belum login + akses route protected → ke /login
    if (!hasSession && !isPublicPath(pathname)) {
        return NextResponse.redirect(new URL('/login', request.url))
    }

    return NextResponse.next()
}

export const config = {
    matcher: [
        '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    ],
}
