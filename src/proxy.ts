import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// =============================================================================
// SANAD ERP - NEXT.JS 16 AUTHENTICATION & ROUTE PROTECTION PROXY
// Enforces mandatory central authentication across all ERP pages and APIs.
// Public allowlist: /login, /api/saas/auth, /api/health, and static assets.
// Cryptographic HMAC-SHA256 verification is additionally enforced server-side
// inside TenantResolver for every API call.
// =============================================================================

const PUBLIC_PATHS = ['/login', '/api/saas/auth', '/api/health'];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const cookieToken = request.cookies.get('sanad_session_token')?.value;
  const headerToken = request.headers.get('x-sanad-session-token');
  const token = headerToken || cookieToken;

  const hasSignedFormat = Boolean(token && token.includes('.') && token.length > 24);

  if (!hasSignedFormat) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        {
          success: false,
          code: 'AUTH_REQUIRED',
          error: 'يرجى تسجيل الدخول أولاً للوصول إلى النظام.',
        },
        { status: 401 }
      );
    }

    const loginUrl = new URL('/login', request.url);
    if (pathname && pathname !== '/') {
      loginUrl.searchParams.set('next', pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)',
  ],
};
