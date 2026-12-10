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
 * STRICTLY used for printed documents/invoices when enabled — NEVER on UI screens.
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

export function getCurrencyLabel(currency: Currency = "EGP", lang: Language = "ar"): string {
  return CURRENCY_LABELS[currency]?.[lang] || currency;
}

export function formatNumber(value: number, decimals = 0): string {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

/**
 * Formats an amount WITHOUT currency suffix (for table cells where currency is in the column header).
 */
export function formatAmountPlain(amount: number, showPlus = false): string {
  const safe = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const sign = safe < 0 ? "-" : showPlus && safe > 0 ? "+" : "";
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${sign}${formatted}`;
}

/**
 * Formats a currency amount using Western digits (0-9) with explicit leading minus sign for negatives.
 */
export function formatCurrency(
  amount: number,
  currency: Currency = "EGP",
  lang: Language = "ar"
): string {
  const formattedNumber = formatAmountPlain(amount);
  const symbol = getCurrencyLabel(currency, lang);
  return lang === "ar" ? `${formattedNumber} ${symbol}` : `${symbol} ${formattedNumber}`;
}

/**
 * Formats a customer receivable balance cleanly:
 * - Negative balance (customer paid in advance / credit) -> "500.00 ج.م له" with neutral tone
 * - Zero balance -> "0.00 ج.م" in neutral muted grey (never red)
 * - Positive balance -> "500.00 ج.م" in primary navy
 */
export function formatCustomerBalance(
  balance: number,
  currency: Currency = "EGP",
  lang: Language = "ar"
): { label: string; isCredit: boolean; isZero: boolean; colorClass: string } {
  const num = Number(balance) || 0;
  if (Math.abs(num) <= 0.005) {
    return {
      label: formatCurrency(0, currency, lang),
      isCredit: false,
      isZero: true,
      colorClass: "text-[var(--text-muted)]",
    };
  }
  if (num < 0) {
    const absText = formatCurrency(Math.abs(num), currency, lang);
    return {
      label: lang === "ar" ? `${absText} له` : `${absText} Cr`,
      isCredit: true,
      isZero: false,
      colorClass: "text-[var(--text-secondary)]",
    };
  }
  return {
    label: formatCurrency(num, currency, lang),
    isCredit: false,
    isZero: false,
    colorClass: "text-[var(--text-primary)]",
  };
}

/**
 * Formats dates consistently as dd/mm/yyyy using Western digits (0-9).
 */
export function formatDate(dateString: string, _lang: Language = "ar"): string {
  if (!dateString) return "—";
  try {
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateString.trim());
    if (isoMatch) {
      return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
    }
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return dateString;
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${day}/${month}/${year}`;
  } catch {
    return dateString;
  }
}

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
