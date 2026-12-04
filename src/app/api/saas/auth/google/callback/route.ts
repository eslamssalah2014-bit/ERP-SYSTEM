import { NextResponse } from 'next/server';
import { CentralControlPlane } from '@/lib/saas/control-plane';
import { TenantSecretVault } from '@/lib/saas/secret-vault';

export const dynamic = 'force-dynamic';

const PLATFORM_ADMIN_ROLES = new Set([
  'super_admin',
  'platform_admin',
  'support_admin',
  'billing_admin',
]);

function resolveOrigin(request: Request): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const proto = request.headers.get('x-forwarded-proto') || 'https';
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (host) {
    const scheme = host.includes('localhost') || host.startsWith('127.') ? 'http' : proto;
    return `${scheme}://${host}`;
  }
  return new URL(request.url).origin;
}

function readCookie(request: Request, name: string): string | null {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function GET(request: Request) {
  const origin = resolveOrigin(request);
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const stateParam = url.searchParams.get('state');
  const oauthError = url.searchParams.get('error');

  if (oauthError || !code || !stateParam) {
    return NextResponse.redirect(new URL('/signup?error=google_cancelled', origin));
  }

  const decodedState = TenantSecretVault.verifyShortLivedToken<{
    nonce: string;
    mode: 'login' | 'signup';
    plan: string;
    cycle: string;
  }>(stateParam);
  const cookieNonce = readCookie(request, 'mokhalasa_google_state');

  if (!decodedState || !cookieNonce || decodedState.nonce !== cookieNonce) {
    return NextResponse.redirect(new URL('/signup?error=google_state_invalid', origin));
  }

  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(new URL('/signup?error=google_not_configured', origin));
  }

  try {
    const redirectUri = `${origin}/api/saas/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      console.error('[Google OAuth] Token exchange failed:', tokenJson);
      return NextResponse.redirect(new URL('/signup?error=google_token_failed', origin));
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = await userRes.json();
    const email = String(profile?.email || '').trim().toLowerCase();
    const fullName = String(profile?.name || email.split('@')[0] || 'مستخدم مخالصة').trim();
    const avatarUrl = typeof profile?.picture === 'string' ? profile.picture : undefined;

    if (!email) {
      return NextResponse.redirect(new URL('/signup?error=google_no_email', origin));
    }

    await CentralControlPlane.ensureReady(true);
    const existingUser = CentralControlPlane.getUserByEmail(email);

    // If user already exists in Mokhalasa -> sign them straight into their workspace!
    if (existingUser && existingUser.accountStatus === 'active') {
      const memberships = CentralControlPlane.getUserMemberships(existingUser.id).filter(
        (m) => m.membership.membershipStatus === 'active' && m.company.companyStatus === 'active'
      );

      if (memberships.length > 0) {
        const target =
          memberships.find((m) => m.membership.isDefaultCompany) || memberships[0];
        const now = Date.now();
        const sessionToken = TenantSecretVault.signSessionToken({
          userId: existingUser.id,
          email: existingUser.email,
          platformRole: existingUser.platformRole,
          activeCompanyId: target.company.id,
          issuedAt: now,
          expiresAt: now + 7 * 24 * 60 * 60 * 1000,
        });

        CentralControlPlane.appendAuditLog({
          actorUserId: existingUser.id,
          actorEmail: existingUser.email,
          actorRole: existingUser.platformRole,
          targetCompanyId: target.company.id,
          actionType: 'GOOGLE_OAUTH_LOGIN',
          actionCategory: 'auth',
          severity: 'info',
          description: `تسجيل دخول ناجح عبر Google للمستخدم (${existingUser.email}) إلى شركة (${target.company.companyName}).`,
        });
        await CentralControlPlane.flushToCloud();

        const dest = PLATFORM_ADMIN_ROLES.has(existingUser.platformRole) ? '/super-admin' : '/';
        const response = NextResponse.redirect(new URL(dest, origin));
        response.cookies.set('sanad_session_token', sessionToken, {
          httpOnly: true,
          path: '/',
          sameSite: 'lax',
          maxAge: 7 * 24 * 60 * 60,
        });
        response.cookies.set('sanad_active_company_id', target.company.id, {
          httpOnly: false,
          path: '/',
          sameSite: 'lax',
          maxAge: 7 * 24 * 60 * 60,
        });
        response.cookies.set('mokhalasa_google_state', '', { path: '/', maxAge: 0 });
        return response;
      }
    }

    // Brand-new Google user -> store verified Google identity in signed HttpOnly cookie
    // and send them to /signup?google=1 to enter their company name & plan!
    const pendingToken = TenantSecretVault.signShortLivedToken(
      {
        email,
        fullName,
        avatarUrl,
        provider: 'google',
      },
      30 * 60 * 1000
    );

    const signupUrl = new URL('/signup', origin);
    signupUrl.searchParams.set('google', '1');
    if (decodedState.plan) signupUrl.searchParams.set('plan', decodedState.plan);
    if (decodedState.cycle) signupUrl.searchParams.set('cycle', decodedState.cycle);

    const response = NextResponse.redirect(signupUrl);
    response.cookies.set('mokhalasa_google_pending', pendingToken, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      maxAge: 30 * 60,
    });
    response.cookies.set('mokhalasa_google_state', '', { path: '/', maxAge: 0 });
    return response;
  } catch (err) {
    console.error('[Google OAuth] Callback error:', err);
    return NextResponse.redirect(new URL('/signup?error=google_callback_error', origin));
  }
}
