import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "مخالصة | حساباتك ومخزنك وفلوسك في مكان واحد وبالعربي",
  description:
    "نظام مخالصة لإدارة المحلات والمخازن والشركات في مصر: كاشير وفواتير سريعة، جرد مخزون لحظي، خزنة وبنوك وشيكات، وتقارير ربح وضريبة جاهزة بضغطة واحدة.",
  openGraph: {
    title: "مخالصة | حساباتك ومخزنك وفلوسك في مكان واحد وبالعربي",
    description:
      "بيع أسرع من الكاشير، راقب مخزنك لحظة بلحظة، واقفل يومك وأنت عارف مكسبك الحقيقي — جرّب مجاناً 14 يوم بدون بطاقة دفع.",
    locale: "ar_EG",
    type: "website",
    images: [
      {
        url: "/marketing/hero-shop-owner.webp",
        width: 1600,
        height: 1067,
        alt: "مخالصة لإدارة المبيعات والمخزون والحسابات",
      },
    ],
  },
};

export default function WelcomeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <link
        rel="preload"
        as="image"
        href="/marketing/hero-shop-owner.webp"
        type="image/webp"
      />
      {children}
    </>
  );
}
