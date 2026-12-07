import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "جرّب مخالصة بنفسك | معاينة تفاعلية للمبيعات والمخزون والقيود",
  description:
    "جرّب نظام مخالصة لايف بدون تسجيل: فواتير المبيعات، كارت الصنف، القيود المحاسبية التلقائية، ميزان المراجعة، وعزل قواعد البيانات ببيانات تجريبية جاهزة.",
  openGraph: {
    title: "جرّب مخالصة بنفسك | معاينة تفاعلية حية",
    description:
      "استكشف المبيعات، المخزون، القيود اليومية الآلية، والتقارير المالية على بيانات تجريبية حية قبل ما تسجّل.",
    locale: "ar_EG",
    type: "website",
  },
};

export default function DemoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
