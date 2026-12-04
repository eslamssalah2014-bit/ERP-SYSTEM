"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ERPProvider } from "@/context/erp-context";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import CommandPalette from "@/components/layout/CommandPalette";
import "./globals.css";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  const isAuthPage =
    pathname === "/login" ||
    pathname?.startsWith("/login/") ||
    pathname === "/signup" ||
    pathname?.startsWith("/signup/");
  const isMarketingPage =
    pathname === "/welcome" || pathname?.startsWith("/welcome/");
  const isStandalonePage = isAuthPage || isMarketingPage;

  // Requirement 13: Open on Dashboard on initial session open, without hijacking public/auth/super-admin routes
  useEffect(() => {
    if (isStandalonePage) return;
    try {
      const isSessionActive = sessionStorage.getItem("sanad_session_active");
      if (!isSessionActive) {
        sessionStorage.setItem("sanad_session_active", "true");
        if (pathname !== "/" && !pathname?.startsWith("/super-admin") && !pathname?.startsWith("/subscription")) {
          router.replace("/");
        }
        window.dispatchEvent(new Event("sanad_sidebar_reset"));
      }
    } catch (_) {}
  }, [pathname, router, isStandalonePage]);

  return (
    <html lang="ar" dir="rtl" className="dark">
      <head>
        <title>مخالصة | Mokhalasa ERP – المنظومة السحابية المتكاملة لإدارة المنشآت</title>
        <meta name="description" content="مخالصة (Mokhalasa ERP) — منظومة سحابية متكاملة لإدارة المخزون والمبيعات والمشتريات والحسابات العامة والفوترة الإلكترونية" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" />
      </head>
      <body className={`bg-slate-950 text-slate-100 font-sans antialiased ${isStandalonePage ? "overflow-y-auto overflow-x-hidden" : "overflow-hidden"} selection:bg-[#6C00FF] selection:text-white`}>
        <ERPProvider>
          {isMarketingPage ? (
            <div className="min-h-screen w-full bg-[#030B1A]">
              {children}
            </div>
          ) : isAuthPage ? (
            <div className="min-h-screen w-full bg-[#030B1A] flex items-center justify-center p-4 py-10">
              {children}
            </div>
          ) : (
            <div className="flex h-screen w-screen overflow-hidden bg-slate-950">
              {/* Main Navigation Sidebar */}
              <Sidebar />

              {/* Main Content Area */}
              <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
                <Header onOpenSearch={() => setIsSearchOpen(true)} />
                <main className="flex-1 overflow-y-auto p-6 bg-slate-950/60 custom-scrollbar">
                  <div className="max-w-7xl mx-auto space-y-6">
                    {children}
                  </div>
                </main>
              </div>

              {/* Global Command Palette */}
              <CommandPalette
                isOpen={isSearchOpen}
                onClose={() => setIsSearchOpen(false)}
              />
            </div>
          )}
        </ERPProvider>
      </body>
    </html>
  );
}
