import type { Metadata } from "next";
import { Readex_Pro, IBM_Plex_Sans_Arabic } from "next/font/google";
import AppShell from "@/components/layout/AppShell";
import "./globals.css";

const readexPro = Readex_Pro({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-readex",
  display: "swap",
});

const ibmPlexTabular = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-tnum",
  display: "swap",
});

export const metadata: Metadata = {
  title: "مخالصة | نظام المحاسبة وإدارة المخزون",
  description:
    "منصة مخالصة لإدارة الحسابات العامة والفواتير والمخزون والمستودعات والتدفقات النقدية.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      data-theme="light"
      className={`light ${readexPro.variable} ${ibmPlexTabular.variable}`}
      suppressHydrationWarning
    >
      <body className="antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
