import { NextResponse } from 'next/server';
import { TenantSecretVault } from '@/lib/saas/secret-vault';

export const dynamic = 'force-dynamic';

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
  const token = readCookie(request, 'mokhalasa_google_pending');
  const data = TenantSecretVault.verifyShortLivedToken<{
    email: string;
    fullName: string;
    avatarUrl?: string;
    provider: 'google';
  }>(token);

  if (!data?.email) {
    return NextResponse.json({ hasGoogleProfile: false });
  }

  return NextResponse.json({
    hasGoogleProfile: true,
    profile: {
      email: data.email,
      fullName: data.fullName,
      avatarUrl: data.avatarUrl,
    },
  });
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set('mokhalasa_google_pending', '', {
    httpOnly: true,
    path: '/',
    maxAge: 0,
  });
  return response;
}
