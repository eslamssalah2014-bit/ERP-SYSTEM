import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "الأسعار ومقارنة الباقات | مخالصة",
  description:
    "قارن بين الباقة المجانية وباقة الأعمال وباقة المؤسسات في نظام مخالصة بالجنيه المصري — ابدأ تجربة مجانية 14 يوم بدون بطاقة دفع.",
  openGraph: {
    title: "الأسعار ومقارنة الباقات | مخالصة",
    description:
      "باقات واضحة بالجنيه المصري مع مقارنة كاملة لكل المزايا: الكاشير، المخازن، الشيكات والبنوك، الأصول الثابتة، والصلاحيات.",
    locale: "ar_EG",
    type: "website",
  },
};

export default function PricingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
