// =============================================================================
// MOKHALASA ERP - OFFICIAL SUBSCRIPTION PLANS CATALOG
// 3 Tiers: Free Plan + Business Pro + Enterprise
// Every paid plan supports a full 14-day free trial (no credit card required).
// Safe to import in both client components and server API routes.
// =============================================================================

import type { SubscriptionPlan } from './types';

export const FREE_PLAN_ID = '10000000-0000-0000-0000-000000000004';
export const PROFESSIONAL_PLAN_ID = '10000000-0000-0000-0000-000000000002';
export const ENTERPRISE_PLAN_ID = '10000000-0000-0000-0000-000000000001';
export const LEGACY_STARTER_PLAN_ID = '10000000-0000-0000-0000-000000000003';

export const DEFAULT_TRIAL_DAYS = 14;

export interface PlanMarketingInfo {
  id: string;
  planCode: 'free' | 'professional' | 'enterprise';
  badgeAr?: string;
  badgeEn?: string;
  taglineAr: string;
  taglineEn: string;
  highlighted?: boolean;
  trialDays: number;
  ctaAr: string;
  ctaEn: string;
  featuresAr: string[];
  featuresEn: string[];
}

export const OFFICIAL_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: FREE_PLAN_ID,
    planCode: 'free',
    planNameAr: 'الباقة المجانية (Free)',
    planNameEn: 'Free Plan',
    billingCycle: 'monthly',
    priceMonthly: 0,
    priceAnnual: 0,
    currency: 'EGP',
    maxUsers: 2,
    maxBranches: 1,
    maxWarehouses: 1,
    maxMonthlyInvoices: 150,
    storageLimitMb: 512,
    enabledModules: ['accounting', 'inventory', 'sales', 'purchases', 'treasury', 'reports'],
    isActive: true,
  },
  {
    id: PROFESSIONAL_PLAN_ID,
    planCode: 'professional',
    planNameAr: 'باقة الأعمال الاحترافية (Pro)',
    planNameEn: 'Business Pro Plan',
    billingCycle: 'monthly',
    priceMonthly: 1490,
    priceAnnual: 14900,
    currency: 'EGP',
    maxUsers: 15,
    maxBranches: 5,
    maxWarehouses: 10,
    maxMonthlyInvoices: 15000,
    storageLimitMb: 10240,
    enabledModules: [
      'accounting',
      'inventory',
      'sales',
      'purchases',
      'treasury',
      'checks',
      'cost_centers',
      'reports',
      'pos',
    ],
    isActive: true,
  },
  {
    id: ENTERPRISE_PLAN_ID,
    planCode: 'enterprise',
    planNameAr: 'باقة المؤسسات المتكاملة (Enterprise)',
    planNameEn: 'Enterprise Plan',
    billingCycle: 'annual',
    priceMonthly: 3490,
    priceAnnual: 34900,
    currency: 'EGP',
    maxUsers: 100,
    maxBranches: 25,
    maxWarehouses: 50,
    maxMonthlyInvoices: 100000,
    storageLimitMb: 51200,
    enabledModules: [
      'accounting',
      'inventory',
      'sales',
      'purchases',
      'treasury',
      'checks',
      'fixed_assets',
      'cost_centers',
      'reports',
      'pos',
    ],
    isActive: true,
  },
];

