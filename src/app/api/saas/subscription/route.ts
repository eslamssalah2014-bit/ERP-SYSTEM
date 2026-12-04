import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { CentralControlPlane } from '@/lib/saas/control-plane';
import {
  DEFAULT_TRIAL_DAYS,
  OFFICIAL_SUBSCRIPTION_PLANS,
  PLAN_MARKETING_MAP,
  findOfficialPlan,
} from '@/lib/saas/plans-catalog';
import {
  TenantAccessError,
  TenantConnectionManager,
  TenantResolver,
} from '@/lib/saas/tenant-connection-manager';

export const dynamic = 'force-dynamic';

function computeRemainingDays(endIso?: string | null): number {
  if (!endIso) return 0;
  const diff = Date.parse(endIso) - Date.now();
  if (Number.isNaN(diff) || diff <= 0) return 0;
  return Math.ceil(diff / (24 * 60 * 60 * 1000));
}

export async function GET(request: Request) {
  try {
    await CentralControlPlane.ensureReady(true);
    const { userId, activeCompanyId } = TenantResolver.extractRequestIdentity(request);
    const user = CentralControlPlane.getUserById(userId);
    if (!user) {
      return NextResponse.json({ success: false, error: 'غير مصرح.' }, { status: 401 });
    }

    const state = CentralControlPlane.getState();
    const company = state.companies.find(
      (c) => c.id === activeCompanyId || c.companySlug === activeCompanyId
    );
    if (!company) {
      return NextResponse.json({ success: false, error: 'الشركة غير موجودة.' }, { status: 404 });
    }

    const membership = state.memberships.find(
      (m) => m.userId === user.id && m.companyId === company.id && m.membershipStatus === 'active'
    );
    if (!membership) {
      return NextResponse.json({ success: false, error: 'ليس لديك صلاحية على هذه الشركة.' }, { status: 403 });
    }

    const subscription = state.subscriptions.find((s) => s.companyId === company.id);
    const currentPlan =
      state.plans.find((p) => p.id === (subscription?.planId || company.subscriptionPlanId)) ||
      OFFICIAL_SUBSCRIPTION_PLANS[0];

    // Measure live usage safely from the tenant's isolated DB
    let activeUsersCount = state.memberships.filter(
      (m) => m.companyId === company.id && m.membershipStatus === 'active'
    ).length;
    let branchesCount = 1;
    let warehousesCount = 1;
    let monthlyInvoicesCount = subscription?.usageMetrics?.monthlyInvoices || 0;

    try {
      const client = TenantConnectionManager.getClientForCompany(company.id);
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const [uRes, bRes, wRes, sRes] = await Promise.all([
        client.from('users').select('*', { count: 'exact', head: true }),
        client.from('branches').select('*', { count: 'exact', head: true }),
        client.from('warehouses').select('*', { count: 'exact', head: true }),
        client
          .from('sales_invoices')
          .select('*', { count: 'exact', head: true })
          .gte('created_at', monthStart.toISOString()),
      ]);
      if (typeof uRes.count === 'number' && uRes.count > 0) activeUsersCount = uRes.count;
      if (typeof bRes.count === 'number' && bRes.count > 0) branchesCount = bRes.count;
      if (typeof wRes.count === 'number' && wRes.count > 0) warehousesCount = wRes.count;
      if (typeof sRes.count === 'number') monthlyInvoicesCount = sRes.count;
    } catch {
      // Fallback to control plane estimates if tenant DB is momentarily unreachable
    }

    const daysRemaining = computeRemainingDays(
      subscription?.currentPeriodEnd || company.subscriptionEndDate
    );
    const hasUsedTrial = Boolean(
      company.metadata?.hasUsedTrial ||
        subscription?.status === 'trial' ||
        state.subscriptionHistory.some(
          (h) => h.companyId === company.id && h.newStatus === 'trial'
        )
    );

    const history = state.subscriptionHistory
      .filter((h) => h.companyId === company.id)
      .slice(0, 15);

    const catalog = OFFICIAL_SUBSCRIPTION_PLANS.map((plan) => ({
      ...plan,
      marketing: PLAN_MARKETING_MAP[plan.planCode as 'free' | 'professional' | 'enterprise'],
    }));

    const canManageSubscription =
      membership.roleCode === 'company_admin' ||
      ['super_admin', 'platform_admin', 'billing_admin'].includes(user.platformRole);

    return NextResponse.json({
      success: true,
      canManageSubscription,
      company: {
        id: company.id,
        companyName: company.companyName,
        companyCode: company.companyCode,
        companySlug: company.companySlug,
      },
      currentPlan: {
        ...currentPlan,
        marketing:
          PLAN_MARKETING_MAP[
            (currentPlan.planCode as 'free' | 'professional' | 'enterprise') || 'free'
          ] || PLAN_MARKETING_MAP.enterprise,
      },
      subscription: subscription
        ? {
            ...subscription,
            daysRemaining,
            isTrial: subscription.status === 'trial',
            isExpired:
              subscription.currentPeriodEnd
                ? Date.parse(subscription.currentPeriodEnd) < Date.now()
                : false,
            trialTotalDays: Number(company.metadata?.trialDays || DEFAULT_TRIAL_DAYS),
          }
        : null,
      hasUsedTrial,
      usage: {
        activeUsers: activeUsersCount,
        branches: branchesCount,
        warehouses: warehousesCount,
        monthlyInvoices: monthlyInvoicesCount,
      },
      plans: catalog,
      history,
    });
  } catch (err: any) {
    if (err instanceof TenantAccessError) {
      return NextResponse.json(
        { success: false, code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { success: false, error: err?.message || 'تعذر تحميل بيانات الاشتراك.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await CentralControlPlane.ensureReady(true);
    const { userId, activeCompanyId } = TenantResolver.extractRequestIdentity(request);
    const user = CentralControlPlane.getUserById(userId);
    if (!user) {
      return NextResponse.json({ success: false, error: 'غير مصرح.' }, { status: 401 });
    }

    const state = CentralControlPlane.getState();
    const company = state.companies.find(
      (c) => c.id === activeCompanyId || c.companySlug === activeCompanyId
    );
    if (!company) {
      return NextResponse.json({ success: false, error: 'الشركة غير موجودة.' }, { status: 404 });
    }

    const membership = state.memberships.find(
      (m) => m.userId === user.id && m.companyId === company.id && m.membershipStatus === 'active'
    );
    const isAdmin =
      membership?.roleCode === 'company_admin' ||
      ['super_admin', 'platform_admin', 'billing_admin'].includes(user.platformRole);

    if (!membership || !isAdmin) {
      return NextResponse.json(
        { success: false, error: 'إدارة الاشتراك والترقية متاحة لمدير الشركة فقط.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const action: 'start_trial' | 'subscribe' = body.action === 'start_trial' ? 'start_trial' : 'subscribe';
    const billingCycle: 'monthly' | 'annual' = body.billingCycle === 'annual' ? 'annual' : 'monthly';
    const targetPlan = findOfficialPlan(body.planCode || body.planId);

    const now = new Date().toISOString();
    let subscription = state.subscriptions.find((s) => s.companyId === company.id);
    const previousStatus = subscription?.status || 'active';

    const isFree = targetPlan.planCode === 'free';
    const newStatus: 'trial' | 'active' =
      action === 'start_trial' && !isFree ? 'trial' : 'active';

    if (action === 'start_trial' && !isFree) {
      const alreadyUsedTrial = Boolean(
        company.metadata?.hasUsedTrial && subscription?.planId === targetPlan.id && subscription?.status === 'trial'
      );
      if (alreadyUsedTrial) {
        return NextResponse.json(
          { success: false, error: 'أنت تستخدم بالفعل الفترة التجريبية المجانية لهذه الباقة.' },
          { status: 400 }
        );
      }
    }

    const periodEnd =
      newStatus === 'trial'
        ? new Date(Date.now() + DEFAULT_TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString()
        : isFree
        ? new Date(Date.now() + 10 * 365 * 24 * 60 * 60 * 1000).toISOString()
        : billingCycle === 'annual'
        ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    if (!subscription) {
      subscription = {
        id: crypto.randomUUID(),
        companyId: company.id,
        planId: targetPlan.id,
        status: newStatus,
        billingCycle: isFree ? 'monthly' : billingCycle,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        autoRenew: !isFree,
        usageMetrics: { activeUsers: 1, monthlyInvoices: 0, storageUsedMb: 1 },
        createdAt: now,
        updatedAt: now,
      };
      state.subscriptions.push(subscription);
    } else {
      subscription.planId = targetPlan.id;
      subscription.status = newStatus;
      subscription.billingCycle = isFree ? 'monthly' : billingCycle;
      subscription.currentPeriodStart = now;
      subscription.currentPeriodEnd = periodEnd;
      subscription.autoRenew = !isFree;
      subscription.updatedAt = now;
    }

    company.subscriptionPlanId = targetPlan.id;
    company.subscriptionStartDate = now;
    company.subscriptionEndDate = periodEnd;
    company.updatedAt = now;
    company.metadata = {
      ...(company.metadata || {}),
      hasUsedTrial: Boolean(company.metadata?.hasUsedTrial || newStatus === 'trial'),
      trialStartedAt: newStatus === 'trial' ? now : company.metadata?.trialStartedAt,
      trialDays: newStatus === 'trial' ? DEFAULT_TRIAL_DAYS : company.metadata?.trialDays,
    };

    const note =
      newStatus === 'trial'
        ? `تم تفعيل الفترة التجريبية المجانية لمدة ${DEFAULT_TRIAL_DAYS} يوماً على (${targetPlan.planNameAr}).`
        : isFree
        ? `تم التحويل إلى (${targetPlan.planNameAr}).`
        : `تم الاشتراك وتفعيل (${targetPlan.planNameAr}) - دورة الفوترة: ${billingCycle === 'annual' ? 'سنوية' : 'شهرية'}.`;

    state.subscriptionHistory.unshift({
      id: crypto.randomUUID(),
      companyId: company.id,
      subscriptionId: subscription.id,
      eventType: newStatus === 'trial' ? 'upgraded' : 'renewed',
      previousStatus,
      newStatus,
      notes: note,
      performedBy: user.id,
      createdAt: now,
    });

    state.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.platformRole,
      targetCompanyId: company.id,
      actionType: newStatus === 'trial' ? 'SUBSCRIPTION_TRIAL_STARTED' : 'SUBSCRIPTION_PLAN_CHANGED',
      actionCategory: 'subscription',
      severity: 'info',
      description: `${note} — بواسطة (${user.fullName}).`,
      metadata: {
        planCode: targetPlan.planCode,
        billingCycle,
        newStatus,
        periodEnd,
      },
      createdAt: now,
    });

    CentralControlPlane.saveState(state);
    await CentralControlPlane.flushToCloud();

    return NextResponse.json({
      success: true,
      message: note,
      subscription: {
        ...subscription,
        daysRemaining: computeRemainingDays(periodEnd),
      },
      plan: targetPlan,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'فشل تحديث الاشتراك.' },
      { status: 500 }
    );
  }
}
