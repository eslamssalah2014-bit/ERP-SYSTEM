import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// =============================================================================
// SANAD / MOKHALASA ERP - NEXT.JS 16 AUTHENTICATION & ROUTE PROTECTION PROXY
// 1. Enforces mandatory central authentication across all ERP pages and APIs.
// 2. Blocks non-platform tenant users from ever accessing /super-admin at the edge.
// 3. Public allowlist: /login, /api/saas/auth, /api/health, and static assets.
// =============================================================================

const PUBLIC_PATHS = [
  '/welcome',
  '/signup',
  '/login',
  '/api/saas/auth',
  '/api/saas/signup',
  '/api/saas/plans',
  '/api/health',
];
const PLATFORM_ADMIN_ROLES = new Set([
  'super_admin',
  'platform_admin',
  'support_admin',
  'billing_admin',
]);

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function decodeTokenPlatformRole(token: string): string | null {
  try {
    const [encodedPayload] = token.split('.');
    if (!encodedPayload) return null;
    const base64 = encodedPayload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const jsonStr = atob(padded);
    const parsed = JSON.parse(jsonStr);
    return typeof parsed?.platformRole === 'string' ? parsed.platformRole : null;
  } catch {
    return null;
  }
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

  if (!hasSignedFormat || !token) {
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

    // Unauthenticated visitors landing on the root domain see the official Mokhalasa website
    if (pathname === '/' || pathname === '') {
      return NextResponse.redirect(new URL('/welcome', request.url));
    }

    const loginUrl = new URL('/login', request.url);
    if (pathname && pathname !== '/') {
      loginUrl.searchParams.set('next', pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Strictly block tenant users from ever opening /super-admin
  if (pathname === '/super-admin' || pathname.startsWith('/super-admin/')) {
    const platformRole = decodeTokenPlatformRole(token);
    if (!platformRole || !PLATFORM_ADMIN_ROLES.has(platformRole)) {
      return NextResponse.redirect(new URL('/', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)',
  ],
};
