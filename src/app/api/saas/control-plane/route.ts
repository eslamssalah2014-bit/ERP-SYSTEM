import { NextResponse } from 'next/server';
import { CentralControlPlane } from '@/lib/saas/control-plane';
import {
  TenantAccessError,
  TenantBackupService,
  TenantMigrationService,
  TenantProvisioningService,
  TenantResolver,
} from '@/lib/saas/tenant-connection-manager';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

function requirePlatformAdmin(request: Request) {
  const { userId } = TenantResolver.extractRequestIdentity(request, { requireCompanyId: false });
  const user = CentralControlPlane.getUserById(userId);
  const allowedRoles = ['super_admin', 'platform_admin', 'support_admin', 'billing_admin'];
  if (!user || !allowedRoles.includes(user.platformRole)) {
    throw new TenantAccessError(
      'PLATFORM_ADMIN_REQUIRED',
      'غير مصرح: تتطلب هذه العملية صلاحيات مدير المنصة (Super Admin).',
      403
    );
  }
  return user;
}

export async function GET(request: Request) {
  try {
    await CentralControlPlane.ensureReady(true);
    const adminUser = requirePlatformAdmin(request);
    const state = CentralControlPlane.getState();
    const storageDiagnostics = CentralControlPlane.getStorageDiagnostics();

    const latestVersion =
      state.migrationRegistry[state.migrationRegistry.length - 1]?.versionNumber || '00011';

    // Build enriched company list WITHOUT exposing encryptedSecrets
    const companiesWithDetails = state.companies.map((c) => {
      const db = state.databaseRegistry.find((d) => d.companyId === c.id);
      const sub = state.subscriptions.find((s) => s.companyId === c.id);
      const plan = sub ? state.plans.find((p) => p.id === sub.planId) : state.plans[0];
      const members = state.memberships
        .filter((m) => m.companyId === c.id)
        .map((m) => {
          const u = state.users.find((usr) => usr.id === m.userId);
          return {
            ...m,
            userEmail: u?.email || '',
            userFullName: u?.fullName || '',
            userPlatformRole: u?.platformRole || 'standard_user',
          };
        });
      const migrations = state.tenantMigrationHistory.filter((h) => h.companyId === c.id);
      const backups = state.backups.filter((b) => b.companyId === c.id);
      const appliedSet = new Set(
        migrations
          .filter((m) => m.status === 'succeeded' && m.executionMode !== 'dry_run')
          .map((m) => m.migrationVersion)
      );
      const pendingMigrationsCount = state.migrationRegistry.filter(
        (m) => !appliedSet.has(m.versionNumber)
      ).length;
      const isBehindLatestMigration =
        (db?.schemaVersion || '00001') < latestVersion || pendingMigrationsCount > 0;

      return {
        ...c,
        database: db || null,
        subscription: sub || null,
        plan: plan || null,
        members,
        migrationsCount: migrations.length,
        pendingMigrationsCount,
        isBehindLatestMigration,
        backupsCount: backups.length,
        latestBackup: backups[0] || null,
      };
    });

    const metrics = {
      totalCompanies: state.companies.length,
      activeCompanies: state.companies.filter((c) => c.companyStatus === 'active').length,
      suspendedCompanies: state.companies.filter((c) => c.companyStatus === 'suspended').length,
      pendingSetupCompanies: state.companies.filter((c) => c.companyStatus === 'pending_setup').length,
      totalPlatformUsers: state.users.length,
      totalActiveMemberships: state.memberships.filter((m) => m.membershipStatus === 'active').length,
      healthyDatabases: state.databaseRegistry.filter((d) => d.databaseStatus === 'connected').length,
      pendingMigrationsTotal: companiesWithDetails.reduce((s, c) => s + c.pendingMigrationsCount, 0),
      failedMigrationsTotal: state.databaseRegistry.filter((d) => d.lastMigrationStatus === 'failed').length,
      totalVerifiedBackups: state.backups.filter((b) => b.verificationStatus === 'verified').length,
      latestSchemaVersion: latestVersion,
      currentAppVersion:
        state.applicationVersions.find((v) => v.releaseStatus === 'current')?.versionNumber || '2.5.0',
    };

    return NextResponse.json({
      success: true,
      storageDiagnostics,
      adminUser: {
        id: adminUser.id,
        email: adminUser.email,
        fullName: adminUser.fullName,
        platformRole: adminUser.platformRole,
      },
      metrics,
      companies: companiesWithDetails,
      plans: state.plans,
      roles: state.roles,
      users: state.users.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        platformRole: u.platformRole,
        accountStatus: u.accountStatus,
        defaultCompanyId: u.defaultCompanyId,
        createdAt: u.createdAt,
      })),
      applicationVersions: state.applicationVersions,
      migrationRegistry: state.migrationRegistry,
      tenantMigrationHistory: state.tenantMigrationHistory,
      backups: state.backups,
      provisioningJobs: state.provisioningJobs,
      subscriptionHistory: state.subscriptionHistory,
      auditLogs: state.auditLogs.slice(0, 100),
    });
  } catch (err: any) {
    if (err instanceof TenantAccessError) {
      return NextResponse.json(
        { success: false, code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load control plane' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await CentralControlPlane.ensureReady();
    const adminUser = requirePlatformAdmin(request);
    const body = await request.json();
    const { action, payload } = body;

    switch (action) {
      case 'provision_company': {
        const result = await TenantProvisioningService.provisionNewCompany({
          ...payload,
          actorUserId: adminUser.id,
          actorEmail: adminUser.email,
        });
        await CentralControlPlane.flushToCloud();
        return NextResponse.json({
          success: true,
          message: `تم تجهيز وتفعيل شركة (${result.company.companyName}) بنجاح عبر معالج الـ 9 خطوات.`,
          data: result,
        });
      }

      case 'update_company_status': {
        const { companyId, newStatus, reason } = payload;
        const updated = CentralControlPlane.updateCompanyStatus({
          companyId,
          newStatus,
          reason,
          actorUserId: adminUser.id,
          actorEmail: adminUser.email,
          actorRole: adminUser.platformRole,
        });
        await CentralControlPlane.flushToCloud();
        return NextResponse.json({
          success: true,
          message: `تم تحديث حالة الشركة (${updated.companyName}) إلى [${newStatus}].`,
          company: updated,
        });
      }

      case 'update_company_details': {
        const state = CentralControlPlane.getState();
        const company = state.companies.find((c) => c.id === payload.companyId);
        if (!company) {
          return NextResponse.json({ success: false, error: 'الشركة غير موجودة' }, { status: 404 });
        }
        if (payload.companyName) company.companyName = payload.companyName;
        if (payload.legalName !== undefined) company.legalName = payload.legalName;
        if (payload.taxNumber !== undefined) company.taxNumber = payload.taxNumber;
        if (payload.commercialRegister !== undefined) company.commercialRegister = payload.commercialRegister;
        if (payload.companyEmail !== undefined) company.companyEmail = payload.companyEmail;
        if (payload.companyPhone !== undefined) company.companyPhone = payload.companyPhone;
        if (payload.companyAddress !== undefined) company.companyAddress = payload.companyAddress;
        if (payload.subscriptionPlanId) {
          company.subscriptionPlanId = payload.subscriptionPlanId;
          const sub = state.subscriptions.find((s) => s.companyId === company.id);
          if (sub) sub.planId = payload.subscriptionPlanId;
        }
        if (payload.subscriptionEndDate) {
          company.subscriptionEndDate = payload.subscriptionEndDate;
          const sub = state.subscriptions.find((s) => s.companyId === company.id);
          if (sub) sub.currentPeriodEnd = payload.subscriptionEndDate;
        }
        company.updatedAt = new Date().toISOString();

        CentralControlPlane.saveState(state);
        CentralControlPlane.appendAuditLog({
          actorUserId: adminUser.id,
          actorEmail: adminUser.email,
          actorRole: adminUser.platformRole,
          targetCompanyId: company.id,
          actionType: 'COMPANY_DETAILS_UPDATED',
          actionCategory: 'company_lifecycle',
          severity: 'info',
          description: `تم تحديث البيانات الأساسية وإعدادات الاشتراك لشركة (${company.companyName}).`,
        });
        await CentralControlPlane.flushToCloud();

        return NextResponse.json({ success: true, company });
      }

      case 'upsert_membership': {
        const res = CentralControlPlane.upsertCompanyMembership({
          email: payload.email,
          fullName: payload.fullName,
          password: payload.password,
          platformRole: payload.platformRole,
          companyId: payload.companyId,
          roleCode: payload.roleCode || 'company_admin',
          membershipStatus: payload.membershipStatus || 'active',
          actorEmail: adminUser.email,
          actorRole: adminUser.platformRole,
        });
        await CentralControlPlane.flushToCloud();
        return NextResponse.json({
          success: true,
          message: 'تم حفظ عضوية وصلاحيات المستخدم في الشركة بنجاح.',
          data: res,
        });
      }

      case 'run_migration': {
        const { companyId, targetVersion, executionMode = 'production' } = payload;
        if (companyId === 'ALL_ACTIVE') {
          const state = CentralControlPlane.getState();
          const activeCompanies = state.companies.filter((c) => c.companyStatus === 'active');
          const results = [];
          for (const comp of activeCompanies) {
            const r = await TenantMigrationService.runTenantMigrations({
              companyId: comp.id,
              targetVersion,
              executionMode,
              actorUserId: adminUser.id,
              actorEmail: adminUser.email,
            });
            results.push(r);
          }
          await CentralControlPlane.flushToCloud();
          return NextResponse.json({
            success: true,
            message: `تم تنفيذ ترقيات المخطط (${executionMode}) بنجاح على ${results.length} شركة.`,
            results,
          });
        } else {
          const result = await TenantMigrationService.runTenantMigrations({
            companyId,
            targetVersion,
            executionMode,
            actorUserId: adminUser.id,
            actorEmail: adminUser.email,
          });
          await CentralControlPlane.flushToCloud();
          return NextResponse.json({
            success: true,
            message: `تم تنفيذ الترقية (${executionMode}) بنجاح. الإصدار الحالي: ${result.currentSchemaVersion}`,
            result,
          });
        }
      }

      case 'run_all_pending_migrations': {
        const summary = await TenantMigrationService.runAllPendingMigrations({
          actorUserId: adminUser.id,
          actorEmail: adminUser.email,
        });
        await CentralControlPlane.flushToCloud();
        return NextResponse.json({
          success: true,
          message: `تم فحص الترقيات: ترقية ${summary.migrated.length} شركة، وفشل ${summary.failed.length} شركة.`,
          summary,
        });
      }

      case 'create_backup': {
        const record = await TenantBackupService.createBackupSnapshot({
          companyId: payload.companyId,
          backupType: payload.backupType || 'manual',
          actorUserId: adminUser.id,
          actorEmail: adminUser.email,
        });
        await CentralControlPlane.flushToCloud();
        return NextResponse.json({
          success: true,
          message: 'تم أخذ لقطة النسخ الاحتياطي والتحقق من مجاميع الرقابة بنجاح.',
          backup: record,
        });
      }

      case 'register_release': {
        const state = CentralControlPlane.getState();
        const now = new Date().toISOString();
        state.applicationVersions.forEach((v) => {
          if (v.releaseStatus === 'current') v.releaseStatus = 'supported';
        });
        const newRelease = {
          id: crypto.randomUUID(),
          versionNumber: payload.versionNumber,
          releaseTitle: payload.releaseTitle,
          releaseNotes: payload.releaseNotes || '',
          requiredSchemaVersion: payload.requiredSchemaVersion || '00009',
          minCompatibleSchemaVersion: payload.minCompatibleSchemaVersion || '00009',
          releaseStatus: 'current' as const,
          releasedAt: now,
          releasedBy: adminUser.fullName,
        };
        state.applicationVersions.push(newRelease);
        CentralControlPlane.saveState(state);
        CentralControlPlane.appendAuditLog({
          actorUserId: adminUser.id,
          actorEmail: adminUser.email,
          actorRole: adminUser.platformRole,
          actionType: 'APPLICATION_VERSION_RELEASED',
          actionCategory: 'migration',
          severity: 'info',
          description: `تم إصدار نسخة التطبيق المركزية الجديدة (${newRelease.versionNumber} - ${newRelease.releaseTitle}).`,
        });
        await CentralControlPlane.flushToCloud();
        return NextResponse.json({ success: true, release: newRelease });
      }

      default:
        return NextResponse.json(
          { success: false, error: `Unknown control plane action: ${action}` },
          { status: 400 }
        );
    }
  } catch (err: any) {
    if (err instanceof TenantAccessError) {
      return NextResponse.json(
        { success: false, code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { success: false, error: err?.message || 'Control plane operation failed' },
      { status: 500 }
    );
  }
}

