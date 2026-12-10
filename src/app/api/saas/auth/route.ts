import { NextResponse } from 'next/server';
import {
  CentralControlPlane,
} from '@/lib/saas/control-plane';
import { TenantSecretVault } from '@/lib/saas/secret-vault';
import {
  TenantAccessError,
  TenantAuthorizationService,
  TenantConnectionManager,
  TenantResolver,
} from '@/lib/saas/tenant-connection-manager';
import { resolveTenantEntityDefaults } from '@/lib/saas/request-context';
import { ensureUserInTenantUsersTable } from '@/lib/server/tenant-user-sync';

export const dynamic = 'force-dynamic';

const PLATFORM_ADMIN_ROLES = new Set([
  'super_admin',
  'platform_admin',
  'support_admin',
  'billing_admin',
]);

export async function GET(request: Request) {
  try {
    await CentralControlPlane.ensureReady();
    const cookiesHeader = request.headers.get('cookie') || '';
    const tokenCookie = cookiesHeader
      .split(';')
      .map((p) => p.trim())
      .find((p) => p.startsWith('sanad_session_token='))
      ?.slice('sanad_session_token='.length);
    const headerToken = request.headers.get('x-sanad-session-token') || tokenCookie || null;
    const verified = TenantSecretVault.verifySessionToken(headerToken ? decodeURIComponent(headerToken) : null);
    if (!verified) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }
    const user = CentralControlPlane.getUserById(verified.userId);
    if (!user) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }

    const url = new URL(request.url, 'http://localhost');
    const cookieActiveCo = cookiesHeader
      .split(';')
      .map((p) => p.trim())
      .find((p) => p.startsWith('sanad_active_company_id='))
      ?.slice('sanad_active_company_id='.length);
    const activeCompanyId =
      request.headers.get('x-sanad-company-id') ||
      (cookieActiveCo ? decodeURIComponent(cookieActiveCo) : '') ||
      url.searchParams.get('companyId') ||
      verified.activeCompanyId ||
      '';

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
      schemaVersion: m.database?.schemaVersion || '00011',
      planNameAr: m.plan?.planNameAr || 'الباقة المؤسسية',
    }));

    let activeContext = null;
    if (activeCompanyId) {
      try {
        activeContext = TenantAuthorizationService.authorizeTenantAccess(user.id, activeCompanyId);
      } catch {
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
    } else if (!PLATFORM_ADMIN_ROLES.has(user.platformRole)) {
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
      const isPlatformStaff = PLATFORM_ADMIN_ROLES.has(user.platformRole);

      if (memberships.length === 0 && !isPlatformStaff) {
        return NextResponse.json(
          { success: false, error: 'لا توجد شركات مرتبطة بهذا الحساب.' },
          { status: 403 }
        );
      }

      const activeMemberships = memberships.filter((m) => m.company.companyStatus === 'active');
      if (activeMemberships.length === 0 && !isPlatformStaff) {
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
        activeMemberships[0] ||
        null;

      const targetCompanyId = targetMembership?.company.id || '';
      const now = Date.now();
      const token = TenantSecretVault.signSessionToken({
        userId: user.id,
        email: user.email,
        platformRole: user.platformRole,
        activeCompanyId: targetCompanyId,
        issuedAt: now,
        expiresAt: now + 7 * 24 * 60 * 60 * 1000,
      });

      CentralControlPlane.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.platformRole,
        targetCompanyId: targetCompanyId || undefined,
        actionType: 'CENTRAL_USER_LOGIN',
        actionCategory: 'auth',
        severity: 'info',
        description: targetMembership
          ? `تسجيل دخول ناجح للمستخدم (${user.email}) إلى شركة (${targetMembership.company.companyName}).`
          : `تسجيل دخول ناجح لمدير المنصة (${user.email}) إلى البوابة المركزية.`,
      });
      await CentralControlPlane.flushToCloud();

      // Ensure logged-in user exists in the active tenant's `users` table so FKs never break
      if (targetMembership) {
        try {
          const tenantClient = TenantConnectionManager.getClientForCompany(targetMembership.company.id);
          const tenantDefaults = await resolveTenantEntityDefaults(tenantClient, targetMembership.company.id);
          await ensureUserInTenantUsersTable({
            client: tenantClient,
            companyId: targetMembership.company.id,
            organizationId: tenantDefaults.organizationId,
            defaultBranchId: tenantDefaults.branchId,
            user: {
              id: user.id,
              email: user.email,
              fullName: user.fullName,
              platformRole: user.platformRole,
            },
            membershipRoleCode: targetMembership.membership.roleCode,
            force: true,
          });
        } catch (syncErr) {
          console.warn('[Auth Login] Tenant user sync warning:', syncErr);
        }
      }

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
        activeCompany: targetMembership
          ? {
              id: targetMembership.company.id,
              companyCode: targetMembership.company.companyCode,
              companyName: targetMembership.company.companyName,
              companySlug: targetMembership.company.companySlug,
              roleCode: targetMembership.membership.roleCode,
            }
          : null,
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
      if (targetCompanyId) {
        response.cookies.set('sanad_active_company_id', targetCompanyId, {
          httpOnly: false,
          path: '/',
          sameSite: 'lax',
          maxAge: 7 * 24 * 60 * 60,
        });
      } else {
        response.cookies.set('sanad_active_company_id', '', {
          httpOnly: false,
          path: '/',
          sameSite: 'lax',
          maxAge: 0,
        });
      }

      return response;
    }

    if (action === 'switch_company') {
      const { companyId } = body;
      if (!companyId || typeof companyId !== 'string') {
        return NextResponse.json(
          { success: false, error: 'يرجى تحديد معرف الشركة المطلوبة.' },
          { status: 400 }
        );
      }
      const cookiesHeader = request.headers.get('cookie') || '';
      const tokenCookie = cookiesHeader
        .split(';')
        .map((p) => p.trim())
        .find((p) => p.startsWith('sanad_session_token='))
        ?.slice('sanad_session_token='.length);
      const rawToken =
        request.headers.get('x-sanad-session-token') ||
        (tokenCookie ? decodeURIComponent(tokenCookie) : null);
      const verified = TenantSecretVault.verifySessionToken(rawToken);
      if (!verified) {
        return NextResponse.json(
          { success: false, error: 'جلستك غير صالحة أو منتهية. يرجى تسجيل الدخول أولاً.' },
          { status: 401 }
        );
      }
      const context = TenantAuthorizationService.authorizeTenantAccess(verified.userId, companyId);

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

      // Ensure switched user exists in the target tenant's `users` table so FKs never break
      try {
        const tenantClient = TenantConnectionManager.getClientForCompany(context.company.id);
        const tenantDefaults = await resolveTenantEntityDefaults(tenantClient, context.company.id);
        await ensureUserInTenantUsersTable({
          client: tenantClient,
          companyId: context.company.id,
          organizationId: tenantDefaults.organizationId,
          defaultBranchId: tenantDefaults.branchId,
          user: {
            id: context.user.id,
            email: context.user.email,
            fullName: context.user.fullName,
            platformRole: context.user.platformRole,
          },
          membershipRoleCode: context.membership.roleCode,
        });
      } catch (syncErr) {
        console.warn('[Auth Switch] Tenant user sync warning:', syncErr);
      }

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

      const { userId } = TenantResolver.extractRequestIdentity(request, { requireCompanyId: false });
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

