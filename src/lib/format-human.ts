import { Language } from "@/types/erp";
import { formatDate, formatNumber } from "@/lib/utils";

/**
 * Compact human-friendly number formatting for KPIs and chart axes:
 * e.g. 1,485,200 -> "1.49 مليون" (ar) / "1.49M" (en)
 *      26,200    -> "26.2 ألف"   (ar) / "26.2K" (en)
 * Always uses Western digits (0-9). Exact value should be shown in tooltips.
 */
export function formatCompactNumberParts(
  value: number,
  locale: Language = "ar"
): { numberText: string; suffix: string } {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? "-" : "";

  if (abs >= 1_000_000_000) {
    const n = (abs / 1_000_000_000).toFixed(abs >= 10_000_000_000 ? 1 : 2).replace(/\.0+$/, "");
    return { numberText: `${sign}${n}`, suffix: locale === "ar" ? "مليار" : "B" };
  }
  if (abs >= 1_000_000) {
    const n = (abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2).replace(/\.0+$/, "");
    return { numberText: `${sign}${n}`, suffix: locale === "ar" ? "مليون" : "M" };
  }
  if (abs >= 1_000) {
    const n = (abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1).replace(/\.0$/, "");
    return { numberText: `${sign}${n}`, suffix: locale === "ar" ? "ألف" : "K" };
  }
  return { numberText: `${sign}${formatNumber(abs, abs % 1 === 0 ? 0 : 2)}`, suffix: "" };
}

export function formatCompactNumber(value: number, locale: Language = "ar"): string {
  const { numberText, suffix } = formatCompactNumberParts(value, locale);
  if (!suffix) return `\u2066${numberText}\u2069`;
  if (locale === "ar") {
    // Isolate LTR number inside RTL bidi frame so "3.6 ألف" never flips to "ألف 3.6"
    return `\u2067\u2066${numberText}\u2069 ${suffix}\u2069`;
  }
  return `${numberText}${suffix}`;
}

/**
 * Relative human date formatting for lists and activity timelines:
 * "اليوم", "أمس", "منذ 3 أيام", "منذ أسبوعين", etc.
 */
export function formatRelativeDate(isoDate: string | undefined | null, locale: Language = "ar"): string {
  if (!isoDate) return "—";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  const diffDays = Math.round((todayStart - targetStart) / 86_400_000);

  if (locale === "ar") {
    if (diffDays === 0) return "اليوم";
    if (diffDays === 1) return "أمس";
    if (diffDays === 2) return "منذ يومين";
    if (diffDays > 2 && diffDays <= 10) return `منذ ${diffDays} أيام`;
    if (diffDays > 10 && diffDays < 30) {
      const weeks = Math.floor(diffDays / 7);
      if (weeks === 1) return "منذ أسبوع";
      if (weeks === 2) return "منذ أسبوعين";
      return `منذ ${weeks} أسابيع`;
    }
    if (diffDays >= 30 && diffDays < 365) {
      const months = Math.floor(diffDays / 30);
      if (months === 1) return "منذ شهر";
      if (months === 2) return "منذ شهرين";
      if (months <= 10) return `منذ ${months} أشهر`;
      return `منذ ${months} شهراً`;
    }
    if (diffDays < 0) {
      const ahead = Math.abs(diffDays);
      if (ahead === 1) return "غداً";
      if (ahead === 2) return "بعد يومين";
      if (ahead <= 10) return `خلال ${ahead} أيام`;
      return formatDate(isoDate, locale);
    }
    return formatDate(isoDate, locale);
  }

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1 && diffDays < 14) return `${diffDays}d ago`;
  if (diffDays >= 14 && diffDays < 60) return `${Math.floor(diffDays / 7)}w ago`;
  if (diffDays >= 60 && diffDays < 365) return `${Math.floor(diffDays / 30)}mo ago`;
  if (diffDays < 0) return `In ${Math.abs(diffDays)}d`;
  return formatDate(isoDate, locale);
}

/**
 * Grouping bucket label for date-grouped lists ("اليوم" / "أمس" / "هذا الأسبوع" / "أقدم").
 */
export function getDateGroupBucket(isoDate: string | undefined | null): "today" | "yesterday" | "week" | "older" {
  if (!isoDate) return "older";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "older";

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  const diffDays = Math.round((todayStart - targetStart) / 86_400_000);

  if (diffDays <= 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays <= 7) return "week";
  return "older";
}

export function getDateGroupTitle(bucket: "today" | "yesterday" | "week" | "older", locale: Language = "ar"): string {
  const map = {
    today: locale === "ar" ? "اليوم" : "Today",
    yesterday: locale === "ar" ? "أمس" : "Yesterday",
    week: locale === "ar" ? "هذا الأسبوع" : "This Week",
    older: locale === "ar" ? "أقدم" : "Older",
  };
  return map[bucket];
}

export function daysBetween(fromIso: string, toIso?: string): number {
  const start = new Date(fromIso);
  const end = toIso ? new Date(toIso) : new Date();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  return Math.floor((end.getTime() - start.getTime()) / 86_400_000);
}

export type DashboardPeriod = "today" | "7d" | "30d" | "quarter" | "year";

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Returns current period [from, to] and matching previous period [prevFrom, prevTo]
 * for rule-based delta calculations on the Dashboard and reports.
 */
export function getDashboardPeriodBounds(period: DashboardPeriod): {
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  days: number;
} {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = toIsoDate(today);

  if (period === "today") {
    const yesterday = new Date(today.getTime() - 86_400_000);
    return { from: to, to, prevFrom: toIsoDate(yesterday), prevTo: toIsoDate(yesterday), days: 1 };
  }
  if (period === "7d") {
    const start = new Date(today.getTime() - 6 * 86_400_000);
    const prevEnd = new Date(start.getTime() - 86_400_000);
    const prevStart = new Date(prevEnd.getTime() - 6 * 86_400_000);
    return { from: toIsoDate(start), to, prevFrom: toIsoDate(prevStart), prevTo: toIsoDate(prevEnd), days: 7 };
  }
  if (period === "30d") {
    const start = new Date(today.getTime() - 29 * 86_400_000);
    const prevEnd = new Date(start.getTime() - 86_400_000);
    const prevStart = new Date(prevEnd.getTime() - 29 * 86_400_000);
    return { from: toIsoDate(start), to, prevFrom: toIsoDate(prevStart), prevTo: toIsoDate(prevEnd), days: 30 };
  }
  if (period === "quarter") {
    const qStartMonth = Math.floor(today.getMonth() / 3) * 3;
    const start = new Date(today.getFullYear(), qStartMonth, 1);
    const prevStart = new Date(today.getFullYear(), qStartMonth - 3, 1);
    const prevEnd = new Date(start.getTime() - 86_400_000);
    return { from: toIsoDate(start), to, prevFrom: toIsoDate(prevStart), prevTo: toIsoDate(prevEnd), days: 90 };
  }
  // year
  const start = new Date(today.getFullYear(), 0, 1);
  const prevStart = new Date(today.getFullYear() - 1, 0, 1);
  const prevEnd = new Date(today.getFullYear() - 1, 11, 31);
  return { from: toIsoDate(start), to, prevFrom: toIsoDate(prevStart), prevTo: toIsoDate(prevEnd), days: 365 };
}

export function getTimeOfDayGreeting(locale: Language = "ar"): string {
  const hour = new Date().getHours();
  if (locale === "ar") {
    if (hour < 12) return "صباح الخير";
    if (hour < 18) return "مساء الخير";
    return "مساء الخير";
  }
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
