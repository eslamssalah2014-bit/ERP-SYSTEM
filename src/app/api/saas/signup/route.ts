import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { CentralControlPlane } from '@/lib/saas/control-plane';
import { isCentralSupabaseConfigured } from '@/lib/saas/control-plane-cloud';
import { DEFAULT_TRIAL_DAYS, findOfficialPlan } from '@/lib/saas/plans-catalog';
import { TenantSecretVault } from '@/lib/saas/secret-vault';
import { TenantProvisioningService } from '@/lib/saas/tenant-connection-manager';

export const dynamic = 'force-dynamic';

function readCookieFromRequest(request: Request, name: string): string | null {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function generateUniqueSlug(companyName: string, email: string, existingSlugs: Set<string>): string {
  const fromName = companyName
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 24);

  const emailPrefix = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 18);

  const base =
    (fromName.length >= 3 ? fromName : emailPrefix.length >= 3 ? emailPrefix : 'co')
      .replace(/^-+|-+$/g, '') || 'co';

  if (!existingSlugs.has(base) && /^[a-z0-9][a-z0-9-]{2,36}$/.test(base)) {
    return base;
  }

  for (let i = 0; i < 20; i++) {
    const suffix = crypto.randomBytes(2).toString('hex');
    const candidate = `${base.slice(0, 28)}-${suffix}`;
    if (!existingSlugs.has(candidate)) {
      return candidate;
    }
  }

  return `co-${Date.now().toString(36)}`;
}