export const PLAN_MARKETING_MAP: Record<'free' | 'professional' | 'enterprise', PlanMarketingInfo> = {
  free: {
    id: FREE_PLAN_ID,
    planCode: 'free',
    badgeAr: 'مجانية للأبد',
    badgeEn: 'Free Forever',
    taglineAr: 'مثالية لرواد الأعمال والمشاريع الناشئة للبدء الفوري وتنظيم الحسابات.',
    taglineEn: 'Ideal for solo founders and small businesses getting started fast.',
    highlighted: false,
    trialDays: 14,
    ctaAr: 'ابدأ مجاناً الآن',
    ctaEn: 'Start Free Now',
    featuresAr: [
      'مساحة قاعدة بيانات سحابية معزولة لشركتك',
      'حتى 2 مستخدمين وفرع واحد ومستودع واحد',
      'حتى 150 فاتورة مبيعات ومشتريات شهرياً',
      'شجرة حسابات قياسية وقيود يومية آلية',
      'إدارة العملاء والموردين والخزينة النقدية',
      'تقارير مالية أساسية وطباعة احترافية',
    ],
    featuresEn: [
      'Isolated cloud database schema for your company',
      'Up to 2 users, 1 branch, and 1 warehouse',
      'Up to 150 monthly sales & purchase invoices',
      'Standard chart of accounts & automated journals',
      'Customers, suppliers & cash treasury management',
      'Core financial reports & professional printing',
    ],
  },
  professional: {
    id: PROFESSIONAL_PLAN_ID,
    planCode: 'professional',
    badgeAr: 'الأكثر اختياراً',
    badgeEn: 'Most Popular',
    taglineAr: 'القوة الكاملة للشركات النامية متعددة الفروع والمستودعات ونقاط البيع.',
    taglineEn: 'Full power for growing multi-branch businesses with POS and banking.',
    highlighted: true,
    trialDays: 14,
    ctaAr: 'جرّب مجاناً لمدة 14 يوم',
    ctaEn: 'Start 14-Day Free Trial',
    featuresAr: [
      'تجربة مجانية كاملة 14 يوم بدون بطاقة ائتمان',
      'حتى 15 مستخدماً و5 فروع و10 مستودعات',
      'حتى 15,000 فاتورة شهرياً مع شاشة كاشير POS',
      'إدارة الشيكات والبنوك وأوراق القبض والدفع',
      'مراكز التكلفة وكارت الصنف (Kardex) المتقدم',
      'صلاحيات دقيقة مخصصة لكل موظف + سجل تدقيق',
    ],
    featuresEn: [
      'Full 14-day free trial — no credit card required',
      'Up to 15 users, 5 branches, and 10 warehouses',
      'Up to 15,000 invoices/month + Fast POS Terminal',
      'Checks, banks, receivables & payables lifecycle',
      'Cost centers & advanced inventory Kardex tracking',
      'Granular per-user permissions + Audit Trail',
    ],
  },
  enterprise: {
    id: ENTERPRISE_PLAN_ID,
    planCode: 'enterprise',
    badgeAr: 'للمجموعات والشركات الكبرى',
    badgeEn: 'Enterprise Scale',
    taglineAr: 'بنية سحابية فائقة السعة للمؤسسات الكبرى مع الأصول الثابتة والدعم المخصص.',
    taglineEn: 'Maximum capacity for large organizations with fixed assets & priority SLA.',
    highlighted: false,
    trialDays: 14,
    ctaAr: 'جرّب مجاناً لمدة 14 يوم',
    ctaEn: 'Start 14-Day Free Trial',
    featuresAr: [
      'تجربة مجانية كاملة 14 يوم بدون بطاقة ائتمان',
      'حتى 100 مستخدم و25 فرعاً و50 مستودعاً',
      'حتى 100,000 فاتورة شهرياً وتخزين 50 جيجابايت',
      'منظومة الأصول الثابتة ومحرك الإهلاك الآلي',
      'كافة التقارير الختامية والميزانية وقائمة الدخل',
      'نسخ احتياطي تلقائي ودعم فني ذو أولوية قصوى',
    ],
    featuresEn: [
      'Full 14-day free trial — no credit card required',
      'Up to 100 users, 25 branches, and 50 warehouses',
      'Up to 100,000 invoices/month & 50 GB storage',
      'Fixed Assets & Automated Depreciation Engine',
      'Complete Income Statement, Balance Sheet & Analytics',
      'Automated verified backups & priority support SLA',
    ],
  },
};

export function findOfficialPlan(planCodeOrId?: string | null): SubscriptionPlan {
  const normalized = (planCodeOrId || '').trim().toLowerCase();
  const match = OFFICIAL_SUBSCRIPTION_PLANS.find(
    (p) => p.planCode.toLowerCase() === normalized || p.id.toLowerCase() === normalized
  );
  return match || OFFICIAL_SUBSCRIPTION_PLANS[0];
}
