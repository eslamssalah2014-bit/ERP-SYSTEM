import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { TenantSecretVault } from '@/lib/saas/secret-vault';

export const dynamic = 'force-dynamic';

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

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('mode') === 'login' ? 'login' : 'signup';
  const plan = url.searchParams.get('plan') || 'professional';
  const cycle = url.searchParams.get('cycle') === 'annual' ? 'annual' : 'monthly';
  const origin = resolveOrigin(request);

  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();

  if (!clientId || !clientSecret) {
    const targetPath = mode === 'login' ? '/login' : '/signup';
    const fallbackUrl = new URL(targetPath, origin);
    fallbackUrl.searchParams.set('error', 'google_not_configured');
    if (mode === 'signup') {
      fallbackUrl.searchParams.set('plan', plan);
      fallbackUrl.searchParams.set('cycle', cycle);
    }
    return NextResponse.redirect(fallbackUrl);
  }

  const nonce = crypto.randomBytes(16).toString('hex');
  const stateToken = TenantSecretVault.signShortLivedToken(
    { nonce, mode, plan, cycle },
    10 * 60 * 1000
  );

  const redirectUri = `${origin}/api/saas/auth/google/callback`;
  const googleAuthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  googleAuthUrl.searchParams.set('client_id', clientId);
  googleAuthUrl.searchParams.set('redirect_uri', redirectUri);
  googleAuthUrl.searchParams.set('response_type', 'code');
  googleAuthUrl.searchParams.set('scope', 'openid email profile');
  googleAuthUrl.searchParams.set('access_type', 'online');
  googleAuthUrl.searchParams.set('prompt', 'select_account');
  googleAuthUrl.searchParams.set('state', stateToken);

  const response = NextResponse.redirect(googleAuthUrl.toString());
  response.cookies.set('mokhalasa_google_state', nonce, {
    httpOnly: true,
    path: '/',
    sameSite: 'lax',
    maxAge: 10 * 60,
  });

  return response;
}