export async function POST(request: Request) {
  try {
    await CentralControlPlane.ensureReady(true);
    const body = await request.json();

    // Check if the user came from verified Google OAuth
    const googleCookie = readCookieFromRequest(request, 'mokhalasa_google_pending');
    const googleIdentity = TenantSecretVault.verifyShortLivedToken<{
      email: string;
      fullName: string;
      avatarUrl?: string;
      provider: 'google';
    }>(googleCookie);

    const isGoogleSignup = Boolean(body.useGoogleIdentity && googleIdentity?.email);

    const companyName = String(body.companyName || '').trim();
    const companyPhone = String(body.companyPhone || '').trim();
    const companyAddress = String(body.companyAddress || 'القاهرة، مصر').trim();
    const currency = String(body.currency || 'EGP').trim().toUpperCase();
    const adminFullName = isGoogleSignup
      ? String(body.adminFullName || googleIdentity!.fullName || '').trim()
      : String(body.adminFullName || '').trim();
    const adminEmail = (
      isGoogleSignup ? googleIdentity!.email : String(body.adminEmail || '')
    )
      .trim()
      .toLowerCase();
    const adminPassword = isGoogleSignup
      ? `GAuth#${crypto.randomBytes(18).toString('hex')}`
      : String(body.adminPassword || '');

    const requestedPlan = findOfficialPlan(body.planCode || body.planId || 'professional');
    const billingCycle: 'monthly' | 'annual' =
      body.billingCycle === 'annual' ? 'annual' : 'monthly';
    const wantsTrial = body.startTrial !== false;

    if (companyName.length < 2) {
      return NextResponse.json(
        { success: false, error: 'يرجى إدخال اسم الشركة (حرفان على الأقل).' },
        { status: 400 }
      );
    }

    if (adminFullName.length < 2) {
      return NextResponse.json(
        { success: false, error: 'يرجى إدخال اسم مسؤول الحساب.' },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
      return NextResponse.json(
        { success: false, error: 'يرجى إدخال بريد إلكتروني صحيح.' },
        { status: 400 }
      );
    }

    if (!isGoogleSignup && adminPassword.length < 6) {
      return NextResponse.json(
        { success: false, error: 'كلمة المرور يجب أن لا تقل عن 6 أحرف.' },
        { status: 400 }
      );
    }

    // Prevent duplicate registration for an email that already owns an account
    const existingUser = CentralControlPlane.getUserByEmail(adminEmail);
    if (existingUser) {
      return NextResponse.json(
        {
          success: false,
          code: 'EMAIL_ALREADY_REGISTERED',
          error: 'هذا البريد الإلكتروني مسجل بالفعل في مخالصة. يرجى تسجيل الدخول مباشرة.',
        },
        { status: 409 }
      );
    }

    const state = CentralControlPlane.getState();
    const existingSlugs = new Set(state.companies.map((c) => c.companySlug.toLowerCase()));
    const rawRequestedSlug = String(body.companySlug || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');

    const companySlug =
      rawRequestedSlug.length >= 3 && !existingSlugs.has(rawRequestedSlug)
        ? rawRequestedSlug
        : generateUniqueSlug(companyName, adminEmail, existingSlugs);

    const isFreePlan = requestedPlan.planCode === 'free';
    // Any paid plan (or any plan with startTrial=true) gets a 14-day free trial;
    // Free plan is active forever (and user can also trial Pro/Enterprise 14 days anytime from inside!)
    const subscriptionStatus: 'trial' | 'active' =
      !isFreePlan && wantsTrial ? 'trial' : 'active';

    const connectionMode = isCentralSupabaseConfigured()
      ? 'schema_per_tenant'
      : 'isolated_tenant_partition';

    const result = await TenantProvisioningService.provisionNewCompany({
      companyName,
      companySlug,
      legalName: companyName,
      companyEmail: adminEmail,
      companyPhone,
      companyAddress,
      currency,
      language: 'ar',
      subscriptionPlanId: requestedPlan.id,
      subscriptionStatus,
      billingCycle,
      trialDays: DEFAULT_TRIAL_DAYS,
      isSelfSignup: true,
      connectionMode,
      adminFullName,
      adminEmail,
      adminPassword,
      idempotencyKey: `self-signup-${companySlug}-${Date.now()}`,
      actorEmail: adminEmail,
    });

    await CentralControlPlane.flushToCloud();

    const createdUser = CentralControlPlane.getUserByEmail(adminEmail);
    if (!createdUser) {
      throw new Error('تعذر استرجاع بيانات الحساب بعد التأسيس.');
    }

    if (isGoogleSignup && googleIdentity?.avatarUrl) {
      createdUser.avatarUrl = googleIdentity.avatarUrl;
      CentralControlPlane.saveState(CentralControlPlane.getState());
      await CentralControlPlane.flushToCloud();
    }

    // Issue authenticated session cookie immediately so the user lands right inside their new ERP
    const now = Date.now();
    const token = TenantSecretVault.signSessionToken({
      userId: createdUser.id,
      email: createdUser.email,
      platformRole: createdUser.platformRole,
      activeCompanyId: result.company.id,
      issuedAt: now,
      expiresAt: now + 7 * 24 * 60 * 60 * 1000,
    });

    const response = NextResponse.json({
      success: true,
      message:
        subscriptionStatus === 'trial'
          ? `مرحباً بك في مخالصة! تم إنشاء شركة (${result.company.companyName}) وتفعيل الفترة التجريبية المجانية لمدة ${DEFAULT_TRIAL_DAYS} يوماً بنجاح.`
          : `مرحباً بك في مخالصة! تم إنشاء وتفعيل شركة (${result.company.companyName}) بنجاح.`,
      company: {
        id: result.company.id,
        companyCode: result.company.companyCode,
        companyName: result.company.companyName,
        companySlug: result.company.companySlug,
        schemaName: result.databaseRegistry.schemaName,
        connectionMode: result.databaseRegistry.connectionMode,
      },
      subscription: {
        planCode: requestedPlan.planCode,
        planNameAr: requestedPlan.planNameAr,
        status: subscriptionStatus,
        trialDays: subscriptionStatus === 'trial' ? DEFAULT_TRIAL_DAYS : 0,
        endsAt: result.company.subscriptionEndDate,
      },
      user: {
        id: createdUser.id,
        email: createdUser.email,
        fullName: createdUser.fullName,
        platformRole: createdUser.platformRole,
      },
    });

    response.cookies.set('sanad_session_token', token, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60,
    });
    response.cookies.set('sanad_active_company_id', result.company.id, {
      httpOnly: false,
      path: '/',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60,
    });
    // Clear pending Google signup cookie if present
    response.cookies.set('mokhalasa_google_pending', '', {
      httpOnly: true,
      path: '/',
      maxAge: 0,
    });

    return response;
  } catch (err: any) {
    console.error('[SelfSignup] Provisioning failed:', err);
    return NextResponse.json(
      {
        success: false,
        error: err?.message || 'حدث خطأ أثناء إنشاء حساب الشركة. يرجى المحاولة مرة أخرى.',
      },
      { status: 500 }
    );
  }
}
