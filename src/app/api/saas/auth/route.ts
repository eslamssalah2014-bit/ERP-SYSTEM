import { NextResponse } from 'next/server';
import {
  COMPANY_001_ID,
  CentralControlPlane,
} from '@/lib/saas/control-plane';
import { TenantSecretVault } from '@/lib/saas/secret-vault';
import {
  TenantAccessError,
  TenantAuthorizationService,
  TenantResolver,
} from '@/lib/saas/tenant-connection-manager';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await CentralControlPlane.ensureReady();
    const { userId, activeCompanyId } = TenantResolver.extractRequestIdentity(request);
    const user = CentralControlPlane.getUserById(userId);
    if (!user) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }

    const allMemberships = CentralControlPlane.getUserMemberships(user.id).map((m) => ({
      membershipId: m.membership.id,
      companyId: m.company.id,
      companyCode: m.company.companyCode,
      companyName: m.company.companyName,
      companySlug: m.company.companySlug,
      companyStatus: m.company.companyStatus,
      roleCode: m.membership.roleCode,
      membershipStatus: m.membership.membershipStatus,
      isDefaultCompany: m.membership.isDefaultCompany,
      schemaVersion: m.database?.schemaVersion || '00009',
      planNameAr: m.plan?.planNameAr || 'الباقة المؤسسية',
    }));

    let activeContext = null;
    try {
      activeContext = TenantAuthorizationService.authorizeTenantAccess(user.id, activeCompanyId);
    } catch {
      // If activeCompanyId is suspended, fallback to first active membership if available
      const fallbackActive = allMemberships.find(
        (m) => m.companyStatus === 'active' && m.membershipStatus === 'active'
      );
      if (fallbackActive) {
        activeContext = TenantAuthorizationService.authorizeTenantAccess(
          user.id,
          fallbackActive.companyId
        );
      }
    }

    return NextResponse.json({
      authenticated: true,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        platformRole: user.platformRole,
      },
      activeCompany: activeContext
        ? {
            id: activeContext.company.id,
            companyCode: activeContext.company.companyCode,
            companyName: activeContext.company.companyName,
            companySlug: activeContext.company.companySlug,
            companyStatus: activeContext.company.companyStatus,
            roleCode: activeContext.membership.roleCode,
            schemaVersion: activeContext.databaseRegistry.schemaVersion,
            projectReference: activeContext.databaseRegistry.supabaseProjectReference,
          }
        : null,
      memberships: allMemberships,
    });
  } catch (err: any) {
    return NextResponse.json(
      { authenticated: false, error: err?.message || 'Session error' },
      { status: 401 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await CentralControlPlane.ensureReady();
    const body = await request.json();
    const { action } = body;

    if (action === 'login') {
      const { email, password, preferredCompanyId } = body;
      if (!email || !password) {
        return NextResponse.json(
          { success: false, error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' },
          { status: 400 }
        );
      }

      const user = CentralControlPlane.getUserByEmail(email);
      if (!user || !TenantSecretVault.verifyPassword(password, user.passwordHash)) {
        return NextResponse.json(
          { success: false, error: 'بيانات الدخول غير صحيحة.' },
          { status: 401 }
        );
      }

      if (user.accountStatus !== 'active') {
        return NextResponse.json(
          { success: false, error: 'هذا الحساب موقوف حالياً.' },
          { status: 403 }
        );
      }

      const memberships = CentralControlPlane.getUserMemberships(user.id).filter(
        (m) => m.membership.membershipStatus === 'active'
      );

      if (memberships.length === 0) {
        return NextResponse.json(
          { success: false, error: 'لا توجد شركات مرتبطة بهذا الحساب.' },
          { status: 403 }
        );
      }

      const activeMemberships = memberships.filter((m) => m.company.companyStatus === 'active');
      if (activeMemberships.length === 0) {
        const suspendedName = memberships[0].company.companyName;
        return NextResponse.json(
          {
            success: false,
            code: 'COMPANY_SUSPENDED',
            error: `تم إيقاف حساب الشركة (${suspendedName}) مؤقتاً. يرجى مراجعة إدارة المنصة.`,
          },
          { status: 403 }
        );
      }

      const targetMembership =
        (preferredCompanyId &&
          activeMemberships.find(
            (m) =>
              m.company.id === preferredCompanyId || m.company.companySlug === preferredCompanyId
          )) ||
        activeMemberships.find((m) => m.membership.isDefaultCompany) ||
        activeMemberships[0];

      const now = Date.now();
      const token = TenantSecretVault.signSessionToken({
        userId: user.id,
        email: user.email,
        platformRole: user.platformRole,
        activeCompanyId: targetMembership.company.id,
        issuedAt: now,
        expiresAt: now + 7 * 24 * 60 * 60 * 1000,
      });

      CentralControlPlane.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.platformRole,
        targetCompanyId: targetMembership.company.id,
        actionType: 'CENTRAL_USER_LOGIN',
        actionCategory: 'auth',
        severity: 'info',
        description: `تسجيل دخول ناجح للمستخدم (${user.email}) إلى شركة (${targetMembership.company.companyName}).`,
      });
      await CentralControlPlane.flushToCloud();

      const response = NextResponse.json({
        success: true,
        token,
        requiresCompanySelection: activeMemberships.length > 1 && !preferredCompanyId,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          platformRole: user.platformRole,
        },
        activeCompany: {
          id: targetMembership.company.id,
          companyCode: targetMembership.company.companyCode,
          companyName: targetMembership.company.companyName,
          companySlug: targetMembership.company.companySlug,
          roleCode: targetMembership.membership.roleCode,
        },
        memberships: memberships.map((m) => ({
          companyId: m.company.id,
          companyCode: m.company.companyCode,
          companyName: m.company.companyName,
          companySlug: m.company.companySlug,
          companyStatus: m.company.companyStatus,
          roleCode: m.membership.roleCode,
        })),
      });

      response.cookies.set('sanad_session_token', token, {
        httpOnly: true,
        path: '/',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60,
      });
      response.cookies.set('sanad_active_company_id', targetMembership.company.id, {
        httpOnly: false,
        path: '/',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60,
      });

      return response;
    }

    if (action === 'switch_company') {
      const { companyId } = body;
      const { userId } = TenantResolver.extractRequestIdentity(request);
      const context = TenantAuthorizationService.authorizeTenantAccess(userId, companyId);

      const now = Date.now();
      const token = TenantSecretVault.signSessionToken({
        userId: context.user.id,
        email: context.user.email,
        platformRole: context.user.platformRole,
        activeCompanyId: context.company.id,
        issuedAt: now,
        expiresAt: now + 7 * 24 * 60 * 60 * 1000,
      });

      CentralControlPlane.appendAuditLog({
        actorUserId: context.user.id,
        actorEmail: context.user.email,
        actorRole: context.user.platformRole,
        targetCompanyId: context.company.id,
        actionType: 'TENANT_COMPANY_SWITCHED',
        actionCategory: 'auth',
        severity: 'info',
        description: `قام المستخدم (${context.user.email}) بالتبديل إلى شركة (${context.company.companyName}).`,
      });
      await CentralControlPlane.flushToCloud();

      const response = NextResponse.json({
        success: true,
        token,
        activeCompany: {
          id: context.company.id,
          companyCode: context.company.companyCode,
          companyName: context.company.companyName,
          companySlug: context.company.companySlug,
          roleCode: context.membership.roleCode,
          schemaVersion: context.databaseRegistry.schemaVersion,
        },
      });

      response.cookies.set('sanad_session_token', token, {
        httpOnly: true,
        path: '/',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60,
      });
      response.cookies.set('sanad_active_company_id', context.company.id, {
        httpOnly: false,
        path: '/',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60,
      });

      return response;
    }

    if (action === 'change_password') {
      const { currentPassword, newPassword } = body;
      if (!currentPassword || !newPassword || String(newPassword).length < 8) {
        return NextResponse.json(
          { success: false, error: 'يجب إدخال كلمة المرور الحالية وكلمة مرور جديدة لا تقل عن 8 أحرف.' },
          { status: 400 }
        );
      }

      const { userId } = TenantResolver.extractRequestIdentity(request);
      const state = CentralControlPlane.getState();
      const user = state.users.find((u) => u.id === userId);
      if (!user) {
        return NextResponse.json({ success: false, error: 'المستخدم غير موجود.' }, { status: 404 });
      }

      if (!TenantSecretVault.verifyPassword(currentPassword, user.passwordHash)) {
        return NextResponse.json(
          { success: false, error: 'كلمة المرور الحالية غير صحيحة.' },
          { status: 401 }
        );
      }

      user.passwordHash = TenantSecretVault.hashPassword(newPassword);
      user.updatedAt = new Date().toISOString();
      CentralControlPlane.saveState(state);
      CentralControlPlane.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.platformRole,
        actionType: 'CENTRAL_PASSWORD_CHANGED',
        actionCategory: 'security',
        severity: 'info',
        description: `قام المستخدم (${user.email}) بتحديث كلمة المرور المركزية بنجاح.`,
      });
      await CentralControlPlane.flushToCloud();

      return NextResponse.json({
        success: true,
        message: 'تم تحديث كلمة المرور بنجاح.',
      });
    }

    if (action === 'logout') {
      const response = NextResponse.json({ success: true });
      response.cookies.delete('sanad_session_token');
      response.cookies.delete('sanad_active_company_id');
      return response;
    }

    return NextResponse.json({ success: false, error: 'Unsupported auth action' }, { status: 400 });
  } catch (err: any) {
    if (err instanceof TenantAccessError) {
      return NextResponse.json(
        { success: false, code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { success: false, error: err?.message || 'Authentication error' },
      { status: 500 }
    );
  }
}

