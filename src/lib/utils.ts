import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { Currency, Language } from "@/types/erp";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generateId(prefix?: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return prefix ? `${prefix}-${crypto.randomUUID()}` : crypto.randomUUID();
  }
  const raw = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
  return prefix ? `${prefix}-${raw}` : raw;
}

const ARABIC_INDIC_MAP: Record<string, string> = {
  "0": "٠",
  "1": "١",
  "2": "٢",
  "3": "٣",
  "4": "٤",
  "5": "٥",
  "6": "٦",
  "7": "٧",
  "8": "٨",
  "9": "٩",
};

/**
 * Converts Western digits (0-9) to Arabic-Indic digits (٠-٩).
 * STRICTLY used for printed documents/invoices when the user enables the print setting — NEVER in UI screens.
 */
export function toArabicIndicDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => ARABIC_INDIC_MAP[d] ?? d);
}

const CURRENCY_LABELS: Record<Currency, { ar: string; en: string }> = {
  EGP: { ar: "ج.م", en: "EGP" },
  SAR: { ar: "ر.س", en: "SAR" },
  AED: { ar: "د.إ", en: "AED" },
  USD: { ar: "$", en: "USD" },
};

/**
 * Formats a numeric quantity/count using Western digits (0-9) with grouping.
 */
export function formatNumber(
  value: number,
  decimals = 0
): string {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

/**
 * Formats a currency amount using Western digits (0-9) everywhere in UI screens.
 */
export function formatCurrency(
  amount: number,
  currency: Currency = "EGP",
  lang: Language = "ar"
): string {
  const safe = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const formattedNumber = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);

  const symbol = CURRENCY_LABELS[currency]?.[lang] || currency;
  return lang === "ar" ? `${formattedNumber} ${symbol}` : `${symbol} ${formattedNumber}`;
}

/**
 * Formats a date using Western digits (0-9) everywhere in UI screens (YYYY-MM-DD or localized short month with Western numerals).
 */
export function formatDate(dateString: string, lang: Language = "ar"): string {
  if (!dateString) return "—";
  try {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return dateString;
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    if (lang === "en") {
      return `${year}-${month}-${day}`;
    }
    return `${year}/${month}/${day}`;
  } catch {
    return dateString;
  }
}

/**
 * Print-only formatters: optionally convert digits to Arabic-Indic (٠-٩) when enabled by the user.
 */
export function formatCurrencyForPrint(
  amount: number,
  currency: Currency = "EGP",
  lang: Language = "ar",
  useArabicIndic = false
): string {
  const base = formatCurrency(amount, currency, lang);
  return useArabicIndic && lang === "ar" ? toArabicIndicDigits(base) : base;
}

export function formatNumberForPrint(
  value: number,
  decimals = 0,
  useArabicIndic = false,
  lang: Language = "ar"
): string {
  const base = formatNumber(value, decimals);
  return useArabicIndic && lang === "ar" ? toArabicIndicDigits(base) : base;
}

export function formatDateForPrint(
  dateString: string,
  lang: Language = "ar",
  useArabicIndic = false
): string {
  const base = formatDate(dateString, lang);
  return useArabicIndic && lang === "ar" ? toArabicIndicDigits(base) : base;
}
