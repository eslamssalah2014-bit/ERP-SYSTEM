/**
 * Central marketing site configuration.
 * Keep placeholder contact values & feature flags in one place so real
 * contact details and testimonials can be enabled without editing components.
 */
export const MARKETING_CONFIG = {
  // Replace with your real Egyptian business WhatsApp number (international format, no +)
  whatsappNumber: "201000000000",
  whatsappDefaultMessage: "أهلاً، عايز أعرف أكتر عن نظام مخالصة لإدارة نشاطي",
  supportPhoneDisplay: "0100-000-0000",
  supportHoursAr: "السبت – الخميس، من 9 صباحاً حتى 6 مساءً (بتوقيت القاهرة)",

  // Hard rule: Hidden until real customer testimonials are supplied
  showTestimonials: false,
  showCustomerLogos: false,
} as const;

export function getWhatsAppUrl(customMessage?: string): string {
  const msg = encodeURIComponent(
    customMessage || MARKETING_CONFIG.whatsappDefaultMessage
  );
  return `https://wa.me/${MARKETING_CONFIG.whatsappNumber}?text=${msg}`;
}
