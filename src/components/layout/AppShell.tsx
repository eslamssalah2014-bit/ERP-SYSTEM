"use client";

import React, { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { MotionConfig } from "framer-motion";
import { ERPProvider } from "@/context/erp-context";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import CommandPalette from "@/components/layout/CommandPalette";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  const isAuthPage =
    pathname === "/login" ||
    pathname?.startsWith("/login/") ||
    pathname === "/signup" ||
    pathname?.startsWith("/signup/");
  const isMarketingPage =
    pathname === "/welcome" ||
    pathname?.startsWith("/welcome/") ||
    pathname === "/demo" ||
    pathname?.startsWith("/demo/") ||
    pathname === "/pricing" ||
    pathname?.startsWith("/pricing/") ||
    pathname === "/solutions" ||
    pathname?.startsWith("/solutions/");
  const isStandalonePage = isAuthPage || isMarketingPage;

  useEffect(() => {
    if (isStandalonePage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isStandalonePage]);

  useEffect(() => {
    if (isStandalonePage) return;
    try {
      const isSessionActive = sessionStorage.getItem("sanad_session_active");
      if (!isSessionActive) {
        sessionStorage.setItem("sanad_session_active", "true");
        if (
          pathname !== "/" &&
          !pathname?.startsWith("/super-admin") &&
          !pathname?.startsWith("/subscription") &&
          !pathname?.startsWith("/sales") &&
          !pathname?.startsWith("/reports")
        ) {
          router.replace("/");
        }
        window.dispatchEvent(new Event("sanad_sidebar_reset"));
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [pathname, router, isStandalonePage]);

  return (
    <MotionConfig reducedMotion="user">
      <ERPProvider>
        {isMarketingPage ? (
          <div className="min-h-screen w-full bg-[var(--bg-app)] text-[var(--text-primary)]">
            {children}
          </div>
        ) : isAuthPage ? (
          <div className="min-h-screen w-full bg-[var(--bg-app)] text-[var(--text-primary)] flex items-center justify-center p-4 py-10">
            {children}
          </div>
        ) : (
          <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
            <Sidebar />

            <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
              <Header onOpenSearch={() => setIsSearchOpen(true)} />
              <main className="flex-1 overflow-y-auto p-6 bg-[var(--bg-app)] custom-scrollbar">
                <div className="w-full max-w-[1440px] mx-auto space-y-4">{children}</div>
              </main>
            </div>

            <CommandPalette
              isOpen={isSearchOpen}
              onClose={() => setIsSearchOpen(false)}
            />
          </div>
        )}
      </ERPProvider>
    </MotionConfig>
  );
}
