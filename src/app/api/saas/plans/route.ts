import { NextResponse } from 'next/server';
import {
  DEFAULT_TRIAL_DAYS,
  OFFICIAL_SUBSCRIPTION_PLANS,
  PLAN_MARKETING_MAP,
} from '@/lib/saas/plans-catalog';

export const dynamic = 'force-dynamic';

export async function GET() {
  const plans = OFFICIAL_SUBSCRIPTION_PLANS.map((plan) => {
    const marketing =
      PLAN_MARKETING_MAP[plan.planCode as 'free' | 'professional' | 'enterprise'];
    return {
      ...plan,
      marketing,
    };
  });

  return NextResponse.json({
    success: true,
    trialDays: DEFAULT_TRIAL_DAYS,
    googleAuthEnabled: Boolean(
      (process.env.GOOGLE_CLIENT_ID || '').trim() &&
        (process.env.GOOGLE_CLIENT_SECRET || '').trim()
    ),
    plans,
  });
}
